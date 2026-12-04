import assert from "node:assert/strict";
import test from "node:test";
import { loadBrief } from "../src/lib/closed-snow-brief.ts";

const brief = {
  schemaVersion: 1,
  date: "2026-12-02",
  generatedAt: "2026-12-03T01:00:00Z",
  paragraphs: ["Watch for snow overnight."],
  picks: [],
};

async function load(payload) {
  return loadBrief(async (url) => {
    assert.equal(url.pathname, "/v1/brief.json");
    return Response.json(payload);
  });
}

test("loads today's morning, evening, and legacy briefs", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-03T02:00:00Z") });
  const morning = { ...brief, generatedAt: "2026-12-02T13:00:00Z" };
  assert.deepEqual(await load(morning), morning);
  assert.deepEqual(await load({ ...morning, edition: "morning" }), { ...morning, edition: "morning" });
  assert.deepEqual(await load({ ...brief, edition: "evening" }), { ...brief, edition: "evening" });
  assert.equal(await load({ ...brief, edition: "afternoon" }), null);
});

test("at 05:30 Mountain time, only yesterday's evening edition is still current", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-03T12:30:00Z") });
  const evening = { ...brief, edition: "evening" };
  assert.deepEqual(await load(evening), evening);
  assert.equal(await load({ ...brief, edition: "morning" }), null);
  assert.equal(await load(brief), null);
  assert.equal(await load({ ...evening, generatedAt: "2026-12-03T12:31:00Z" }), null);
});

test("yesterday's evening edition expires after 14 hours", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-03T15:00:00Z") });
  const evening = { ...brief, edition: "evening" };
  assert.deepEqual(await load(evening), evening);
  t.mock.timers.tick(1);
  assert.equal(await load(evening), null);
});
