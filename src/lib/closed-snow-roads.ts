import { z } from "zod";

const CLOSED_SNOW_ORIGIN =
  process.env.NEXT_PUBLIC_CLOSED_SNOW_ORIGIN ?? "https://closed-snow.makon.dev";

export const CLOSED_SNOW_ROADS_URL =
  process.env.NEXT_PUBLIC_CLOSED_SNOW_ROADS_URL ??
  new URL("/v1/roads.json", CLOSED_SNOW_ORIGIN).toString();

const nullableTime = z.string().datetime().nullable();
const nullableText = z.string().nullable();
const nonNegInt = z.number().int().nonnegative();

const sourceSchema = z
  .object({
    fetchedAt: nullableTime,
    lastAttemptAt: nullableTime,
    error: nullableText,
  })
  .strict();

const alertSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(["closure", "chain-law", "commercial-chain-law", "traction-law", "incident"]),
    route: z.string(),
    title: z.string(),
    summary: nullableText,
    severity: nullableText,
    updatedAt: nullableTime,
    resorts: z.array(z.string()),
    url: z.string().url(),
  })
  .strict();

const driveSampleSchema = z
  .object({
    at: z.string().datetime(),
    travelSeconds: nonNegInt,
    delaySeconds: nonNegInt,
  })
  .strict();

const driveSchema = z
  .object({
    capturedAt: z.string().datetime(),
    travelSeconds: nonNegInt,
    baselineSeconds: nonNegInt,
    delaySeconds: nonNegInt,
    trend30mSeconds: z.number().int().nullable(),
    trend: z.enum(["rising", "falling", "steady"]).nullable(),
    samples: z.array(driveSampleSchema),
  })
  .strict();

const roadStateSchema = z
  .object({
    surface: z.enum(["dry", "wet", "slush", "snow", "icy", "closed", "unknown"]),
    worstCondition: nullableText,
    worstSegment: nullableText,
    tractionLaw: z.boolean(),
    chainLaw: z.boolean(),
    commercialChainLaw: z.boolean().optional(),
    closed: z.boolean(),
    alerts: z.array(alertSchema),
  })
  .strict();

const resortRoadEntrySchema = z
  .object({
    resortId: z.string(),
    name: z.string(),
    drive: driveSchema.nullable(),
    road: roadStateSchema,
  })
  .strict();

export const roadsSchema = z
  .object({
    schemaVersion: z.literal(1),
    generatedAt: z.string().datetime(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    runId: nullableText,
    origin: z
      .object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
      })
      .strict(),
    sources: z
      .object({
        tomtom: sourceSchema,
        cotrip: sourceSchema,
      })
      .strict(),
    corridorAlerts: z.array(alertSchema),
    resorts: z.array(resortRoadEntrySchema),
  })
  .strict();

export type RoadAlert = z.infer<typeof alertSchema>;
export type DriveSample = z.infer<typeof driveSampleSchema>;
export type DriveInfo = z.infer<typeof driveSchema>;
export type ResortRoadState = z.infer<typeof roadStateSchema>;
export type ResortRoadEntry = z.infer<typeof resortRoadEntrySchema>;
export type RoadsFeed = z.infer<typeof roadsSchema>;

export * from "./closed-snow-road-display.ts";

export async function loadRoads(
  request: typeof fetch = fetch,
  options?: { revalidate?: number },
): Promise<RoadsFeed | null> {
  try {
    const init: RequestInit & { next?: { revalidate: number } } =
      options?.revalidate !== undefined
        ? { next: { revalidate: options.revalidate } }
        : { cache: "no-store" };
    const response = await request(CLOSED_SNOW_ROADS_URL, {
      ...init,
      signal: AbortSignal.timeout(4000),
      redirect: "error",
    });
    if (!response.ok) return null;
    const parsed = roadsSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
