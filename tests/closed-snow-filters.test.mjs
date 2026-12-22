import assert from "node:assert/strict";
import { test } from "node:test";
import { filterResorts } from "../src/lib/closed-snow-filters.ts";
import {
  defaultPreferences,
  togglePassFilter,
} from "../src/lib/closed-snow-preferences.ts";
import { isFarResort } from "../src/lib/closed-snow-roads.ts";
import { SEO_RESORTS } from "../src/lib/closed-snow-seo.ts";

test("only a baseline drive over two hours counts as farther", () => {
  const roads = {
    resorts: [
      {
        resortId: "new",
        drive: { baselineSeconds: 7201, travelSeconds: 7000 },
      },
      { resortId: "steamboat", drive: { baselineSeconds: 7200 } },
      {
        resortId: "monarch",
        drive: { baselineSeconds: 7199, travelSeconds: 9000 },
      },
    ],
  };
  assert.equal(isFarResort("new", roads), true);
  assert.equal(isFarResort("steamboat", roads), false);
  assert.equal(isFarResort("monarch", roads), false);
});

test("only Steamboat and Monarch default to farther when drive data is missing", () => {
  for (const id of ["steamboat", "monarch", "vail", "new"]) {
    const expected = id === "steamboat" || id === "monarch";
    assert.equal(isFarResort(id), expected);
    assert.equal(isFarResort(id, null), expected);
    assert.equal(isFarResort(id, { resorts: [] }), expected);
    assert.equal(
      isFarResort(id, { resorts: [{ resortId: id, drive: null }] }),
      expected,
    );
  }
});

const resorts = SEO_RESORTS.map(({ id, name }) => ({ resortId: id, name }));
const ids = (entries) => entries.map(({ resortId }) => resortId);

function grid(filters = {}, options = {}) {
  const { visibleResorts, hiddenFarResorts } = filterResorts({
    resorts,
    filters: { ...defaultPreferences.filters, ...filters },
    roads: null,
    pinned: new Set(),
    hasNewSnow: (resort) => resort.resortId === "steamboat",
    ...options,
  });
  return { visible: ids(visibleResorts), hidden: ids(hiddenFarResorts) };
}

test("pass toggles narrow both the grid and the farther resort list", () => {
  assert.equal(grid().visible.length, 9);
  assert.deepEqual(grid().hidden, ["steamboat", "monarch"]);
  assert.deepEqual(grid({ showFar: true }), {
    visible: ids(resorts),
    hidden: [],
  });

  let passes = togglePassFilter(defaultPreferences.filters.passes, "epic");
  assert.deepEqual(passes, ["ikon", "independent"]);
  assert.deepEqual(grid({ passes }).hidden, ["steamboat", "monarch"]);
  assert.equal(grid({ passes, showFar: true }).visible.length, 7);
  passes = togglePassFilter(passes, "independent");
  assert.deepEqual(passes, ["ikon"]);
  assert.deepEqual(grid({ passes }).hidden, ["steamboat"]);
  assert.deepEqual(grid({ passes, showFar: true }).visible, [
    "copper",
    "arapahoe-basin",
    "winter-park",
    "eldora",
    "steamboat",
  ]);
  passes = togglePassFilter(passes, "independent");
  passes = togglePassFilter(passes, "ikon");
  assert.deepEqual(grid({ passes }), {
    visible: ["loveland"],
    hidden: ["monarch"],
  });
  assert.deepEqual(grid({ passes, showFar: true }).visible, [
    "loveland",
    "monarch",
  ]);
  assert.deepEqual(
    grid({ passes: togglePassFilter(passes, "independent") }),
    { visible: [], hidden: [] },
  );
  assert.deepEqual(grid({ passes: ["epic"] }).hidden, []);
});

test("pins bypass distance but still respect pass and new snow", () => {
  const options = { pinned: new Set(["monarch"]) };
  const { visible, hidden } = grid({}, options);
  assert.ok(visible.includes("monarch"));
  assert.deepEqual(hidden, ["steamboat"]);
  assert.deepEqual(
    grid({}, { pinned: new Set(["monarch", "steamboat"]) }),
    grid({ showFar: true }),
  );
  assert.deepEqual(
    grid({ passes: ["ikon"] }, options),
    grid({ passes: ["ikon"] }),
  );
  assert.deepEqual(grid({ newSnowOnly: true }, options), {
    visible: [],
    hidden: ["steamboat"],
  });
  assert.deepEqual(grid({ newSnowOnly: true, showFar: true }, options), {
    visible: ["steamboat"],
    hidden: [],
  });
  assert.deepEqual(grid({ newSnowOnly: true, passes: ["epic"] }, options), {
    visible: [],
    hidden: [],
  });
});

test("new resorts use live pass and drive data without a catalog change", () => {
  const options = {
    resorts: [{ resortId: "new" }],
    resortsMeta: { new: { pass: "epic" } },
    roads: { resorts: [{ resortId: "new", drive: { baselineSeconds: 8100 } }] },
  };
  assert.deepEqual(grid({ passes: ["epic"] }, options).hidden, ["new"]);
  assert.deepEqual(
    grid({ passes: ["ikon"], showFar: true }, options).visible,
    [],
  );
  assert.deepEqual(grid({ showFar: true }, options).visible, ["new"]);
  const noMeta = { ...options, resortsMeta: {} };
  assert.deepEqual(grid({}, noMeta).hidden, ["new"]);
  assert.deepEqual(grid({ passes: ["epic"] }, noMeta).hidden, []);
});
