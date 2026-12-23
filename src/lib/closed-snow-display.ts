import type { Camera, Depth, ResortConditions } from "./closed-snow.ts";

export const CLOSED_SNOW_ORIGIN =
  process.env.NEXT_PUBLIC_CLOSED_SNOW_ORIGIN ?? "https://closed-snow.makon.dev";

export const snowBandValues = [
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

export function reportOf(resort: ResortConditions, todayDate?: string) {
  if (resort.report.status !== "current" || !resort.report.data) return null;
  if (todayDate) {
    const reportDate = resort.report.data.reportedAt
      ? denverDateString(Date.parse(resort.report.data.reportedAt))
      : resort.skiDay.date;
    if (reportDate < todayDate) return null;
  }
  return resort.report.data;
}

export function freshSnowOf(
  resort: ResortConditions,
  todayDate?: string,
): Depth | null {
  const report = reportOf(resort, todayDate);
  return report?.snow24 ?? report?.overnight ?? null;
}

export function freshLabelOf(
  resort: ResortConditions,
  todayDate?: string,
): string {
  const report = reportOf(resort, todayDate);
  if (report?.snow24) return "24 hr";
  if (report?.overnight) return resort.overnightLabel;
  return "24 hr";
}

export type MorningHeroSnow = {
  depth: Depth | null;
  windowLabel: string;
  kind: "overnight" | "24h-only" | "missing";
};

export function morningHeroSnowOf(
  resort: ResortConditions,
  todayDate?: string,
): MorningHeroSnow {
  const report = reportOf(resort, todayDate);
  if (!report) {
    return {
      depth: null,
      windowLabel: "Overnight",
      kind: "missing",
    };
  }
  if (report.overnight) {
    return {
      depth: report.overnight,
      windowLabel: resort.overnightLabel,
      kind: "overnight",
    };
  }
  if (report.snow24) {
    return {
      depth: report.snow24,
      windowLabel: "24 hr",
      kind: "24h-only",
    };
  }
  return {
    depth: null,
    windowLabel: "Overnight",
    kind: "missing",
  };
}

function cleanSum(value: number): number {
  return Number(value.toFixed(6));
}

export function sumReportedSnow(days: readonly ReportedSnowDay[]): Depth | null {
  let min = 0;
  let max = 0;
  let count = 0;
  for (const day of days) {
    if (!day.depth) continue;
    min += day.depth.min;
    max += day.depth.max;
    count += 1;
  }
  return count > 0 ? { min: cleanSum(min), max: cleanSum(max) } : null;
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
  const report = reportOf(resort, todayDate);
  const reportDate = report?.reportedAt
    ? denverDateString(Date.parse(report.reportedAt))
    : resort.skiDay.date;
  const isCurrentReportDay = report !== null && day.date === reportDate;
  const depth = isCurrentReportDay ? (report.snow24 ?? null) : (day.snow24 ?? null);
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
  const report = reportOf(resort, todayDate);
  if (report) {
    const reportDate = report.reportedAt
      ? denverDateString(Date.parse(report.reportedAt))
      : resort.skiDay.date;
    if (reportDate === todayDate && !map.has(todayDate)) {
      const depth = report.snow24 ?? null;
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

export type Last5DayEntry = {
  day: HistoryDay;
  reported: ReportedSnowDay;
  isToday: boolean;
  inHistory: boolean;
};

export function last5DaysOf(
  resort: ResortConditions,
  todayDate: string,
  morningCamera?: Camera,
): Last5DayEntry[] {
  const byDate = new Map(resort.history.map((day) => [day.date, day]));
  const latestHistoryDate = resort.history.at(-1)?.date ?? todayDate;
  const endDate = latestHistoryDate >= todayDate ? latestHistoryDate : todayDate;
  const count = Math.min(5, Math.max(resort.history.length, 5));
  const dates = Array.from({ length: count }, (_, index) =>
    offsetDate(endDate, index - (count - 1)),
  );
  return dates.map((date) => {
    const existing = byDate.get(date);
    const day: HistoryDay = existing ?? {
      date,
      snow24: null,
      overnight: null,
      reportedAt: null,
      stake: null,
    };
    return {
      day,
      reported: reportedSnowForDay(resort, day, todayDate, morningCamera),
      isToday: date === todayDate,
      inHistory: Boolean(existing),
    };
  });
}

export function last5TotalOf(
  resort: ResortConditions,
  todayDate: string,
  morningCamera?: Camera,
): Depth | null {
  return sumReportedSnow(
    last5DaysOf(resort, todayDate, morningCamera).map((entry) => entry.reported),
  );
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

const skiDayHeadingFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});

export function skiDayHeading(date: string | null, now: number) {
  if (!date) return null;
  const formatted = skiDayHeadingFormat.format(new Date(`${date}T12:00:00Z`));
  const today = denverDateString(now);
  if (date > today) return `For ${formatted}`;
  return formatted;
}

export function openTrailPercent(
  trails: { open: number; total: number } | null | undefined,
): number | null {
  if (!trails || trails.total <= 0 || trails.open <= 0) return null;
  return Math.max(1, Math.min(100, Math.round((trails.open / trails.total) * 100)));
}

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
