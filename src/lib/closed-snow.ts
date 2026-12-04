import { z } from "zod";

export const CLOSED_SNOW_ORIGIN =
  process.env.NEXT_PUBLIC_CLOSED_SNOW_ORIGIN ?? "https://closed-snow.makon.dev";

const imageAsset = z.object({
  file: z.string().regex(/^[a-f0-9]{64}\.(jpg|avif)$/),
});

const clipSchema = z.object({
  kind: z.enum([
    "until-clearing",
    "until-opening",
    "close-to-open",
    "today",
    "last-24h",
    "last-48h",
    "last-72h",
  ]),
  asset: z.object({ file: z.string().regex(/^[a-f0-9]{64}\.mp4$/) }),
  timeline: z.object({ file: z.string().regex(/^[a-f0-9]{64}\.json$/) }),
  from: z.string().datetime(),
  to: z.string().datetime(),
  observations: z.number().int().nonnegative(),
  maxGapMinutes: z.number().nonnegative(),
  complete: z.boolean(),
});

const guideAsset = z.object({ file: z.string().regex(/^[a-f0-9]{64}\.svg$/) });
const clearReference = z.object({
  image: imageAsset,
  capturedAt: z.string().datetime(),
  timeBasis: z.string(),
  overlay: guideAsset.nullable(),
  diagonalOverlay: guideAsset.nullable(),
});
const snowBandValues = [
  "none",
  "0-2",
  "2-4",
  "4-8",
  "8-12",
  "12+",
  "uncertain",
] as const;
export type SnowBand = (typeof snowBandValues)[number];
const legacyBandMap: Record<string, SnowBand> = {
  dusting: "0-2",
  some: "2-4",
  "a-lot": "4-8",
  extreme: "12+",
};
export function normalizeSnowBand(value?: string | null): SnowBand | null {
  if (!value) return null;
  if (value in legacyBandMap) return legacyBandMap[value]!;
  return (snowBandValues as readonly string[]).includes(value)
    ? (value as SnowBand)
    : null;
}

const snowBandEnum = z.preprocess(
  (value) =>
    typeof value === "string" ? (normalizeSnowBand(value) ?? value) : value,
  z.enum(snowBandValues),
);

export function snowBandLabel(band: string): string {
  switch (normalizeSnowBand(band) ?? band) {
    case "none":
      return "none";
    case "0-2":
    case "2-4":
      return "some";
    case "4-8":
    case "8-12":
      return "lots";
    case "12+":
      return "extreme";
    case "uncertain":
      return "uncertain";
    default:
      return String(band);
  }
}

export function hasStakeSnow(band?: string | null): boolean {
  const normalized = normalizeSnowBand(band);
  return (
    normalized === "0-2" ||
    normalized === "2-4" ||
    normalized === "4-8" ||
    normalized === "8-12" ||
    normalized === "12+"
  );
}

const cameraSchema = z.object({
  stakeId: z.string(),
  cameraId: z.string(),
  name: z.string().min(1),
  observationId: z.string(),
  capturedAt: z.string().datetime(),
  sourceAt: z.string().datetime().nullable(),
  timeBasis: z.string(),
  stale: z.boolean(),
  selection: z.enum(["snapshot", "pre-clear"]),
  note: z.string(),
  image: imageAsset,
  thumbnail: z.object({
    file: z.string().regex(/^[a-f0-9]{64}\.webp$/),
  }).nullable().optional().catch(undefined),
  blurDataUrl: z
    .string()
    .regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/)
    .max(1024)
    .nullable()
    .optional()
    .catch(undefined),
  overlay: guideAsset.nullable(),
  diagonalOverlay: guideAsset.nullable(),
  clearedReference: clearReference.nullable(),
  morning: z
    .object({
      date: z.string(),
      basis: z.enum([
        "before-clearing",
        "at-opening",
        "so-far",
        "unavailable",
        "manual",
      ]),
    })
    .nullable(),
  details: z.object({
    seasonStatus: z.enum(["open", "not-yet-open", "closed", "unknown"]),
    latestCapture: z
      .object({ capturedAt: z.string().datetime(), timeBasis: z.string() })
      .nullable(),
    clearing: z.object({
      status: z.enum([
        "observed",
        "not-observed",
        "no-snow",
        "uncertain",
        "unreviewed",
      ]),
      reviewedAt: z.string().datetime().nullable(),
      from: z.string().datetime().nullable(),
      to: z.string().datetime().nullable(),
      timeBasis: z.enum(["fetch", "source"]).nullable(),
    }),
  }),
  clips: z.array(z.unknown()),
  sourceSha: z.string().optional(),
  snowBand: z
    .object({
      band: snowBandEnum,
      observationId: z.string(),
      capturedAt: z.string().datetime(),
    })
    .nullable()
    .optional(),
});

const manifestSchema = z.object({
  schemaVersion: z.literal(1),
  product: z.literal("closed-snow"),
  kind: z.enum(["current", "morning"]),
  runId: z.string().uuid(),
  generatedAt: z.string().datetime(),
  date: z.string().nullable(),
  entries: z.array(z.unknown()),
  omissions: z.array(z.object({ stakeId: z.string(), reason: z.string() })),
});

export type Clip = z.infer<typeof clipSchema>;
export type Camera = Omit<z.infer<typeof cameraSchema>, "clips"> & {
  clips: Clip[];
};
export type FeedKind = "current" | "morning";
export type Feed = {
  kind: FeedKind;
  checkedAt: number;
  runId: string | null;
  generatedAt: string | null;
  date: string | null;
  entries: Camera[];
  omissions: { stakeId: string; reason: string }[];
  requestId: string | null;
  correlationId: string | null;
  issue: string | null;
};

export function assetUrl(file: string) {
  return `${CLOSED_SNOW_ORIGIN}/assets/${file}`;
}

export function isSameCapture(
  a: Pick<Camera, "observationId" | "image" | "sourceSha"> | null | undefined,
  b: Pick<Camera, "observationId" | "image" | "sourceSha"> | null | undefined,
) {
  if (!a || !b) return false;
  return (
    a.observationId === b.observationId ||
    a.image.file === b.image.file ||
    (!!a.sourceSha && a.sourceSha === b.sourceSha)
  );
}

export type FetchCacheOptions = { revalidate?: number };
function cacheInit(options?: FetchCacheOptions): RequestInit & { next?: { revalidate: number } } {
  return options?.revalidate !== undefined
    ? { next: { revalidate: options.revalidate } }
    : { cache: "no-store" };
}

export async function loadFeed(
  kind: FeedKind,
  request: typeof fetch = fetch,
  options?: FetchCacheOptions,
): Promise<Feed> {
  const feed: Feed = {
    kind,
    checkedAt: Date.now(),
    runId: null,
    generatedAt: null,
    date: null,
    entries: [],
    omissions: [],
    requestId: null,
    correlationId: null,
    issue: null,
  };
  try {
    const response = await request(`${CLOSED_SNOW_ORIGIN}/v1/${kind}.json`, {
      ...cacheInit(options),
      signal: AbortSignal.timeout(8000),
    });
    feed.requestId = response.headers.get("x-request-id");
    feed.correlationId = response.headers.get("x-correlation-id");
    if (!response.ok) throw new Error("Feed request failed");
    const manifest = manifestSchema.parse(await response.json());
    if (manifest.kind !== kind) throw new Error("Feed kind does not match");
    Object.assign(feed, {
      runId: manifest.runId,
      generatedAt: manifest.generatedAt,
      date: manifest.date,
      omissions: manifest.omissions,
    });
    let skipped = 0;
    for (const entry of manifest.entries) {
      const camera = cameraSchema.safeParse(entry);
      if (!camera.success) {
        skipped++;
        continue;
      }
      const clips: Clip[] = [];
      for (const item of camera.data.clips) {
        const clip = clipSchema.safeParse(item);
        if (clip.success) clips.push(clip.data);
        else skipped++;
      }
      feed.entries.push({ ...camera.data, clips });
    }
    if (skipped) feed.issue = "Some camera data could not be read.";
  } catch {
    feed.issue =
      "This feed could not be loaded. Select the other view or refresh.";
  }
  return feed;
}

const timelineSchema = z.object({
  schemaVersion: z.literal(1),
  fps: z.literal(24),
  frames: z
    .array(
      z.object({
        observationId: z.string(),
        sourceSha: z.string(),
        capturedAt: z.string().datetime(),
        timeBasis: z.string(),
      }),
    )
    .length(72),
});
export type ClipTimeline = z.infer<typeof timelineSchema>;
export async function loadTimeline(file: string): Promise<ClipTimeline> {
  const response = await fetch(assetUrl(file), {
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Frame times unavailable");
  return timelineSchema.parse(await response.json());
}

const depth = z.object({ min: z.number(), max: z.number() });
const countPair = z.object({
  open: z.number().int().nonnegative(),
  total: z.number().int().positive(),
});
const conditionsEntrySchema = z.object({
  resortId: z.string(),
  name: z.string().min(1),
  reportUrl: z.string().url(),
  overnightLabel: z.string(),
  skiDay: z.object({ date: z.string() }),
  operatingStatus: z.object({
    value: z.enum(["open", "closed", "unknown"]),
    source: z.string().url().nullable(),
    reportedAt: z.string().datetime().nullable(),
    field: z.string().nullable(),
    lifts: countPair.nullable().optional(),
    trails: countPair.nullable().optional(),
  }),
  season: z.object({
    status: z.string(),
    checkedAt: z.string().datetime(),
    source: z.string().url(),
  }),
  report: z.object({
    status: z.enum(["current", "stale", "unavailable"]),
    data: z
      .object({
        reportedAt: z.string().datetime().nullable(),
        location: z.string(),
        overnight: depth.nullable(),
        snow24: depth.nullable(),
        snow48: depth.nullable(),
        snow7: depth.nullable(),
        base: depth.nullable(),
      })
      .nullable(),
    lastAttemptAt: z.string().datetime().nullable(),
    error: z.string().nullable(),
  }),
  snowpack: z.object({
    data: z.object({
      sourceUrl: z.string().url(),
      station: z.object({
        name: z.string(),
        triplet: z.string(),
        elevationFeet: z.number(),
      }),
      context: z.object({ distanceMiles: z.number(), caveat: z.string() }),
      swe: z
        .object({
          value: z.number(),
          reportedAt: z.string().datetime(),
          provider: z.string(),
        })
        .nullable(),
      stationDepth: z
        .object({
          value: z.number(),
          reportedAt: z.string().datetime(),
          provider: z.string(),
        })
        .nullable(),
      percentOfNormal: z.number().nullable(),
    }),
    freshness: z.object({
      normal: z.enum(["current", "stale", "unavailable"]),
    }),
  }),
  summary: z.object({ text: z.string() }),
  periods: z.array(
    z.object({
      label: z.string(),
      snow24: depth.nullable(),
      reportedDays: z.number().int(),
      totalDays: z.number().int(),
    }),
  ),
  history: z
    .array(
      z.object({
        date: z.string(),
        snow24: depth.nullable(),
        overnight: depth.nullable().optional(),
        reportedAt: z.string().datetime().nullable(),
        snow24Source: z.object({
          name: z.string(),
          url: z.string().url(),
          reportedAt: z.string().datetime().nullable(),
        }).optional(),
        stake: z
          .object({
            capturedAt: z.string().datetime(),
            basis: z.enum([
              "before-clearing",
              "at-opening",
              "so-far",
              "manual",
            ]),
            timeBasis: z.string(),
            image: imageAsset,
            overlay: guideAsset.nullable(),
            snowBand: snowBandEnum.nullable().optional(),
            clearingStatus: z
              .enum([
                "observed",
                "not-observed",
                "no-snow",
                "uncertain",
                "unreviewed",
              ])
              .nullable()
              .optional(),
            clearing: z
              .object({
                from: z.string().datetime(),
                to: z.string().datetime(),
                timeBasis: z.enum(["fetch", "source"]).nullable(),
              })
              .nullable(),
          })
          .nullable(),
      }),
    )
    .length(6),
});
const conditionsSchema = z.object({
  schemaVersion: z.literal(1),
  runId: z.string().uuid(),
  builtAt: z.string().datetime(),
  date: z.string(),
  entries: z.array(z.unknown()),
});

export type Depth = z.infer<typeof depth>;

const snowBandRanks: Record<SnowBand, number> = {
  "12+": 0.95,
  "8-12": 0.8,
  "4-8": 0.65,
  "2-4": 0.45,
  "0-2": 0.25,
  none: -0.5,
  uncertain: -1,
};

export type HistoryStake = NonNullable<
  ResortConditions["history"][number]["stake"]
>;
export type StakeEvidence = Camera | HistoryStake;

export function matchingSnowBand(camera?: Camera) {
  if (!camera) return null;
  const band = camera.snowBand;
  return band?.observationId === camera.observationId ? band : null;
}

function stakeVerdict(stake?: StakeEvidence) {
  if (!stake) return null;
  if ("details" in stake || (stake.snowBand && typeof stake.snowBand === "object")) {
    const camera = stake as Camera;
    return {
      band: normalizeSnowBand(matchingSnowBand(camera)?.band),
      cleared: camera.details?.clearing?.status === "observed",
    };
  }
  return {
    band: typeof stake.snowBand === "string" ? normalizeSnowBand(stake.snowBand) : null,
    cleared:
      stake.clearing !== null ||
      stake.clearingStatus === "observed",
  };
}

export function reportStake(
  resort: ResortConditions,
  morningCamera?: Camera,
): StakeEvidence | undefined {
  const reportedAt = resort.report.data?.reportedAt;
  const reportDate = reportedAt ? denverDateString(Date.parse(reportedAt)) : null;
  if (
    morningCamera &&
    (!reportDate || morningCamera.morning?.date === reportDate)
  ) {
    return morningCamera;
  }
  if (reportDate) {
    const saved = resort.history.find((day) => day.date === reportDate)?.stake;
    if (saved) return saved;
  }
  return morningCamera;
}

export function reportOf(resort: ResortConditions) {
  return resort.report.status === "current" ? resort.report.data : null;
}

export function freshSnowOf(resort: ResortConditions): Depth | null {
  const report = reportOf(resort);
  return report?.snow24 ?? report?.overnight ?? null;
}

export function freshLabelOf(resort: ResortConditions): string {
  const report = reportOf(resort);
  if (report?.snow24) return "24 hr";
  if (report?.overnight) return resort.overnightLabel;
  return "24 hr";
}

export function stakeContradictsReport(
  fresh: Depth | null,
  stake?: StakeEvidence,
  overnight?: Depth | null,
) {
  const stakeExpected = overnight ?? fresh;
  const verdict = stakeVerdict(stake);
  return (
    (stakeExpected?.max ?? 0) >= 2 &&
    verdict?.band === "none" &&
    !verdict.cleared
  );
}

export function stakeShowsUnreportedSnow(
  fresh: Depth | null,
  stake?: StakeEvidence,
) {
  const band = stakeVerdict(stake)?.band;
  return fresh !== null && fresh.max === 0 && hasStakeSnow(band);
}

export function freshSnowRank(
  fresh: Depth | null,
  stake?: StakeEvidence,
  overnight?: Depth | null,
) {
  if (stakeContradictsReport(fresh, stake, overnight)) return 0;
  if (fresh) return fresh.max > 0 ? 1 + fresh.max : 0;
  const band = stakeVerdict(stake)?.band;
  return band ? snowBandRanks[band] : -1;
}

export type ResortConditions = z.infer<typeof conditionsEntrySchema>;
export type HistoryDay = ResortConditions["history"][number];
export type ReportedSnowDay = {
  date: string;
  depth: Depth | null;
  overnight: Depth | null;
  stakeBare: boolean;
  trustedDepth: Depth | null;
};

export function reportedSnowForDay(
  resort: ResortConditions,
  day: HistoryDay,
  todayDate: string,
  morningCamera?: Camera,
): ReportedSnowDay {
  const report = reportOf(resort);
  const reportDate = report?.reportedAt
    ? denverDateString(Date.parse(report.reportedAt))
    : resort.skiDay.date;
  const isCurrentReportDay = report !== null && day.date === reportDate;
  const depth = isCurrentReportDay
    ? freshSnowOf(resort)
    : (day.snow24 ?? day.overnight ?? null);
  const overnight =
    (isCurrentReportDay
      ? (report.overnight ?? day.overnight)
      : day.overnight) ?? null;
  const stake = isCurrentReportDay
    ? reportStake(resort, morningCamera)
    : (day.stake ?? undefined);
  const stakeBare = stakeContradictsReport(depth, stake, overnight);
  return {
    date: day.date,
    depth,
    overnight,
    stakeBare,
    trustedDepth: stakeBare ? null : depth,
  };
}

export function reportedSnowByDate(
  resort: ResortConditions,
  todayDate: string,
  morningCamera?: Camera,
): Map<string, ReportedSnowDay> {
  const map = new Map<string, ReportedSnowDay>();
  for (const day of resort.history) {
    map.set(day.date, reportedSnowForDay(resort, day, todayDate, morningCamera));
  }
  const report = reportOf(resort);
  if (report) {
    const reportDate = report.reportedAt
      ? denverDateString(Date.parse(report.reportedAt))
      : resort.skiDay.date;
    if (reportDate === todayDate && !map.has(todayDate)) {
      const depth = freshSnowOf(resort);
      const stake = reportStake(resort, morningCamera);
      const stakeBare = stakeContradictsReport(depth, stake, report.overnight);
      map.set(todayDate, {
        date: todayDate,
        depth,
        overnight: report.overnight,
        stakeBare,
        trustedDepth: stakeBare ? null : depth,
      });
    }
  }
  return map;
}

export type Conditions = {
  date: string | null;
  builtAt: string | null;
  checkedAt: number;
  entries: ResortConditions[];
  issue: string | null;
};

const denverDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Denver",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function denverDateString(at: number) {
  return denverDate.format(at);
}

export function offsetDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export type ForecastDayLike = {
  date: string;
  night: number | null;
  day: number | null;
};

export type ForecastRunLike<D extends ForecastDayLike = ForecastDayLike> = {
  date: string;
  initializedAt: string;
  days: readonly D[];
};

export type ResortForecastLike<D extends ForecastDayLike = ForecastDayLike> = {
  runs: readonly ForecastRunLike<D>[];
};

export type UpcomingForecastWindow<D extends ForecastDayLike = ForecastDayLike> = {
  run: ForecastRunLike<D> | null;
  days: { date: string; entry: D | null }[];
  complete: boolean;
  total: number | null;
};

export function upcomingForecastWindow<D extends ForecastDayLike>(
  resortForecast: ResortForecastLike<D> | null | undefined,
  todayDate: string,
  dayCount = 7,
): UpcomingForecastWindow<D> {
  const run = resortForecast?.runs[0] ?? null;
  if (!run) {
    return { run: null, days: [], complete: false, total: null };
  }
  const byDate = new Map(run.days.map((day) => [day.date, day]));
  const days = Array.from({ length: dayCount }, (_, index) => {
    const date = offsetDate(todayDate, index + 1);
    return { date, entry: byDate.get(date) ?? null };
  });
  const complete = days.every(
    ({ entry }) => entry?.night != null && entry.day != null,
  );
  const total = complete
    ? days.reduce(
        (sum, { entry }) => sum + (entry!.night ?? 0) + (entry!.day ?? 0),
        0,
      )
    : null;
  return { run, days, complete, total };
}

export const CONDITIONS_DELAY_MS = 15 * 60_000;
export const CONDITIONS_STALE_MS = 60 * 60_000;
export const SNOW_REPORTS_OFFLINE = "Snow reports are temporarily offline.";

export function conditionsFreshness(conditions: Conditions, now: number) {
  const age = now - Date.parse(conditions.builtAt ?? "");
  if (!conditions.entries.length || !Number.isFinite(age) || age < -5 * 60_000) {
    return "unavailable";
  }
  if (conditions.date !== denverDateString(now) || age > CONDITIONS_STALE_MS) {
    return "stale";
  }
  if (age >= CONDITIONS_DELAY_MS) return "delayed";
  return "fresh";
}

export async function loadConditions(
  request: typeof fetch = fetch,
  now: () => number = Date.now,
  options?: FetchCacheOptions,
): Promise<Conditions> {
  const conditions: Conditions = {
    date: null,
    builtAt: null,
    checkedAt: now(),
    entries: [],
    issue: null,
  };
  try {
    const response = await request(`${CLOSED_SNOW_ORIGIN}/v1/conditions.json`, {
      ...cacheInit(options),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Conditions request failed");
    const feed = conditionsSchema.parse(await response.json());
    Object.assign(conditions, {
      date: feed.date,
      builtAt: feed.builtAt,
    });
    let skipped = 0;
    for (const entry of feed.entries) {
      const resort = conditionsEntrySchema.safeParse(entry);
      if (resort.success) conditions.entries.push(resort.data);
      else skipped++;
    }
    conditions.checkedAt = now();
    if (
      conditionsFreshness(conditions, conditions.checkedAt) === "unavailable"
    ) {
      conditions.entries = [];
      conditions.issue = SNOW_REPORTS_OFFLINE;
    } else if (skipped) {
      conditions.issue = "Some resort data could not be read.";
    }
  } catch {
    conditions.issue = SNOW_REPORTS_OFFLINE;
  }
  return conditions;
}
