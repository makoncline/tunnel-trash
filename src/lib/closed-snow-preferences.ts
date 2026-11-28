import { z } from "zod";

const cameraMode = z.enum(["morning", "now"]);
const passFilter = z.enum(["all", "epic", "ikon"]);
const sortBy = z.enum(["fresh", "week", "base", "drive"]);
const filtersSchema = z
  .object({
    pass: passFilter,
    openOnly: z.boolean(),
    newSnowOnly: z.boolean(),
    sortBy,
  })
  .strict();
const preferencesSchema = z
  .object({
    filters: filtersSchema,
    gauges: z.enum(["back", "diagonal", "off"]),
    pinned: z.array(z.string().min(1).max(40)).max(20).optional().default([]),
    mode: cameraMode.optional().catch(undefined),
    modeDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
  })
  .strict();
const resortIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type CameraMode = z.infer<typeof cameraMode>;
export type ResortFilters = z.infer<typeof filtersSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
export const defaultPreferences: Preferences = {
  filters: {
    pass: "all",
    openOnly: false,
    newSnowOnly: false,
    sortBy: "fresh",
  },
  gauges: "back",
  pinned: [],
};

export function parsePreferences(raw: string | null): Preferences {
  if (raw === null) return defaultPreferences;
  try {
    return preferencesSchema.parse(JSON.parse(raw));
  } catch {
    return defaultPreferences;
  }
}

function resortFromUrl(url: URL) {
  const resort = url.searchParams.get("resort");
  if (resort && resortIdPattern.test(resort)) return resort;
  try {
    const hash = decodeURIComponent(url.hash.slice(1));
    return resortIdPattern.test(hash) ? hash : null;
  } catch {
    return null;
  }
}

export function initialPreferences(
  saved: Preferences,
  url: URL,
  today: string,
) {
  const params = url.searchParams;
  const savedMode = saved.modeDate === today ? saved.mode : undefined;
  return {
    mode:
      cameraMode.safeParse(params.get("mode")).data ?? savedMode ?? "morning",
    filters: {
      pass: passFilter.safeParse(params.get("pass")).data ?? saved.filters.pass,
      sortBy: sortBy.safeParse(params.get("sort")).data ?? saved.filters.sortBy,
      openOnly: params.get("open") === "1" || saved.filters.openOnly,
      newSnowOnly: params.get("snow") === "1" || saved.filters.newSnowOnly,
    },
    resortId: resortFromUrl(url),
  };
}
