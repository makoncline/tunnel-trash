import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  clipNames,
  listCameraClips,
  pickDefaultClip,
} from "../src/lib/closed-snow-cameras.ts";
import { loadFeed } from "../src/lib/closed-snow.ts";

test("Today passes feed validation and sits beside Since close in the clip picker", async () => {
  const readFixture = async (kind) =>
    JSON.parse(
      await readFile(
        new URL(`fixtures/closed-snow/${kind}.json`, import.meta.url),
        "utf8",
      ),
    );
  const [morningManifest, currentManifest] = await Promise.all([
    readFixture("morning"),
    readFixture("current"),
  ]);
  const overnight = morningManifest.entries.find(
    ({ stakeId }) => stakeId === "copper",
  );
  const live = currentManifest.entries.find(
    ({ stakeId }) => stakeId === "copper",
  );
  const [untilOpening] = overnight.clips;
  live.clips = ["last-72h", "today", "last-24h", "last-48h"].map((kind) => ({
    ...untilOpening,
    kind,
  }));

  const [morning, current] = await Promise.all([
    loadFeed("morning", async () => Response.json(morningManifest)),
    loadFeed("current", async () => Response.json(currentManifest)),
  ]);
  assert.equal(current.issue, null);
  const morningCamera = morning.entries.find(
    ({ stakeId }) => stakeId === "copper",
  );
  const liveCamera = current.entries.find(
    ({ stakeId }) => stakeId === "copper",
  );
  const clips = listCameraClips(morningCamera, liveCamera);
  assert.deepEqual(
    clips.map(({ clip }) => clipNames[clip.kind]),
    ["Since close", "Today", "24h", "48h", "72h"],
  );
  assert.equal(pickDefaultClip(clips, "morning").clip.kind, "until-opening");
  const nowDefault = pickDefaultClip(clips, "now");
  assert.equal(nowDefault.clip.kind, "today");
  assert.equal(nowDefault.source, liveCamera);
});

test("default clip preserves overnight priority and falls back when clips are missing", () => {
  const morning = {
    clips: [{ kind: "until-clearing" }, { kind: "close-to-open" }],
  };
  const rolling = { clips: [{ kind: "last-48h" }, { kind: "last-24h" }] };
  const today = { clips: [{ kind: "today" }] };
  assert.equal(
    pickDefaultClip(listCameraClips(morning, today), "morning").clip.kind,
    "close-to-open",
  );
  assert.equal(
    pickDefaultClip(listCameraClips(morning, rolling), "now").clip.kind,
    "close-to-open",
  );
  assert.equal(
    pickDefaultClip(listCameraClips(null, rolling), "now").clip.kind,
    "last-24h",
  );
  assert.equal(
    pickDefaultClip(listCameraClips(null, today), "morning").clip.kind,
    "today",
  );
  assert.equal(pickDefaultClip([], "now"), null);
});
