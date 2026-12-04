import { z } from "zod";
import { CLOSED_SNOW_ORIGIN, type FetchCacheOptions } from "./closed-snow-display.ts";

const resortCatalogEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  shortName: z.string().min(1).optional(),
  pass: z.enum(["epic", "ikon", "independent"]),
  regionId: z.string().min(1).optional(),
  nwsGrid: z.string().regex(/^[A-Z]{3}\/\d+,\d+$/).optional(),
  roads: z
    .object({
      mapsQuery: z.string().min(1).optional(),
    })
    .optional(),
});

const resortsCatalogSchema = z.object({
  resorts: z.array(resortCatalogEntrySchema),
});

export type ResortMeta = {
  id: string;
  name: string;
  shortName?: string;
  pass: "epic" | "ikon" | "independent";
  regionId?: string;
  nwsGrid?: string;
  mapsQuery?: string;
};

export type ResortMetaMap = Record<string, ResortMeta>;

export function buildResortMetaMap(
  entries: readonly z.infer<typeof resortCatalogEntrySchema>[],
): ResortMetaMap {
  const map: ResortMetaMap = {};
  for (const entry of entries) {
    map[entry.id] = {
      id: entry.id,
      name: entry.name,
      shortName: entry.shortName,
      pass: entry.pass,
      regionId: entry.regionId,
      nwsGrid: entry.nwsGrid,
      mapsQuery: entry.roads?.mapsQuery,
    };
  }
  return map;
}

export async function loadResortsMeta(
  request: typeof fetch = fetch,
  cache?: FetchCacheOptions,
  timeoutMs = 3_000,
): Promise<ResortMetaMap> {
  try {
    const response = await request(`${CLOSED_SNOW_ORIGIN}/v1/resorts.json`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      ...(cache ? { next: cache } : { cache: "no-store" }),
    });
    if (!response.ok) return {};
    const parsed = resortsCatalogSchema.safeParse(await response.json());
    if (!parsed.success) return {};
    return buildResortMetaMap(parsed.data.resorts);
  } catch {
    return {};
  }
}
