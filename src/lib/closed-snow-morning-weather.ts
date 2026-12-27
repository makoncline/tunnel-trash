import { z } from "zod";
import { CLOSED_SNOW_ORIGIN, type FetchCacheOptions } from "./closed-snow-display.ts";

export const CLOSED_SNOW_WEATHER_URL =
  process.env.NEXT_PUBLIC_CLOSED_SNOW_WEATHER_URL ??
  new URL("/v1/weather.json", CLOSED_SNOW_ORIGIN).toString();

const HOUR_MS = 3_600_000;

const morningWeatherResortSchema = z.object({
  resortId: z.string(),
  name: z.string(),
  gridUrl: z.string().url().nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  opensAt: z.string().datetime(),
  closesAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  retrievedAt: z.string().datetime().nullable(),
  elevationFeet: z.number().int().positive().nullable(),
  openTempF: z.number().int().nullable(),
  tempLowF: z.number().int().nullable(),
  tempHighF: z.number().int().nullable(),
  thawDuringLifts: z.boolean(),
  peakGustMph: z.number().int().nonnegative().nullable(),
  peakGustAt: z.string().datetime().nullable(),
  windDirectionDeg: z.number().int().min(0).max(360).nullable(),
  liftHoursSnowInches: z.number().finite().min(0).nullable(),
  snowStartAt: z.string().datetime().nullable(),
  snowEndAt: z.string().datetime().nullable(),
  avgCloudPct: z.number().int().min(0).max(100).nullable().optional(),
  maxCloudPct: z.number().int().min(0).max(100).nullable(),
});

const morningWeatherFeedSchema = z.object({
  schemaVersion: z.literal(1),
  generatedAt: z.string().datetime(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  source: z.literal("nws-gridpoints"),
  resorts: z.array(morningWeatherResortSchema),
});

export type MorningWeatherResort = z.infer<typeof morningWeatherResortSchema>;
export type MorningWeatherFeed = z.infer<typeof morningWeatherFeedSchema>;

const denverClockParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function formatShortHour(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const parts = Object.fromEntries(
    denverClockParts.formatToParts(new Date(ms)).map((part) => [part.type, part.value]),
  );
  const hour = parts.hour ?? "";
  const minute = parts.minute && parts.minute !== "00" ? `:${parts.minute}` : "";
  const period = parts.dayPeriod?.toLowerCase().startsWith("p") ? "p" : "a";
  return hour ? `${hour}${minute}${period}` : "";
}

export function skyLabel(avgCloudPct: number | null | undefined): string | null {
  if (avgCloudPct === null || avgCloudPct === undefined || !Number.isFinite(avgCloudPct)) {
    return null;
  }
  if (avgCloudPct <= 25) return "Sunny";
  if (avgCloudPct <= 65) return "Partly sunny";
  return "Cloudy";
}

export function compassDirection(deg: number | null): string | null {
  if (deg === null || !Number.isFinite(deg)) return null;
  const dirs = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
  ];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16] ?? null;
}

export function isFreshMorningWeather(
  feed: MorningWeatherFeed | null | undefined,
  now: number,
): feed is MorningWeatherFeed {
  if (!feed || !feed.resorts.length) return false;
  const latestClose = Math.max(...feed.resorts.map((r) => Date.parse(r.closesAt) || 0));
  const newestUpdate = Math.max(...feed.resorts.map((r) => Date.parse(r.updatedAt) || 0));
  if (!(latestClose > now)) return false;
  if (!(newestUpdate > 0) || now - newestUpdate > 24 * HOUR_MS) return false;
  return true;
}

export async function loadMorningWeather(
  request: typeof fetch = fetch,
  options?: FetchCacheOptions,
): Promise<MorningWeatherFeed | null> {
  try {
    const init: RequestInit & { next?: { revalidate: number } } =
      options?.revalidate !== undefined
        ? { next: { revalidate: options.revalidate } }
        : { cache: "no-store" };
    const response = await request(CLOSED_SNOW_WEATHER_URL, {
      ...init,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    const parsed = morningWeatherFeedSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
