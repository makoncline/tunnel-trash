import type { ResortConditions } from "./closed-snow.ts";
import type { ResortFilters } from "./closed-snow-preferences.ts";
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
  for (const resort of resorts) {
    const id = resort.resortId;
    if (filters.passes.length) {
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
