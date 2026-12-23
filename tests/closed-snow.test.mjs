import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createServer } from "node:http";
import { assetUrl, conditionsFreshness, denverDateString, freshLabelOf, freshSnowOf, freshSnowRank, isSameCapture, last5DaysOf, last5TotalOf, loadConditions, loadFeed, morningHeroSnowOf, openTrailPercent, reportedSnowByDate, reportOf, reportStake, skiDayHeading, stakeContradictsReport, stakeShowsUnreportedSnow, sumReportedSnow, upcomingForecastWindow } from "../src/lib/closed-snow.ts";
import { cleanSurfaceCondition, driveSeverity, driveTrendLevel, formatDriveMinutes, isMajorRoadAlert, roadsSchema, shortAlertLocation } from "../src/lib/closed-snow-roads.ts";
import { loadSkiDayWeather, skiDayWindowAt } from "../src/lib/closed-snow-weather.ts";
import { briefSchema, selectActiveOutlook } from "../src/lib/closed-snow-brief.ts";
import {
  AUTO_RELOAD_COOLDOWN_MS,
  buildDocumentRefreshUrl,
  cleanRefreshParams,
  currentBuildId,
  parseReloadGuard,
  shouldAutoReloadForBuild,
} from "../src/lib/closed-snow-version.ts";

// Golden manifests were exported from the real November 3 camera store.
// Serve unchanged evidence over HTTP; do not fabricate images or review results.
test("real camera golden feeds retain native views, clear references and approved guides", async () => {
  const files = new Map(await Promise.all(["current", "morning"].map(async kind => [kind, await readFile(new URL(`fixtures/closed-snow/${kind}.json`, import.meta.url))])));
  const server = createServer((req, res) => {
    const kind = req.url.split("/").at(-1).replace(".json", "");
    const body = files.get(kind);
    if (!body) { res.writeHead(404); res.end(); return; }
    const manifest = JSON.parse(body);
    res.writeHead(200, { "Content-Type": "application/json", "X-Request-Id": "golden-http", "X-Correlation-Id": manifest.runId }); res.end(body);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    for (const kind of ["morning", "current"]) {
      const golden = JSON.parse(files.get(kind));
      const feed = await loadFeed(kind, (url, options) => fetch(`http://127.0.0.1:${server.address().port}${new URL(url).pathname}`, options));
      assert.equal(feed.issue, null);
      assert.equal(feed.entries.length, 8);
      assert.deepEqual(feed.entries.map(e => e.cameraId), golden.entries.map(e => e.cameraId));
      assert.equal(feed.correlationId, golden.runId);
      for (const entry of feed.entries) {
        const source = golden.entries.find(e => e.cameraId === entry.cameraId);
        assert.equal(entry.image.file, source.image.file);
        assert.equal(entry.clearedReference.image.file, source.clearedReference.image.file);
        assert.equal(entry.clearedReference.capturedAt, source.clearedReference.capturedAt);
        assert.equal(entry.overlay.file, source.overlay.file);
        assert.deepEqual(entry.details, source.details);
        assert.deepEqual(entry.clips.map(c => c.timeline.file), source.clips.map(c => c.timeline.file));
        assert.ok(assetUrl(entry.image.file).endsWith(`/assets/${source.image.file}`));
      }
      assert.equal(feed.entries.find(e => e.cameraId === "vail").diagonalOverlay, null);
      assert.equal(feed.entries.find(e => e.cameraId === "keystone").details.seasonStatus, "open");
    }
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test("invalid optional previews preserve the full-size camera feed", async () => {
  const manifest = JSON.parse(await readFile(new URL("fixtures/closed-snow/morning.json", import.meta.url)));
  const original = manifest.entries[0];
  const feed = await loadFeed("morning", async () => Response.json({
    ...manifest,
    entries: [{ ...original, thumbnail: { file: "missing.webp" }, blurDataUrl: "invalid" }],
  }));

  assert.equal(feed.issue, null);
  assert.equal(feed.entries[0].image.file, original.image.file);
  assert.equal(feed.entries[0].thumbnail, undefined);
  assert.equal(feed.entries[0].blurDataUrl, undefined);
});

const recordedBuild = "2026-11-16T20:00:00.000Z";
const recordedNow = () => Date.parse(recordedBuild);

test("Fresh ranks positive reports, snowy morning stakes, then zero reports", () => {
  const stake = (band, observationId = "morning") => ({
    observationId: "morning",
    snowBand: { band, observationId, capturedAt: recordedBuild },
  });
  const resorts = [
    ["unknown", freshSnowRank(null)],
    ["zero", freshSnowRank({ min: 0, max: 0 }, stake("extreme"))],
    ["some", freshSnowRank(null, stake("some"))],
    ["none", freshSnowRank(null, stake("none"))],
    ["a-lot", freshSnowRank(null, stake("a-lot"))],
    ["half inch", freshSnowRank({ min: 0, max: 0.5 })],
    ["extreme", freshSnowRank(null, stake("extreme"))],
    ["two inches", freshSnowRank({ min: 1, max: 2 })],
  ];

  resorts.sort((a, b) => b[1] - a[1]);
  assert.deepEqual(resorts.map(([name]) => name), [
    "two inches", "half inch", "extreme", "a-lot", "some", "zero", "none", "unknown",
  ]);
  assert.equal(freshSnowRank(null, stake("extreme", "older")), freshSnowRank(null));
  assert.equal(freshSnowRank(null, stake("uncertain")), freshSnowRank(null));
  assert.equal(stakeContradictsReport({ min: 3, max: 3 }, stake("none")), true);
  assert.equal(freshSnowRank({ min: 3, max: 3 }, stake("none")), 0);
  const clearedBare = { ...stake("none"), details: { clearing: { status: "observed" } } };
  assert.equal(stakeContradictsReport({ min: 3, max: 3 }, clearedBare), false);
  assert.equal(freshSnowRank({ min: 3, max: 3 }, clearedBare), 4);
  assert.equal(stakeShowsUnreportedSnow({ min: 0, max: 0 }, stake("some")), true);
  assert.equal(stakeShowsUnreportedSnow({ min: 0, max: 0 }, stake("a-lot")), true);
  assert.equal(stakeShowsUnreportedSnow({ min: 0, max: 0 }, stake("none")), false);
  assert.equal(stakeShowsUnreportedSnow({ min: 0, max: 0 }, stake("uncertain")), false);
  assert.equal(stakeShowsUnreportedSnow({ min: 1, max: 1 }, stake("some")), false);
  assert.equal(stakeShowsUnreportedSnow(null, stake("some")), false);

  // After 4:00 PM MT rollover, morning.json flips to tomorrow (unreviewed) while report is still today's:
  // reportStake must resolve today's saved history stake so Stake bare does not vanish in the evening.
  const rolledMorningCamera = {
    observationId: "next-eve",
    morning: { date: "2026-11-24", basis: "so-far" },
    snowBand: null,
    details: { clearing: { status: "unreviewed" } },
  };
  const eveningResort = {
    report: { data: { reportedAt: "2026-11-23T12:45:00.000Z", overnight: { min: 3, max: 3 } } },
    history: [
      {
        date: "2026-11-23",
        stake: {
          capturedAt: "2026-11-23T15:55:14.000Z",
          basis: "at-opening",
          timeBasis: "source",
          snowBand: "none",
          clearingStatus: "no-snow",
          clearing: null,
        },
      },
    ],
  };
  const resolved = reportStake(eveningResort, rolledMorningCamera);
  assert.equal(stakeContradictsReport({ min: 3, max: 3 }, resolved), true);
  assert.equal(freshSnowRank({ min: 3, max: 3 }, resolved), 0);
  // Observed clearing on a history stake does not flag bare contradiction
  assert.equal(
    stakeContradictsReport(
      { min: 6, max: 6 },
      { ...eveningResort.history[0].stake, clearingStatus: "observed" },
    ),
    false,
  );
  // Daytime snow with <2" overnight does not flag a bare morning stake after a 4 PM clear
  assert.equal(
    stakeContradictsReport({ min: 7, max: 7 }, stake("none"), { min: 1, max: 1 }),
    false,
  );
  assert.equal(
    freshSnowRank({ min: 7, max: 7 }, stake("none"), { min: 1, max: 1 }),
    8,
  );
  // >=2" overnight or no overnight field still flags an uncleared bare morning stake
  assert.equal(
    stakeContradictsReport({ min: 5, max: 5 }, stake("none"), { min: 5, max: 5 }),
    true,
  );
  assert.equal(
    stakeContradictsReport({ min: 5, max: 5 }, stake("none"), null),
    true,
  );
});

test("resort cards lead with 24-hour snow and fall back to overnight when 24h is absent", () => {
  const resort = (id, { overnightLabel = "Overnight", status = "current", overnight = null, snow24 = null } = {}) => ({
    resortId: id,
    overnightLabel,
    report: {
      status,
      data: status === "unavailable" ? null : { overnight, snow24 },
    },
  });

  // Copper daytime storm (7" 24h, 1" overnight) leads with 24h snow
  const copper = resort("copper", { overnight: { min: 1, max: 1 }, snow24: { min: 7, max: 7 } });
  assert.deepEqual(freshSnowOf(copper), { min: 7, max: 7 });
  assert.equal(freshLabelOf(copper), "24 hr");

  // Overlap-corrected Vail Resorts lead with their reconciled 24h totals
  const vail = resort("vail", { overnightLabel: "Overnight (12 hr)", overnight: { min: 5, max: 5 }, snow24: { min: 5, max: 5 } });
  const keystone = resort("keystone", { overnightLabel: "Overnight (12 hr)", overnight: { min: 8, max: 8 }, snow24: { min: 8, max: 8 } });
  const breckenridge = resort("breckenridge", { overnightLabel: "Overnight (12 hr)", overnight: { min: 8, max: 8 }, snow24: { min: 8, max: 8 } });
  const beaverCreek = resort("beaver-creek", { overnightLabel: "Overnight (12 hr)", overnight: { min: 1, max: 1 }, snow24: { min: 1, max: 1 } });
  for (const [entry, expected] of [[vail, 5], [keystone, 8], [breckenridge, 8], [beaverCreek, 1]]) {
    assert.deepEqual(freshSnowOf(entry), { min: expected, max: expected });
    assert.equal(freshLabelOf(entry), "24 hr");
  }

  // Ranking puts Copper (7") ahead of Vail (5") and behind Keystone/Breckenridge (8")
  const ranked = [vail, beaverCreek, copper, keystone, breckenridge]
    .sort((a, b) => freshSnowRank(freshSnowOf(b), undefined, reportOf(b)?.overnight) - freshSnowRank(freshSnowOf(a), undefined, reportOf(a)?.overnight));
  assert.deepEqual(ranked.map((r) => r.resortId), ["keystone", "breckenridge", "copper", "vail", "beaver-creek"]);

  // Falls back to overnight when snow24 is missing; ignores stale reports
  const overnightOnly = resort("winter-park", { overnightLabel: "Since lifts closed", overnight: { min: 3, max: 3 }, snow24: null });
  assert.deepEqual(freshSnowOf(overnightOnly), { min: 3, max: 3 });
  assert.equal(freshLabelOf(overnightOnly), "Since lifts closed");

  const stale = resort("copper", { status: "stale", overnight: { min: 1, max: 1 }, snow24: { min: 7, max: 7 } });
  assert.equal(freshSnowOf(stale), null);
  assert.equal(freshLabelOf(stale), "24 hr");

  // Morning hero leads with overnight snow and falls back to 24h for 24h-only resorts
  const eldora = resort("eldora", { overnight: { min: 0, max: 0 }, snow24: { min: 4, max: 4 } });
  assert.deepEqual(morningHeroSnowOf(eldora), {
    depth: { min: 0, max: 0 },
    windowLabel: "Overnight",
    kind: "overnight",
  });
  assert.deepEqual(morningHeroSnowOf(vail), {
    depth: { min: 5, max: 5 },
    windowLabel: "Overnight (12 hr)",
    kind: "overnight",
  });
  const abasin = resort("arapahoe-basin", { overnight: null, snow24: { min: 1, max: 1 } });
  assert.deepEqual(morningHeroSnowOf(abasin), {
    depth: { min: 1, max: 1 },
    windowLabel: "24 hr",
    kind: "24h-only",
  });
  assert.deepEqual(morningHeroSnowOf(stale), {
    depth: null,
    windowLabel: "Overnight",
    kind: "missing",
  });

  // sumReportedSnow sums available days (including fractions) and returns null only when none exist
  assert.deepEqual(
    sumReportedSnow([
      { date: "2026-12-19", depth: { min: 0, max: 0 }, overnight: null, stakeBare: false, trustedDepth: { min: 0, max: 0 } },
      { date: "2026-12-20", depth: { min: 0, max: 0 }, overnight: null, stakeBare: false, trustedDepth: { min: 0, max: 0 } },
      { date: "2026-12-21", depth: { min: 0, max: 0 }, overnight: null, stakeBare: false, trustedDepth: { min: 0, max: 0 } },
      { date: "2026-12-22", depth: { min: 2.5, max: 2.5 }, overnight: null, stakeBare: false, trustedDepth: { min: 2.5, max: 2.5 } },
      { date: "2026-12-23", depth: { min: 1, max: 1 }, overnight: null, stakeBare: false, trustedDepth: { min: 1, max: 1 } },
    ]),
    { min: 3.5, max: 3.5 },
  );
  assert.deepEqual(
    sumReportedSnow([
      { date: "2026-12-22", depth: { min: 2, max: 2 }, overnight: null, stakeBare: false, trustedDepth: { min: 2, max: 2 } },
      { date: "2026-12-23", depth: null, overnight: null, stakeBare: false, trustedDepth: null },
    ]),
    { min: 2, max: 2 },
  );
  assert.equal(
    sumReportedSnow([
      { date: "2026-12-23", depth: null, overnight: null, stakeBare: false, trustedDepth: null },
    ]),
    null,
  );

  // Midnight stale guard: cached "current" report from an earlier Denver date is stale after midnight,
  // while same-day reports stay current after afternoon ski-day rollover.
  const cachedDec23 = {
    resortId: "vail",
    overnightLabel: "Overnight (12 hr)",
    skiDay: { date: "2026-12-24" },
    report: {
      status: "current",
      data: {
        reportedAt: "2026-12-23T12:40:00.000Z", // 2026-12-23 05:40 MST
        overnight: { min: 2, max: 2 },
        snow24: { min: 2, max: 2 },
      },
    },
    history: [
      { date: "2026-12-18", snow24: { min: 0, max: 0 }, overnight: { min: 0, max: 0 }, stake: null },
      { date: "2026-12-19", snow24: { min: 9, max: 9 }, overnight: { min: 9, max: 9 }, stake: null },
      { date: "2026-12-20", snow24: { min: 0, max: 0 }, overnight: { min: 0, max: 0 }, stake: null },
      { date: "2026-12-21", snow24: { min: 0, max: 0 }, overnight: { min: 0, max: 0 }, stake: null },
      { date: "2026-12-22", snow24: { min: 4, max: 4 }, overnight: { min: 4, max: 4 }, stake: null },
      { date: "2026-12-23", snow24: { min: 0, max: 0 }, overnight: { min: 0, max: 0 }, stake: null },
    ],
  };
  assert.deepEqual(morningHeroSnowOf(cachedDec23, "2026-12-23").depth, { min: 2, max: 2 });
  assert.equal(reportOf(cachedDec23, "2026-12-24"), null);
  assert.deepEqual(morningHeroSnowOf(cachedDec23, "2026-12-24"), {
    depth: null,
    windowLabel: "Overnight",
    kind: "missing",
  });
  assert.deepEqual(last5TotalOf(cachedDec23, "2026-12-23"), { min: 15, max: 15 });
  // After Denver midnight, Dec 19 (9") drops off and synthetic Dec 24 (null, isToday=true) enters
  const afterMidnightDays = last5DaysOf(cachedDec23, "2026-12-24");
  assert.deepEqual(
    afterMidnightDays.map((entry) => [entry.day.date, entry.reported.depth?.max ?? null, entry.isToday, entry.inHistory]),
    [
      ["2026-12-20", 0, false, true],
      ["2026-12-21", 0, false, true],
      ["2026-12-22", 4, false, true],
      ["2026-12-23", 0, false, true],
      ["2026-12-24", null, true, false],
    ],
  );
  assert.deepEqual(last5TotalOf(cachedDec23, "2026-12-24"), { min: 4, max: 4 });

  // Overnight-only report populates the overnight hero without leaking into 24h daily bars
  const overnightOnlyDay = {
    resortId: "winter-park",
    overnightLabel: "Since lifts closed",
    skiDay: { date: "2026-12-23" },
    report: {
      status: "current",
      data: {
        reportedAt: "2026-12-23T13:00:00.000Z",
        overnight: { min: 3, max: 3 },
        snow24: null,
      },
    },
    history: [
      { date: "2026-12-22", snow24: null, overnight: { min: 4, max: 4 }, stake: null },
      { date: "2026-12-23", snow24: null, overnight: { min: 3, max: 3 }, stake: null },
    ],
  };
  assert.deepEqual(morningHeroSnowOf(overnightOnlyDay, "2026-12-23").depth, { min: 3, max: 3 });
  const days = reportedSnowByDate(overnightOnlyDay, "2026-12-23");
  assert.equal(days.get("2026-12-22")?.depth, null);
  assert.equal(days.get("2026-12-23")?.depth, null);
  assert.equal(last5TotalOf(overnightOnlyDay, "2026-12-23"), null);
});

// The conditions golden is a real Nov 16 export from the producer's conditions view.
test("real conditions golden keeps report dates, operating status and saved morning evidence", async () => {
  const body = await readFile(new URL("fixtures/closed-snow/conditions.json", import.meta.url));
  const golden = { ...JSON.parse(body), builtAt: recordedBuild };
  const server = createServer((req, res) => {
    if (req.url !== "/v1/conditions.json") { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(golden));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const conditions = await loadConditions((url, options) => fetch(`http://127.0.0.1:${server.address().port}${new URL(url).pathname}`, options), recordedNow);
    assert.equal(conditions.issue, null);
    assert.equal(conditions.date, golden.date);
    assert.deepEqual(conditions.entries.map(e => e.resortId), golden.entries.map(e => e.resortId));
    for (const entry of conditions.entries) {
      const source = golden.entries.find(e => e.resortId === entry.resortId);
      assert.deepEqual(entry.operatingStatus, source.operatingStatus);
      assert.deepEqual(entry.periods.map(p => [p.snow24, p.reportedDays]), source.periods.map(p => [p.snow24, p.reportedDays]));
      const historyAssets = day => [day.date, day.snow24, day.stake?.image.file ?? null, day.stake?.overlay?.file ?? null];
      assert.deepEqual(entry.history.map(historyAssets), source.history.map(historyAssets));
      assert.equal(entry.report.data?.base?.max, source.report.data?.base?.max);
    }
    assert.equal(conditions.entries.find(e => e.resortId === "copper").operatingStatus.value, "open");
    const missing = await loadConditions(() => Promise.resolve(new Response("{}", { status: 404 })));
    assert.equal(missing.entries.length, 0);
    assert.ok(missing.issue);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test("conditions accepts unknown operating status with no source or time", async () => {
  const golden = JSON.parse(await readFile(new URL("fixtures/closed-snow/conditions.json", import.meta.url)));
  golden.builtAt = recordedBuild;
  const copper = golden.entries.find(entry => entry.resortId === "copper");
  copper.operatingStatus = { value: "unknown", source: null, reportedAt: null, field: null };

  const conditions = await loadConditions(() => Promise.resolve(Response.json(golden)), recordedNow);
  assert.equal(conditions.issue, null);
  assert.equal(conditions.entries.length, golden.entries.length);
  const entry = conditions.entries.find(resort => resort.resortId === copper.resortId);
  assert.deepEqual(entry.operatingStatus, copper.operatingStatus);
  assert.deepEqual(entry.season, copper.season);
});

test("conditions keeps reports and snow history as the build ages", async () => {
  const golden = JSON.parse(await readFile(new URL("fixtures/closed-snow/conditions.json", import.meta.url)));
  const read = (builtAt, at) =>
    loadConditions(async () => Response.json({ ...golden, builtAt }), () => at);
  const fresh = await read(recordedBuild, recordedNow());
  assert.equal(conditionsFreshness(fresh, recordedNow()), "fresh");

  for (const [age, expected] of [
    [15 * 60_000 - 1, "fresh"],
    [15 * 60_000, "delayed"],
    [60 * 60_000, "delayed"],
    [60 * 60_000 + 1, "stale"],
  ]) {
    const at = recordedNow() + age;
    assert.equal(conditionsFreshness(fresh, at), expected);
    const conditions = await read(recordedBuild, at);
    assert.equal(conditionsFreshness(conditions, at), expected);
    assert.deepEqual(conditions.entries, fresh.entries);
    assert.equal(conditions.issue, null);
  }

  const buildBeforeMidnight = "2026-11-17T06:59:59.999Z";
  const midnight = Date.parse(buildBeforeMidnight) + 1;
  const beforeMidnight = await read(buildBeforeMidnight, midnight - 1);
  assert.equal(conditionsFreshness(beforeMidnight, midnight - 1), "fresh");
  assert.equal(conditionsFreshness(beforeMidnight, midnight), "stale");
  const previousDay = await read(buildBeforeMidnight, midnight);
  assert.equal(conditionsFreshness(previousDay, midnight), "stale");
  assert.deepEqual(previousDay.entries, fresh.entries);
  assert.equal(previousDay.issue, null);
});

test("conditions is unavailable when no usable publication loads", async () => {
  const golden = JSON.parse(await readFile(new URL("fixtures/closed-snow/conditions.json", import.meta.url)));
  const feed = { ...golden, builtAt: recordedBuild };
  const read = (payload) => loadConditions(async () => Response.json(payload), recordedNow);
  const future = await read({ ...feed, builtAt: new Date(recordedNow() + 5 * 60_000).toISOString() });
  assert.equal(conditionsFreshness(future, recordedNow()), "fresh");
  assert.equal(future.entries.length, golden.entries.length);

  for (const unavailable of [
    await read({ ...feed, builtAt: undefined, generatedAt: recordedBuild }),
    await read({ ...feed, builtAt: "invalid" }),
    await read({ ...feed, builtAt: new Date(recordedNow() + 5 * 60_000 + 1).toISOString() }),
    await read({ ...feed, entries: [] }),
    await loadConditions(async () => new Response(null, { status: 503 }), recordedNow),
    await loadConditions(async () => { throw new TypeError("fetch failed"); }, recordedNow),
  ]) {
    assert.equal(conditionsFreshness(unavailable, recordedNow()), "unavailable");
    assert.equal(unavailable.entries.length, 0);
    assert.equal(unavailable.issue, "Snow reports are temporarily offline.");
  }
});

test("conditions preserves valid resorts in a partial publication", async () => {
  const golden = JSON.parse(await readFile(new URL("fixtures/closed-snow/conditions.json", import.meta.url)));
  const [rejected, ...valid] = golden.entries;
  const conditions = await loadConditions(() => Promise.resolve(Response.json({
    ...golden,
    builtAt: recordedBuild,
    entries: [{ ...rejected, operatingStatus: null }, ...valid],
  })), recordedNow);
  assert.equal(conditions.issue, "Some resort data could not be read.");
  assert.deepEqual(conditions.entries.map(resort => resort.resortId), valid.map(resort => resort.resortId));
  assert.equal(conditionsFreshness(conditions, recordedNow()), "fresh");
});

test("capture comparison and Denver date helper distinguish morning and live captures", () => {
  const base = { observationId: "obs-1", image: { file: `${"a".repeat(64)}.jpg` }, sourceSha: "sha-1" };
  assert.equal(isSameCapture(base, { ...base }), true);
  assert.equal(isSameCapture(base, { observationId: "obs-2", image: { file: `${"b".repeat(64)}.jpg` }, sourceSha: "sha-1" }), true);
  assert.equal(isSameCapture(base, { observationId: "obs-2", image: { file: `${"b".repeat(64)}.jpg` }, sourceSha: "sha-2" }), false);
  assert.equal(isSameCapture(base, null), false);
  assert.equal(denverDateString(Date.parse("2026-11-21T17:25:00.000Z")), "2026-11-21");
  assert.equal(denverDateString(Date.parse("2026-11-22T06:59:59.000Z")), "2026-11-21");
  assert.equal(denverDateString(Date.parse("2026-11-22T07:00:00.000Z")), "2026-11-22");
});

test("public NWS ski-day weather selects the next 9a-4p Mountain window and parses hourly periods", async () => {
  const beforeNine = Date.parse("2026-11-21T15:30:00.000Z"); // 8:30 AM MST
  const afterNine = Date.parse("2026-11-21T16:30:00.000Z"); // 9:30 AM MST
  assert.equal(skiDayWindowAt(beforeNine).date, "2026-11-21");
  assert.equal(skiDayWindowAt(afterNine).date, "2026-11-22");
  const window = skiDayWindowAt(afterNine);
  const startMs = Date.parse(window.startsAt);
  assert.equal(Date.parse(window.endsAt) - startMs, 7 * 3_600_000);

  const periods = Array.from({ length: 7 }, (_, i) => ({
    startTime: new Date(startMs + i * 3_600_000).toISOString(),
    endTime: new Date(startMs + (i + 1) * 3_600_000).toISOString(),
    temperature: 15 + i,
    temperatureUnit: "F",
    shortForecast: i < 2 ? "Chance Snow Showers" : "Mostly Sunny",
    windSpeed: `${8 + i} mph`,
  }));
  const weather = await loadSkiDayWeather(async (url) => {
    if (!String(url).includes("GJT/174,119")) return new Response("{}", { status: 503 });
    return Response.json({
      properties: {
        updateTime: new Date(afterNine - 10 * 60_000).toISOString(),
        periods,
      },
    });
  }, afterNine);
  assert.ok(weather);
  assert.equal(weather.resorts.length, 1);
  assert.deepEqual(weather.resorts[0], {
    resortId: "vail",
    lowF: 15,
    highF: 21,
    weather: "Snow? → sun",
    windMph: { low: 8, high: 14 },
  });
});

test("drive trend tiers, CDOT surface cleanup, and alert location helpers", () => {
  assert.equal(driveTrendLevel(null), null);
  assert.equal(driveTrendLevel(-900), "falling-fast");
  assert.equal(driveTrendLevel(-420), "falling");
  assert.equal(driveTrendLevel(120), "steady");
  assert.equal(driveTrendLevel(420), "rising");
  assert.equal(driveTrendLevel(960), "rising-fast");

  assert.equal(formatDriveMinutes(3240), "54m");
  assert.equal(formatDriveMinutes(6780), "1h 53m");

  assert.equal(cleanSurfaceCondition("8 - icy"), "Icy");
  assert.equal(
    cleanSurfaceCondition("6-8-10 snow, icy, snow packed"),
    "Snow, icy, snow packed",
  );
  assert.equal(cleanSurfaceCondition("4s - wet in areas"), "Wet in areas");

  assert.equal(
    shortAlertLocation(
      "Between Exit 203: East Frisco (Silverthorne) and US 40 (Georgetown) from Mile Point 205 to Mile Point 228. Passenger vehicles must carry chains.",
    ),
    "Between Exit 203: East Frisco (Silverthorne) and US 40 (Georgetown)",
  );

  const baseAlert = {
    id: "1",
    route: "I-70",
    summary: null,
    severity: "minor",
    updatedAt: null,
    resorts: ["vail"],
    url: "https://maps.cotrip.org/",
  };
  assert.equal(
    isMajorRoadAlert({ ...baseAlert, kind: "traction-law", title: "Traction Law Code 15" }),
    false,
  );
  assert.equal(
    isMajorRoadAlert({ ...baseAlert, kind: "chain-law", title: "Chain Law Code 18" }),
    false,
  );
  assert.equal(
    isMajorRoadAlert({ ...baseAlert, kind: "commercial-chain-law", title: "Commercial Chain Law Code 18" }),
    false,
  );
  assert.equal(
    isMajorRoadAlert({ ...baseAlert, kind: "chain-law", title: "Chain Law Code 16" }),
    true,
  );
  assert.equal(
    isMajorRoadAlert({ ...baseAlert, kind: "closure", title: "Road Closed" }),
    true,
  );
  assert.equal(
    isMajorRoadAlert({ ...baseAlert, kind: "incident", title: "Crash" }),
    true,
  );
  assert.equal(
    driveSeverity({
      resortId: "vail",
      name: "Vail",
      drive: {
        capturedAt: recordedBuild,
        travelSeconds: 6780,
        baselineSeconds: 6660,
        delaySeconds: 120,
        trend30mSeconds: 0,
        trend: "steady",
        samples: [],
      },
      road: {
        surface: "icy",
        worstCondition: "8 - icy",
        worstSegment: "Vail Pass",
        tractionLaw: true,
        chainLaw: true,
        closed: false,
        alerts: [{ ...baseAlert, kind: "traction-law", title: "Traction Law Code 15" }],
      },
    }),
    "normal",
  );
  assert.equal(
    roadsSchema.safeParse({
      schemaVersion: 1,
      generatedAt: recordedBuild,
      date: "2026-12-03",
      runId: "run-1",
      origin: { name: "Denver", latitude: 39.7392, longitude: -104.9903 },
      sources: {
        tomtom: { fetchedAt: recordedBuild, lastAttemptAt: recordedBuild, error: null },
        cotrip: { fetchedAt: recordedBuild, lastAttemptAt: recordedBuild, error: null },
      },
      corridorAlerts: [{ ...baseAlert, kind: "commercial-chain-law", title: "Commercial Chain Law Code 18" }],
      resorts: [{
        resortId: "vail",
        name: "Vail",
        drive: null,
        road: {
          surface: "icy",
          worstCondition: "8 - icy",
          worstSegment: "Vail Pass",
          tractionLaw: true,
          chainLaw: false,
          commercialChainLaw: true,
          closed: false,
          alerts: [{ ...baseAlert, kind: "commercial-chain-law", title: "Commercial Chain Law Code 18" }],
        },
      }],
    }).success,
    true,
  );
});

test("brief schema accepts briefs with or without model outlook and rejects invalid trends", () => {
  const base = {
    schemaVersion: 1,
    date: "2026-11-22",
    generatedAt: "2026-11-22T13:10:00.000Z",
    paragraphs: ["A-Basin is worth a closer look."],
    picks: [],
  };
  assert.equal(briefSchema.safeParse(base).success, true);
  assert.equal(briefSchema.safeParse({ ...base, headline: "Half a foot at Vail, weekend storm growing" }).success, true);
  assert.equal(briefSchema.safeParse({ ...base, headline: "x".repeat(121) }).success, false);
  const withOutlook = {
    ...base,
    modelOutlook: {
      initializedAt: "2026-11-22T00:00:00.000Z",
      comparedTo: "2026-11-21T00:00:00.000Z",
      models: ["GFS", "ECMWF IFS", "WeatherNext 3"],
      summary: "Next snow window: Mon–Tue (Nov 23–24) (1–2″).",
      events: [{
        window: "Mon–Tue (Nov 23–24)",
        snowfall: "1–2″",
        agreement: "All 3 models agree",
        trend: "down",
        trendNote: "Trending down vs. yesterday (GFS & ECMWF drier)",
      }],
      attribution: "Blend: GFS, ECMWF IFS & Google WeatherNext 3 (CC BY 4.0).",
    },
  };
  assert.equal(briefSchema.safeParse(withOutlook).success, true);
  assert.equal(briefSchema.safeParse({
    ...withOutlook,
    modelOutlook: {
      ...withOutlook.modelOutlook,
      events: [{ ...withOutlook.modelOutlook.events[0], trend: "sideways" }],
    },
  }).success, false);

  const briefRun = { initializedAt: "2026-12-12T00:00:00.000Z", label: "brief" };
  const sameRunForecast = { initializedAt: "2026-12-12T00:00:00.000Z", label: "forecast-same" };
  const newerRunForecast = { initializedAt: "2026-12-12T12:00:00.000Z", label: "forecast-newer" };
  assert.equal(selectActiveOutlook(sameRunForecast, briefRun), briefRun);
  assert.equal(selectActiveOutlook(newerRunForecast, briefRun), newerRunForecast);
  assert.equal(selectActiveOutlook(sameRunForecast, null), sameRunForecast);
  assert.equal(selectActiveOutlook(null, briefRun), briefRun);
});

test("PWA version check bounds automatic reloads, retries after cooldown, and builds cache-busted refresh URLs", () => {
  assert.equal(currentBuildId({ VERCEL_DEPLOYMENT_ID: "dpl_1", VERCEL_GIT_COMMIT_SHA: "abc" }), "dpl_1");
  assert.equal(currentBuildId({ VERCEL_GIT_COMMIT_SHA: "abc" }), "abc");
  assert.equal(currentBuildId({}), "dev");

  const t0 = 1_700_000_000_000;
  assert.equal(shouldAutoReloadForBuild({ currentBuild: "dpl_1", remoteBuild: "dpl_2", expectedBuildInUrl: null, guard: null, now: t0 }), true);
  assert.equal(shouldAutoReloadForBuild({ currentBuild: "dpl_1", remoteBuild: "dpl_1", expectedBuildInUrl: null, guard: null, now: t0 }), false);
  assert.equal(shouldAutoReloadForBuild({ currentBuild: "dev", remoteBuild: "dpl_2", expectedBuildInUrl: null, guard: null, now: t0 }), false);
  assert.equal(shouldAutoReloadForBuild({ currentBuild: "dpl_1", remoteBuild: "dev", expectedBuildInUrl: null, guard: null, now: t0 }), false);

  // URL marker stops automatic loop even when storage is blocked
  assert.equal(shouldAutoReloadForBuild({ currentBuild: "dpl_1", remoteBuild: "dpl_2", expectedBuildInUrl: "dpl_2", guard: null, now: t0 }), false);

  // Timed storage guard blocks immediate retry, then allows retry after cooldown
  const guard = parseReloadGuard(JSON.stringify({ build: "dpl_2", at: t0 }));
  assert.deepEqual(guard, { build: "dpl_2", at: t0 });
  assert.equal(shouldAutoReloadForBuild({ currentBuild: "dpl_1", remoteBuild: "dpl_2", expectedBuildInUrl: null, guard, now: t0 + 10_000 }), false);
  assert.equal(shouldAutoReloadForBuild({ currentBuild: "dpl_1", remoteBuild: "dpl_2", expectedBuildInUrl: null, guard, now: t0 + AUTO_RELOAD_COOLDOWN_MS + 1 }), true);

  // Manual refresh URL strips stale expected-build marker; auto-update URL attaches it
  const manualUrl = buildDocumentRefreshUrl("https://www.tunnel-trash.com/closed-snow?cs_build=dpl_old", "123");
  assert.equal(manualUrl, "https://www.tunnel-trash.com/closed-snow?cs_refresh=123");
  const autoUrl = buildDocumentRefreshUrl("https://www.tunnel-trash.com/closed-snow", "456", "dpl_2");
  assert.equal(autoUrl, "https://www.tunnel-trash.com/closed-snow?cs_refresh=456&cs_build=dpl_2");

  // Clean URL after successful landing vs keep cs_build marker on stale landing
  assert.deepEqual(cleanRefreshParams(autoUrl, "dpl_2"), {
    nextUrl: "/closed-snow",
    hadManualRefresh: true,
    failedExpectedBuild: null,
  });
  assert.deepEqual(cleanRefreshParams(autoUrl, "dpl_1"), {
    nextUrl: "/closed-snow?cs_build=dpl_2",
    hadManualRefresh: true,
    failedExpectedBuild: "dpl_2",
  });
});

test("reportedSnowByDate keeps main cards, history, and detail forecast chart aligned on 24h totals", () => {
  const bareCamera = {
    observationId: "obs-bare",
    morning: { date: "2026-11-29", basis: "at-opening" },
    snowBand: { band: "none", observationId: "obs-bare", capturedAt: "2026-11-29T13:00:00.000Z" },
    details: { clearing: { status: "not-observed" } },
  };
  const makeResort = ({ snow24, overnight, skiDayDate = "2026-11-29", history = [] }) => ({
    skiDay: { date: skiDayDate },
    overnightLabel: "Overnight",
    report: {
      status: "current",
      data: {
        snow24,
        overnight,
        reportedAt: "2026-11-29T12:05:00.000Z",
      },
    },
    history,
  });

  // Daytime storm (Copper: 7" 24h, 1" overnight): detail chart and main card both get 7", and bare overnight stake does not suppress it
  const copper = makeResort({
    snow24: { min: 7, max: 7 },
    overnight: { min: 1, max: 1 },
    skiDayDate: "2026-11-30", // post-closing rollover still keeps Nov 29 as the current report day
    history: [
      { date: "2026-11-28", snow24: { min: 6, max: 6 }, overnight: { min: 1, max: 1 }, stake: { snowBand: "none", clearing: null } },
      { date: "2026-11-29", snow24: { min: 7, max: 7 }, overnight: { min: 1, max: 1 }, stake: null },
    ],
  });
  const copperDays = reportedSnowByDate(copper, "2026-11-29", bareCamera);
  assert.deepEqual(copperDays.get("2026-11-29")?.trustedDepth, { min: 7, max: 7 });
  assert.equal(copperDays.get("2026-11-29")?.stakeBare, false);
  assert.deepEqual(copperDays.get("2026-11-28")?.trustedDepth, { min: 6, max: 6 });
  assert.equal(copperDays.get("2026-11-28")?.stakeBare, false);
  assert.deepEqual(copperDays.get("2026-11-29")?.depth, freshSnowOf(copper));

  // 24h-only resort (A-Basin: 9" 24h, null overnight)
  const abasin = makeResort({
    snow24: { min: 9, max: 9 },
    overnight: null,
    history: [
      { date: "2026-11-28", snow24: { min: 4, max: 4 }, overnight: null, stake: null },
      { date: "2026-11-29", snow24: { min: 9, max: 9 }, overnight: null, stake: null },
    ],
  });
  const abasinDays = reportedSnowByDate(abasin, "2026-11-29");
  assert.deepEqual(abasinDays.get("2026-11-29")?.trustedDepth, { min: 9, max: 9 });
  assert.deepEqual(abasinDays.get("2026-11-28")?.trustedDepth, { min: 4, max: 4 });

  // Contradicted overnight report: morning camera bare stake suppresses trustedDepth on both screens
  const contradicted = makeResort({
    snow24: { min: 4, max: 4 },
    overnight: { min: 4, max: 4 },
    history: [
      { date: "2026-11-29", snow24: { min: 4, max: 4 }, overnight: { min: 4, max: 4 }, stake: null },
    ],
  });
  const contradictedDays = reportedSnowByDate(contradicted, "2026-11-29", bareCamera);
  assert.equal(contradictedDays.get("2026-11-29")?.stakeBare, true);
  assert.equal(contradictedDays.get("2026-11-29")?.trustedDepth, null);
  assert.deepEqual(contradictedDays.get("2026-11-29")?.depth, { min: 4, max: 4 });
});

test("upcomingForecastWindow shares exact 7-day forecast dates and totals across main and detail views", () => {
  const fullResort = {
    resortId: "copper",
    name: "Copper Mountain",
    runs: [{
      date: "2026-11-29",
      initializedAt: "2026-11-29T11:36:00.000Z",
      days: [
        { date: "2026-11-29", night: null, day: 0 },
        { date: "2026-11-30", night: 0, day: 0 },
        { date: "2026-12-01", night: 0.1, day: 0 },
        { date: "2026-12-02", night: 0, day: 0 },
        { date: "2026-12-03", night: 1.2, day: 0 },
        { date: "2026-12-04", night: 0, day: 0 },
        { date: "2026-12-05", night: 0.3, day: 0.2 },
        { date: "2026-12-06", night: 1.7, day: 0.7 },
        { date: "2026-12-07", night: 5.0, day: 5.0 },
      ],
    }],
  };
  const win = upcomingForecastWindow(fullResort, "2026-11-29", 7);
  assert.equal(win.days.length, 7);
  assert.equal(win.days[0].date, "2026-11-30");
  assert.equal(win.days[6].date, "2026-12-06");
  assert.equal(win.complete, true);
  assert.equal(Number(win.total.toFixed(1)), 4.2);

  // Missing a day leaves total null instead of shifting in day +8
  const gapped = {
    ...fullResort,
    runs: [{
      ...fullResort.runs[0],
      days: fullResort.runs[0].days.filter((d) => d.date !== "2026-12-02"),
    }],
  };
  const gappedWin = upcomingForecastWindow(gapped, "2026-11-29", 7);
  assert.equal(gappedWin.days[2].date, "2026-12-02");
  assert.equal(gappedWin.days[2].entry, null);
  assert.equal(gappedWin.complete, false);
  assert.equal(gappedWin.total, null);
});

test("skiDayHeading labels post-closing rolled dates with For", () => {
  const thursdayEvening = Date.parse("2026-12-04T04:55:00Z"); // 2026-12-03 21:55 MT
  assert.equal(skiDayHeading("2026-12-03", thursdayEvening), "Thu, Dec 3");
  assert.equal(skiDayHeading("2026-12-04", thursdayEvening), "For Fri, Dec 4");
  assert.equal(skiDayHeading(null, thursdayEvening), null);
});

test("openTrailPercent computes rounded open terrain percent and handles edge cases", () => {
  assert.equal(openTrailPercent({ open: 51, total: 80 }), 64);
  assert.equal(openTrailPercent({ open: 13, total: 151 }), 9);
  assert.equal(openTrailPercent({ open: 1, total: 277 }), 1);
  assert.equal(openTrailPercent({ open: 100, total: 100 }), 100);
  assert.equal(openTrailPercent({ open: 0, total: 80 }), null);
  assert.equal(openTrailPercent({ open: 5, total: 0 }), null);
  assert.equal(openTrailPercent(null), null);
});

test("ISR uses source timestamps and live checks use the browser clock", async (t) => {
  const read = async name => JSON.parse(await readFile(new URL(`fixtures/closed-snow/${name}.json`, import.meta.url)));
  const morning = await read("morning");
  const conditions = await read("conditions");
  conditions.builtAt = recordedBuild;
  const request = async url => Response.json(url.endsWith("morning.json") ? morning : conditions, {
    headers: { "x-request-id": "request", "x-correlation-id": "correlation" },
  });
  const isr = { revalidate: 21600 };
  const generated = Date.parse(morning.generatedAt);
  const built = Date.parse(conditions.builtAt);
  t.mock.timers.enable({ apis: ["Date"], now: Math.max(generated, built) + 21_600_000 });
  for (let i = 0; i < 2; i++) {
    const cached = await loadFeed("morning", request, isr);
    assert.equal(cached.checkedAt, generated);
    assert.equal(cached.requestId, null);
    assert.equal(cached.correlationId, null);
    assert.equal((await loadConditions(request, Date.now, isr)).checkedAt, built);
    t.mock.timers.tick(60_000);
  }
  assert.equal((await loadFeed("morning", request)).checkedAt, Date.now());
  assert.equal((await loadConditions(request)).checkedAt, Date.now());

  const offline = async () => new Response(null, { status: 503 });
  assert.equal((await loadFeed("morning", offline, isr)).checkedAt, 0);
  assert.equal((await loadConditions(offline, Date.now, isr)).checkedAt, 0);
});
