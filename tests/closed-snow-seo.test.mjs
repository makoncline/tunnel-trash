import assert from "node:assert/strict";
import test from "node:test";
import { sitemapXml } from "../src/lib/agent-ready.ts";
import {
  CLOSED_SNOW_INDEX_DESCRIPTION,
  CLOSED_SNOW_INDEX_TITLE,
  SEO_RESORTS,
  closedSnowIndexJsonLd,
  closedSnowResortJsonLd,
  closedSnowResortSeoMeta,
  findSeoResort,
  shareCardOgUrl,
} from "../src/lib/closed-snow-seo.ts";

test("sitemap includes /closed-snow and all 11 Colorado resort snow stake URLs", () => {
  const xml = sitemapXml();
  assert.equal(SEO_RESORTS.length, 11);
  assert.match(xml, /<loc>https:\/\/www\.tunnel-trash\.com\/closed-snow<\/loc>/);
  for (const resort of SEO_RESORTS) {
    assert.match(
      xml,
      new RegExp(`<loc>https://www\\.tunnel-trash\\.com/closed-snow/${resort.id}</loc>`),
    );
  }
});

test("index metadata and JSON-LD advertise Colorado snow stakes and all 11 resort items", () => {
  assert.match(CLOSED_SNOW_INDEX_TITLE, /Colorado Snow Stakes/i);
  assert.match(CLOSED_SNOW_INDEX_DESCRIPTION, /Vail/);
  assert.match(CLOSED_SNOW_INDEX_DESCRIPTION, /Monarch/);

  const jsonLd = closedSnowIndexJsonLd();
  assert.equal(jsonLd["@context"], "https://schema.org");
  assert.equal(jsonLd["@graph"].length, 2);
  const itemList = jsonLd["@graph"][1];
  assert.equal(itemList["@type"], "ItemList");
  assert.equal(itemList.numberOfItems, 11);
  assert.equal(
    itemList.itemListElement.find((item) => item.url.endsWith("/closed-snow/monarch"))?.name,
    "Monarch Mountain Snow Stake & Morning Report",
  );
});

test("per-resort SEO metadata and JSON-LD use live snow totals, drive time, and stake image", () => {
  const monarch = findSeoResort("monarch");
  assert.ok(monarch);
  assert.equal(findSeoResort("not-a-resort"), null);

  const meta = closedSnowResortSeoMeta({
    resort: monarch,
    condition: {
      resortId: "monarch",
      name: "Monarch",
      reportUrl: "https://skimonarch.com/conditions/",
      overnightLabel: "Overnight",
      skiDay: { date: "2026-12-05" },
      operatingStatus: {
        value: "open",
        source: "https://skimonarch.com/conditions/",
        reportedAt: "2026-12-05T12:30:00.000Z",
        field: "open-count",
        lifts: { open: 4, total: 9 },
        trails: { open: 48, total: 80 },
      },
      season: {
        status: "open",
        checkedAt: "2026-12-05T12:30:00.000Z",
        source: "https://skimonarch.com/conditions/",
      },
      report: {
        status: "current",
        data: {
          reportedAt: "2026-12-05T12:30:00.000Z",
          location: "Resort",
          overnight: { min: 3, max: 3 },
          snow24: { min: 4, max: 4 },
          snow48: { min: 7, max: 7 },
          snow7: { min: 12, max: 12 },
          base: { min: 22, max: 22 },
        },
        lastAttemptAt: "2026-12-05T12:35:00.000Z",
        error: null,
      },
      snowpack: {
        data: {
          sourceUrl: "https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=701&state=CO",
          station: { name: "Porphyry Creek", triplet: "701:CO:SNTL", elevationFeet: 10760 },
          context: { distanceMiles: 5, caveat: "Nearby station" },
          swe: null,
          stationDepth: null,
          percentOfNormal: 82,
        },
        freshness: { normal: "current" },
      },
      summary: { text: "Monarch Mountain reported 4\" in 24 hr with a 22\" base." },
      periods: [{ label: "Prev 5", snow24: { min: 8, max: 8 }, reportedDays: 5, totalDays: 5 }],
      history: [],
    },
    morningCamera: {
      stakeId: "monarch",
      cameraId: "monarch",
      name: "Monarch",
      observationId: "obs-1",
      capturedAt: "2026-12-05T14:36:38.000Z",
      sourceAt: "2026-12-05T14:36:38.000Z",
      timeBasis: "source",
      stale: false,
      selection: "pre-clear",
      note: "",
      image: { file: `${"a".repeat(64)}.jpg` },
      overlay: null,
      diagonalOverlay: null,
      clearedReference: null,
      morning: { date: "2026-12-05", basis: "before-clearing" },
      review: {
        status: "reviewed",
        clearing: {
          status: "observed",
          reviewedAt: null,
          from: null,
          to: null,
          timeBasis: null,
        },
      },
      clips: [],
    },
    road: {
      resortId: "monarch",
      drive: {
        capturedAt: "2026-12-05T14:35:00.000Z",
        travelSeconds: 9900,
        baselineSeconds: 9600,
        delaySeconds: 300,
        trend30mSeconds: 0,
        trend: "steady",
        samples: [],
      },
      road: {
        surface: "dry",
        worstCondition: null,
        worstSegment: null,
        tractionLaw: false,
        chainLaw: false,
        closed: false,
        alerts: [],
      },
    },
    now: Date.parse("2026-12-05T15:00:00.000Z"),
  });

  assert.equal(
    meta.title,
    "Monarch Mountain Snow Stake Cam & Morning Snow Report — Closed Snow",
  );
  assert.equal(meta.ogTitle, "Monarch — Closed Snow");
  assert.equal(meta.canonical, "/closed-snow/monarch");
  assert.match(meta.description, /3" overnight \(4" in 24h\)/);
  assert.match(meta.description, /22" base/);
  assert.match(meta.description, /Open/);
  assert.match(meta.description, /2h 45m from Denver/);
  assert.equal(meta.imageUrl, shareCardOgUrl("monarch"));
  assert.match(meta.imageUrl, /\/v1\/og\/monarch\.jpg$/);
  assert.match(shareCardOgUrl("all"), /\/v1\/og\/all\.jpg$/);

  // Midnight rollover: cached Dec 5 report is stale on Dec 6 and omitted from description
  const afterMidnight = closedSnowResortSeoMeta({
    resort: monarch,
    condition: {
      resortId: "monarch",
      name: "Monarch",
      reportUrl: "https://skimonarch.com/conditions/",
      overnightLabel: "Overnight",
      skiDay: { date: "2026-12-05" },
      operatingStatus: {
        value: "open",
        source: "https://skimonarch.com/conditions/",
        reportedAt: "2026-12-05T12:30:00.000Z",
        field: "open-count",
      },
      season: {
        status: "open",
        checkedAt: "2026-12-05T12:30:00.000Z",
        source: "https://skimonarch.com/conditions/",
      },
      report: {
        status: "current",
        data: {
          reportedAt: "2026-12-05T12:30:00.000Z",
          location: "Resort",
          overnight: { min: 0, max: 0 },
          snow24: { min: 4, max: 4 },
          snow48: null,
          snow7: null,
          base: { min: 22, max: 22 },
        },
        lastAttemptAt: "2026-12-05T12:35:00.000Z",
        error: null,
      },
      snowpack: {
        data: {
          sourceUrl: "https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=701&state=CO",
          station: { name: "Porphyry Creek", triplet: "701:CO:SNTL", elevationFeet: 10760 },
          context: { distanceMiles: 5, caveat: "Nearby station" },
          swe: null,
          stationDepth: null,
          percentOfNormal: null,
        },
        freshness: { normal: "unavailable" },
      },
      summary: { text: "" },
      periods: [],
      history: [],
    },
    road: null,
    now: Date.parse("2026-12-06T08:00:00.000Z"),
  });
  assert.doesNotMatch(afterMidnight.description, /overnight|in 24h|base/);

  const jsonLd = closedSnowResortJsonLd({
    resort: monarch,
    condition: null,
    morningCamera: null,
  });
  assert.equal(jsonLd["@graph"][0]["@type"], "BreadcrumbList");
  assert.equal(jsonLd["@graph"][1]["@type"], "SkiResort");
  assert.equal(jsonLd["@graph"][1].name, "Monarch Mountain");
});
