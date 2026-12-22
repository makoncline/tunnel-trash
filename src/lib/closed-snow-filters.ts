import type { ResortConditions } from "./closed-snow.ts";
import { RESORT_OUTLOOK_REGION } from "./closed-snow-pins.ts";
import { passOptions, type ResortFilters } from "./closed-snow-preferences.ts";
import type { ResortMetaMap } from "./closed-snow-resorts.ts";
import { isFarResort } from "./closed-snow-road-display.ts";
import type { RoadsFeed } from "./closed-snow-roads.ts";
import { findSeoResort } from "./closed-snow-seo.ts";

export function filterResorts({
  resorts,
  filters,
  resortsMeta,
  roads,
  pinned,
  hasNewSnow,
}: {
  resorts: readonly ResortConditions[];
  filters: ResortFilters;
  resortsMeta?: ResortMetaMap;
  roads: RoadsFeed | null;
  pinned: ReadonlySet<string>;
  hasNewSnow: (resort: ResortConditions) => boolean;
}) {
  const visibleResorts: ResortConditions[] = [];
  const hiddenFarResorts: ResortConditions[] = [];
  const allPassesSelected = filters.passes.length === passOptions.length;
  for (const resort of resorts) {
    const id = resort.resortId;
    if (!allPassesSelected) {
      const pass = resortsMeta?.[id]?.pass ?? findSeoResort(id)?.pass;
      if (!pass || !filters.passes.includes(pass)) continue;
    }
    if (filters.newSnowOnly && !hasNewSnow(resort)) continue;
    if (!filters.showFar && !pinned.has(id) && isFarResort(id, roads)) {
      hiddenFarResorts.push(resort);
    } else {
      visibleResorts.push(resort);
    }
  }
  return { visibleResorts, hiddenFarResorts };
}

export function visibleOutlookRegionIds({
  resortIds,
  filters,
  resortsMeta,
  roads,
  pinned,
  regionByResort,
}: {
  resortIds: readonly string[];
  filters: Pick<ResortFilters, "passes" | "showFar">;
  resortsMeta?: ResortMetaMap;
  roads: RoadsFeed | null;
  pinned: ReadonlySet<string>;
  regionByResort?: Record<string, string | undefined>;
}): Set<string> {
  const ids = resortIds.length ? resortIds : Object.keys(RESORT_OUTLOOK_REGION);
  const allPassesSelected = filters.passes.length === passOptions.length;
  const visible = new Set<string>();
  for (const id of ids) {
    if (!allPassesSelected) {
      const pass = resortsMeta?.[id]?.pass ?? findSeoResort(id)?.pass;
      if (!pass || !filters.passes.includes(pass)) continue;
    }
    if (!filters.showFar && !pinned.has(id) && isFarResort(id, roads)) continue;
    const regionId = regionByResort?.[id] ?? RESORT_OUTLOOK_REGION[id];
    if (regionId) visible.add(regionId);
  }
  return visible;
}

function parseSnowfallHigh(snowfall: string): number {
  if (/under\s+1/i.test(snowfall)) return 0.5;
  const matches = snowfall.match(/\d+(?:\.\d+)?/g);
  if (!matches) return 0;
  return Math.max(...matches.map(Number));
}

export function filterOutlookRegions<
  T extends { id: string; snowfall: string; lead?: boolean },
>(regions: readonly T[], visibleRegionIds: ReadonlySet<string>): T[] {
  const kept = regions.filter((region) => visibleRegionIds.has(region.id));
  if (kept.length === 0 || kept.length === regions.length) return [...kept];
  if (kept.some((region) => region.lead)) return [...kept];
  const highs = kept.map((region) => parseSnowfallHigh(region.snowfall));
  const peak = Math.max(...highs);
  const floor = Math.min(...highs);
  const hasSpread = kept.length >= 2 && peak >= 2 && peak - floor >= 1;
  return kept.map((region, index) =>
    hasSpread && highs[index]! >= peak - 0.8
      ? { ...region, lead: true }
      : region,
  );
}
