import { z } from "zod";
import { currentBrief } from "./closed-snow-freshness.ts";

const CLOSED_SNOW_ORIGIN =
  process.env.NEXT_PUBLIC_CLOSED_SNOW_ORIGIN ?? "https://closed-snow.makon.dev";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().min(1).max(600).refine((s) => !/https?:|<|>|[\x00-\x1f]/i.test(s));
const headline = z.string().min(1).max(120).refine((s) => !/https?:|<|>|[\x00-\x1f]/i.test(s));
const pass = z.enum(["epic", "ikon"]);
const outlookRegion = z.object({
  id: text,
  label: text,
  snowfall: text,
  lead: z.boolean().optional(),
}).strict();
export const outlookEventSchema = z.object({
  window: text,
  snowfall: text,
  agreement: text,
  confidence: text.optional(),
  regions: z.array(outlookRegion).max(6).optional(),
  trend: z.enum(["up", "down", "steady", "new"]),
  trendNote: text,
}).strict();
const modelOutlook = z.object({
  initializedAt: z.string().datetime(),
  comparedTo: z.string().datetime().nullable(),
  models: z.array(text).min(1).max(6),
  summary: text,
  events: z.array(outlookEventSchema).max(3),
  attribution: text,
}).strict();
export const briefSchema = z.object({
  schemaVersion: z.literal(1), date, generatedAt: z.string().datetime(),
  edition: z.enum(["morning", "evening"]).optional(),
  headline: headline.optional(),
  paragraphs: z.array(text).min(1).max(3),
  picks: z.array(z.object({
    resortId: z.string().regex(/^[a-z]+(?:-[a-z]+)*$/), resortName: text, date,
    kind: z.enum(["pick", "watch"]), scope: z.enum(["overall", "epic", "ikon"]), pass: pass.nullable(), reason: text,
  }).strict()).max(6),
  modelOutlook: modelOutlook.optional(),
}).strict();
export type Brief = z.infer<typeof briefSchema>;
export type OutlookSource = { initializedAt: string };

export function selectActiveOutlook<T extends OutlookSource>(
  forecastOutlook: T | null | undefined,
  briefOutlook: T | null | undefined,
): T | null {
  if (forecastOutlook && briefOutlook) {
    return Date.parse(forecastOutlook.initializedAt) > Date.parse(briefOutlook.initializedAt)
      ? forecastOutlook
      : briefOutlook;
  }
  return forecastOutlook ?? briefOutlook ?? null;
}

export { currentBrief } from "./closed-snow-freshness.ts";

export async function loadBrief(
  request: typeof fetch = fetch,
  options?: { revalidate?: number },
) {
  try {
    const init: RequestInit & { next?: { revalidate: number } } =
      options?.revalidate !== undefined
        ? { next: { revalidate: options.revalidate } }
        : { cache: "no-store" };
    const response = await request(new URL("/v1/brief.json", CLOSED_SNOW_ORIGIN), {
      ...init, signal: AbortSignal.timeout(3500), redirect: "error",
    });
    if (!response.ok) return null;
    if (Number(response.headers.get("content-length")) > 8192) return null;
    const json = await response.text();
    if (json.length > 8192) return null;
    const parsed = briefSchema.safeParse(JSON.parse(json));
    return parsed.success && currentBrief(parsed.data, Date.now()) ? parsed.data : null;
  } catch {
    return null;
  }
}
