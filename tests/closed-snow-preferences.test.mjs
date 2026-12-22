import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultPreferences,
  initialPreferences,
  parsePreferences,
  togglePassFilter,
} from "../src/lib/closed-snow-preferences.ts";
import {
  buildDocumentRefreshUrl,
  cleanRefreshParams,
} from "../src/lib/closed-snow-version.ts";
import { denverDateString } from "../src/lib/closed-snow.ts";

const page = "https://www.tunnel-trash.com/closed-snow";
const beforeMidnight = denverDateString(Date.parse("2026-11-29T06:59:59Z"));
const atMidnight = denverDateString(Date.parse("2026-11-29T07:00:00Z"));
const legacy = {
  filters: {
    passes: ["epic"],
    showFar: false,
    newSnowOnly: false,
    sortBy: "base",
  },
  gauges: "off",
  pinned: ["vail"],
};
const legacySinglePass = {
  ...legacy,
  filters: {
    pass: "epic",
    openOnly: false,
    newSnowOnly: false,
    sortBy: "base",
  },
};
const sameDay = { ...legacy, mode: "now", modeDate: "2026-11-28" };

test("the default grid shows all passes and hides farther resorts", () => {
  assert.deepEqual(defaultPreferences.filters, {
    passes: ["epic", "ikon", "independent"],
    showFar: false,
    newSnowOnly: false,
    sortBy: "fresh",
  });
  assert.deepEqual(parsePreferences(null), defaultPreferences);
});

test("old open-only settings have no effect on saved choices", () => {
  const filters = {
    passes: ["ikon", "independent"],
    newSnowOnly: true,
    sortBy: "drive",
  };
  const saved = { ...sameDay, filters, pinned: ["steamboat", "loveland"] };
  for (const previous of [{}, { openOnly: true }, { openOnly: false }]) {
    const raw = JSON.stringify({
      ...saved,
      filters: { ...filters, ...previous },
    });
    assert.deepEqual(parsePreferences(raw), {
      ...saved,
      filters: { ...filters, showFar: false },
    });
  }
  const legacyAll = JSON.stringify({
    ...saved,
    filters: { passes: [], openOnly: false, newSnowOnly: false, sortBy: "fresh" },
  });
  assert.deepEqual(parsePreferences(legacyAll).filters.passes, [
    "epic",
    "ikon",
    "independent",
  ]);
});

test("2h+ persists and only far=1 enables it in a shared link", () => {
  const saved = { ...sameDay, filters: { ...sameDay.filters, showFar: true } };
  const parsed = parsePreferences(JSON.stringify(saved));
  assert.deepEqual(parsed, saved);
  assert.equal(
    initialPreferences(parsed, new URL(page), beforeMidnight).filters.showFar,
    true,
  );
  for (const query of ["far=1", "open=1", "far=0", "far=true"]) {
    const url = new URL(`${page}?${query}`);
    assert.equal(
      initialPreferences(sameDay, url, beforeMidnight).filters.showFar,
      query === "far=1",
    );
  }
});

test("saved camera mode expires at Denver midnight", () => {
  const saved = parsePreferences(JSON.stringify(sameDay));
  assert.equal(
    initialPreferences(saved, new URL(page), beforeMidnight).mode,
    "now",
  );
  assert.equal(
    initialPreferences(saved, new URL(page), atMidnight).mode,
    "morning",
  );
});

test("older and malformed mode preferences keep existing filters and gauges", () => {
  const saved = parsePreferences(JSON.stringify(legacy));
  assert.deepEqual(saved, legacy);
  assert.deepEqual(parsePreferences(JSON.stringify(legacySinglePass)), legacy);
  assert.deepEqual(
    parsePreferences(
      JSON.stringify({
        ...legacy,
        filters: { ...legacySinglePass.filters, pass: "all" },
      }),
    ).filters.passes,
    ["epic", "ikon", "independent"],
  );
  assert.deepEqual(initialPreferences(saved, new URL(page), beforeMidnight), {
    mode: "morning",
    filters: legacy.filters,
    resortId: null,
  });
  const { pinned, ...withoutPins } = legacy;
  assert.deepEqual(parsePreferences(JSON.stringify(withoutPins)), {
    ...legacy,
    pinned: [],
  });

  for (const mode of [
    { mode: "unknown", modeDate: sameDay.modeDate },
    { mode: "now", modeDate: "bad-date" },
    { mode: "now" },
  ]) {
    const parsed = parsePreferences(JSON.stringify({ ...legacy, ...mode }));
    assert.equal(
      initialPreferences(parsed, new URL(page), beforeMidnight).mode,
      "morning",
    );
    assert.deepEqual(parsed.filters, legacy.filters);
    assert.equal(parsed.gauges, legacy.gauges);
    assert.deepEqual(parsed.pinned, pinned);
  }
  assert.deepEqual(parsePreferences("{"), defaultPreferences);
});

test("saved preferences reject extra fields and invalid pin lists", () => {
  for (const invalid of [
    { ...legacy, extra: true },
    { ...legacy, filters: { ...legacy.filters, extra: true } },
    { ...legacy, filters: { ...legacy.filters, pass: "epic" } },
    { ...legacy, filters: { ...legacy.filters, passes: ["other"] } },
    { ...legacy, filters: { ...legacy.filters, showFar: "false" } },
    { ...legacy, filters: { ...legacy.filters, showFar: null } },
    { ...legacy, pinned: null },
    { ...legacy, pinned: [""] },
    { ...legacy, pinned: ["a".repeat(41)] },
    { ...legacy, pinned: Array(21).fill("vail") },
  ]) {
    assert.equal(parsePreferences(JSON.stringify(invalid)), defaultPreferences);
  }
});

test("pass toggles stay independent when toggling on or off", () => {
  const all = ["epic", "ikon", "independent"];
  assert.deepEqual(togglePassFilter(all, "epic"), ["ikon", "independent"]);
  assert.deepEqual(togglePassFilter(["ikon", "independent"], "epic"), all);
  assert.deepEqual(togglePassFilter(["ikon", "independent"], "ikon"), [
    "independent",
  ]);
  assert.deepEqual(togglePassFilter(["independent"], "independent"), []);
  assert.deepEqual(togglePassFilter([], "ikon"), ["ikon"]);
  assert.deepEqual(togglePassFilter(["ikon"], "independent"), [
    "ikon",
    "independent",
  ]);
});

test("valid URL controls take precedence without changing saved preferences", () => {
  const saved = parsePreferences(JSON.stringify(sameDay));
  const url = new URL(
    `${page}?mode=morning&pass=ikon&sort=drive&far=1&snow=1&resort=copper#vail`,
  );
  assert.deepEqual(initialPreferences(saved, url, beforeMidnight), {
    mode: "morning",
    filters: {
      passes: ["ikon"],
      showFar: true,
      newSnowOnly: true,
      sortBy: "drive",
    },
    resortId: "copper",
  });
  assert.deepEqual(saved, sameDay);
  assert.equal(
    initialPreferences(defaultPreferences, new URL(`${page}?new=1`), beforeMidnight)
      .filters.newSnowOnly,
    true,
  );
  const nextDayUrl = new URL(`${page}?mode=now&pass=all#beaver%2Dcreek`);
  assert.deepEqual(initialPreferences(saved, nextDayUrl, atMidnight), {
    mode: "now",
    filters: { ...legacy.filters, passes: ["epic", "ikon", "independent"] },
    resortId: "beaver-creek",
  });
  assert.deepEqual(
    initialPreferences(defaultPreferences, new URL(`${page}?pass=independent`), beforeMidnight)
      .filters.passes,
    ["independent"],
  );
  assert.deepEqual(
    initialPreferences(
      defaultPreferences,
      new URL(`${page}?pass=independent,ikon`),
      beforeMidnight,
    ).filters.passes,
    ["ikon", "independent"],
  );
  assert.deepEqual(
    initialPreferences(
      defaultPreferences,
      new URL(`${page}?pass=epic,ikon,independent`),
      beforeMidnight,
    ).filters.passes,
    ["epic", "ikon", "independent"],
  );
  assert.deepEqual(
    parsePreferences(
      JSON.stringify({ ...legacy, filters: { ...legacy.filters, passes: ["independent", "epic"] } }),
    ).filters.passes,
    ["epic", "independent"],
  );
});

test("invalid URL controls fall back to saved preferences and a valid hash", () => {
  const saved = parsePreferences(JSON.stringify(sameDay));
  const url = new URL(
    `${page}?mode=unknown&pass=other&sort=other&far=true&snow=0&resort=%20#vail`,
  );
  assert.deepEqual(initialPreferences(saved, url, beforeMidnight), {
    mode: "now",
    filters: legacy.filters,
    resortId: "vail",
  });
  assert.equal(
    initialPreferences(saved, new URL(`${page}#%`), beforeMidnight).resortId,
    null,
  );
});

test("manual and automatic document refresh keep shared-link parameters and the hash", () => {
  const shared = "?mode=now&pass=ikon&sort=base&far=1&snow=1&resort=copper";
  const href = `${page}${shared}&cs_build=old#vail`;
  for (const [expectedBuild, extra] of [
    [null, ""],
    ["new", "&cs_build=new"],
  ]) {
    const refresh = buildDocumentRefreshUrl(href, "123", expectedBuild);
    assert.equal(refresh, `${page}${shared}${extra}&cs_refresh=123#vail`);
    assert.equal(
      cleanRefreshParams(refresh, "new").nextUrl,
      `/closed-snow${shared}#vail`,
    );
  }
});
