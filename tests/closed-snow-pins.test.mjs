import test from "node:test";
import assert from "node:assert/strict";
import {
  comparePinnedFirst,
  normalizePinnedResorts,
  orderOutlookRegions,
  pinnedOutlookRegionIds,
  togglePinnedResort,
} from "../src/lib/closed-snow-pins.ts";
import { loadResortsMeta } from "../src/lib/closed-snow-resorts.ts";
import { loadSkiDayWeather, skiDayWindowAt } from "../src/lib/closed-snow-weather.ts";

test("togglePinnedResort pins in order, deduplicates, and unpins cleanly", () => {
  assert.deepEqual(togglePinnedResort([], "eldora"), ["eldora"]);
  assert.deepEqual(togglePinnedResort(["eldora"], "vail"), ["eldora", "vail"]);
  assert.deepEqual(togglePinnedResort(["eldora", "vail"], "eldora"), ["vail"]);
  assert.deepEqual(normalizePinnedResorts([" vail ", "vail", "", "copper"]), [
    "vail",
    "copper",
  ]);
});

test("comparePinnedFirst keeps pinned resorts ahead of unpinned in pin order", () => {
  const pinned = ["steamboat", "eldora"];
  const items = ["vail", "eldora", "keystone", "steamboat"];
  const sorted = [...items].sort(
    (a, b) => comparePinnedFirst(a, b, pinned) || a.localeCompare(b),
  );
  assert.deepEqual(sorted, ["steamboat", "eldora", "keystone", "vail"]);
});

test("orderOutlookRegions moves pinned resort regions first in pin order and deduplicates shared regions", () => {
  const regions = [
    { id: "summit", label: "Summit/WP", snowfall: "5–7″" },
    { id: "vail", label: "Vail", snowfall: "7–9″" },
    { id: "steamboat", label: "Steamboat", snowfall: "11″", lead: true },
    { id: "eldora", label: "Eldora", snowfall: "3″" },
  ];

  // Unpinned preserves original order and sets pinned: false
  assert.deepEqual(
    orderOutlookRegions(regions, []).map((r) => [r.id, r.pinned]),
    [
      ["summit", false],
      ["vail", false],
      ["steamboat", false],
      ["eldora", false],
    ],
  );

  // Pinning Eldora then Copper + Winter Park (both in summit) moves Eldora first, Summit/WP second (once)
  assert.deepEqual(pinnedOutlookRegionIds(["eldora", "copper", "winter-park"]), [
    "eldora",
    "summit",
  ]);
  assert.deepEqual(
    orderOutlookRegions(regions, ["eldora", "copper", "winter-park"]).map((r) => [
      r.id,
      r.pinned,
    ]),
    [
      ["eldora", true],
      ["summit", true],
      ["vail", false],
      ["steamboat", false],
    ],
  );

  // Event that does not contain the pinned region still returns cleanly
  const singleRegion = [{ id: "steamboat", label: "Steamboat", snowfall: "1″" }];
  assert.deepEqual(
    orderOutlookRegions(singleRegion, ["eldora"]).map((r) => [r.id, r.pinned]),
    [["steamboat", false]],
  );
});

test("dynamic resort metadata from /v1/resorts.json drives regions, pass, mapsQuery, and NWS weather for new resorts", async () => {
  const at = Date.parse("2026-12-04T17:00:00.000Z");
  const window = skiDayWindowAt(at);
  const startMs = Date.parse(window.startsAt);
  const periods = Array.from({ length: 7 }, (_, i) => ({
    startTime: new Date(startMs + i * 3_600_000).toISOString(),
    endTime: new Date(startMs + (i + 1) * 3_600_000).toISOString(),
    temperature: 18 + i,
    temperatureUnit: "F",
    shortForecast: "Mostly Sunny",
    windSpeed: "10 mph",
  }));
  const mockFetch = async (url) => {
    const href = String(url);
    if (href.endsWith("/v1/resorts.json")) {
      return Response.json({
        resorts: [
          {
            id: "monarch",
            name: "Monarch Mountain",
            shortName: "Monarch",
            pass: "independent",
            regionId: "central",
            nwsGrid: "PUB/42,88",
            roads: { mapsQuery: "Monarch Mountain, Salida, CO" },
          },
        ],
      });
    }
    if (href.includes("PUB/42,88")) {
      return Response.json({
        properties: { updateTime: new Date(at - 300_000).toISOString(), periods },
      });
    }
    return new Response("{}", { status: 503 });
  };

  const meta = await loadResortsMeta(mockFetch);
  assert.equal(meta.monarch?.pass, "independent");
  assert.equal(meta.monarch?.regionId, "central");
  assert.equal(meta.monarch?.mapsQuery, "Monarch Mountain, Salida, CO");
  assert.deepEqual(
    pinnedOutlookRegionIds(["monarch"], { monarch: meta.monarch?.regionId }),
    ["central"],
  );

  const weather = await loadSkiDayWeather(mockFetch, at);
  assert.ok(weather);
  assert.equal(weather.resorts.length, 1);
  assert.equal(weather.resorts[0]?.resortId, "monarch");
  assert.equal(weather.resorts[0]?.lowF, 18);
});
