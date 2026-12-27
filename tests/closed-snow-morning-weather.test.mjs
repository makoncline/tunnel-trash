import assert from "node:assert/strict";
import test from "node:test";
import {
  compassDirection,
  formatShortHour,
  isFreshMorningWeather,
  skyLabel,
} from "../src/lib/closed-snow-morning-weather.ts";

test("formatShortHour formats America/Denver times consistently without AM/PM leakage", () => {
  assert.equal(formatShortHour("2026-12-27T15:30:00.000Z"), "8:30a");
  assert.equal(formatShortHour("2026-12-27T19:00:00.000Z"), "12p");
  assert.equal(formatShortHour("2026-12-27T21:00:00.000Z"), "2p");
  assert.equal(formatShortHour(null), "");
});

test("skyLabel classifies average lift-hours cloud cover cleanly", () => {
  assert.equal(skyLabel(15), "Sunny");
  assert.equal(skyLabel(25), "Sunny");
  assert.equal(skyLabel(45), "Partly sunny");
  assert.equal(skyLabel(65), "Partly sunny");
  assert.equal(skyLabel(80), "Cloudy");
  assert.equal(skyLabel(null), null);
});

test("compassDirection converts degrees to 16-point cardinal strings", () => {
  assert.equal(compassDirection(0), "N");
  assert.equal(compassDirection(270), "W");
  assert.equal(compassDirection(292), "WNW");
  assert.equal(compassDirection(null), null);
});

test("isFreshMorningWeather expires after lift closing or 24h source age", () => {
  const feed = {
    schemaVersion: 1,
    generatedAt: "2026-12-27T13:15:00.000Z",
    date: "2026-12-27",
    source: "nws-gridpoints",
    resorts: [
      {
        resortId: "eldora",
        name: "Eldora",
        gridUrl: "https://api.weather.gov/gridpoints/BOU/43,72",
        date: "2026-12-27",
        opensAt: "2026-12-27T15:30:00.000Z",
        closesAt: "2026-12-27T23:00:00.000Z",
        updatedAt: "2026-12-27T06:45:00.000Z",
        retrievedAt: "2026-12-27T13:15:00.000Z",
        elevationFeet: 10223,
        openTempF: 18,
        tempLowF: 18,
        tempHighF: 22,
        thawDuringLifts: false,
        peakGustMph: 35,
        peakGustAt: "2026-12-27T15:30:00.000Z",
        windDirectionDeg: 270,
        liftHoursSnowInches: 0.1,
        snowStartAt: null,
        snowEndAt: null,
        avgCloudPct: 40,
        maxCloudPct: 56,
      },
    ],
  };
  assert.equal(isFreshMorningWeather(feed, Date.parse("2026-12-27T18:00:00Z")), true);
  // After lifts close at 4:00 PM MT (23:00Z)
  assert.equal(isFreshMorningWeather(feed, Date.parse("2026-12-27T23:05:00Z")), false);
  // Stale NWS grid (>24h old)
  const staleFeed = {
    ...feed,
    resorts: [{ ...feed.resorts[0], updatedAt: "2026-12-25T06:45:00.000Z" }],
  };
  assert.equal(isFreshMorningWeather(staleFeed, Date.parse("2026-12-27T18:00:00Z")), false);
});
