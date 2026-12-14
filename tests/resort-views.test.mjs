import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { SEO_RESORTS } from "../src/lib/closed-snow-seo.ts";
import {
  denverDateString,
  offsetDate,
} from "../src/lib/closed-snow-display.ts";
import { resortViews, resortViewForDate } from "../src/lib/resort-views.ts";

test("The gallery includes a different local illustration for every resort", async () => {
  assert.deepEqual(
    resortViews.map(({ id }) => id).sort(),
    SEO_RESORTS.map(({ id }) => id).sort(),
  );
  const drawings = new Set();
  for (const { id } of resortViews) {
    const file = await readFile(
      new URL("../public/resort-art/" + id + ".svg", import.meta.url),
      "utf8",
    );
    assert.match(file, /^<svg /);
    assert.doesNotMatch(file, /<script|<image|href=/i);
    drawings.add(file);
  }
  assert.equal(drawings.size, resortViews.length);
});
test("Every resort gets a day before the artwork repeats, including over New Year", () => {
  const start = "2026-12-28";
  const cycle = Array.from({ length: resortViews.length }, (_, i) =>
    resortViewForDate(offsetDate(start, i)),
  );
  assert.equal(new Set(cycle).size, resortViews.length);
  assert.equal(resortViewForDate(offsetDate(start, cycle.length)), cycle[0]);
});
test("The view changes at Denver midnight and stays the same across both DST shifts", () => {
  for (const date of ["2026-03-08", "2026-11-01"]) {
    const pick = (iso) => resortViewForDate(denverDateString(Date.parse(iso)));
    const midnight = date === "2026-03-08" ? "07" : "06";
    const nextMidnight = midnight === "07" ? "06" : "07";
    const first = Date.parse(date + "T" + midnight + ":00:00Z");
    const last =
      Date.parse(offsetDate(date, 1) + "T" + nextMidnight + ":00:00Z") - 1;
    const at = (ms) => pick(new Date(ms).toISOString());
    assert.notEqual(at(first - 1), at(first));
    assert.equal(at(first), at(last));
    assert.notEqual(at(last), at(last + 1));
  }
});
