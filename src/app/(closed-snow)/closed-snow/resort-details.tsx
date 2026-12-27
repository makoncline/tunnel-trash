"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Camera, ResortConditions } from "@/lib/closed-snow";
import {
  denverDateString,
  reportedSnowByDate,
  reportedSnowForDay,
  reportOf,
} from "@/lib/closed-snow-display";
import type { RecordAnalyticsAction } from "@/lib/closed-snow-analytics";
import type { ResortForecast } from "@/lib/closed-snow-forecast";
import {
  compassDirection,
  formatShortHour,
  skyLabel,
  type MorningWeatherResort,
} from "@/lib/closed-snow-morning-weather";
import recStyles from "./recs.module.css";
import type { DriveInfo, ResortRoadEntry } from "@/lib/closed-snow-roads";
import {
  cleanSurfaceCondition,
  driveTrendLabel,
  driveTrendLevel,
  formatDelayMinutes,
  formatDriveMinutes,
  shortAlertLocation,
  surfaceLabel,
} from "@/lib/closed-snow-road-display";
import {
  appleMapsUrl,
  basisNames,
  captionNames,
  clockTime,
  DriveTrendIcon,
  googleMapsUrl,
  inches,
  longDate,
  missingInches,
  shortStamp,
  stamp,
  statusPageUrl,
} from "./resort-format";
import { SnowDialog } from "./snow-dialog";
import { StakePhoto } from "./stake-photo";
import viewer from "./snow.module.css";
import styles from "./resort-cards.module.css";

const ForecastStagger = dynamic(
  () => import("./forecast-stagger").then((mod) => mod.ForecastStagger),
  { ssr: false },
);

type Day = ResortConditions["history"][number];

function Note({
  children,
  warning = false,
}: {
  children: ReactNode;
  warning?: boolean;
}) {
  return (
    <p className={`${styles.note}${warning ? ` ${styles.warning}` : ""}`}>
      {children}
    </p>
  );
}
function Source({ href, children, onClick }: {
  href: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <a href={href} onClick={onClick} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});
const dayName = (date: string) =>
  dayFormat.format(new Date(`${date}T12:00:00Z`));
const shortWindow = (label: string) => {
  const hours = /\((\d+) hr\)/.exec(label)?.[1];
  return hours ? `${hours}h` : "Overnight";
};

function statusLine(resort: ResortConditions, now: number) {
  const operating = resort.operatingStatus;
  if (operating.value === "unknown") return "Lift status unknown";
  return [
    operating.value === "open" ? "Open" : "Closed",
    operating.lifts && `${operating.lifts.open}/${operating.lifts.total} lifts`,
    operating.trails &&
      `${operating.trails.open}/${operating.trails.total} trails`,
    operating.reportedAt && shortStamp(operating.reportedAt, now),
  ]
    .filter(Boolean)
    .join(" · ");
}

function sparkCeilingMinutes(deltaMaxSeconds: number): number {
  const deltaMin = Math.max(0, Math.ceil(deltaMaxSeconds / 60));
  const step = [15, 30, 45, 60, 90, 120].find((candidate) => candidate >= deltaMin);
  return step ?? Math.ceil(deltaMin / 30) * 30;
}

function DriveSparkline({
  drive,
  originName,
}: {
  drive: DriveInfo;
  originName: string;
}) {
  const samples = drive.samples;
  if (samples.length < 2) return null;
  const width = 280;
  const height = 74;
  const padLeft = 36;
  const padRight = 6;
  const padTop = 9;
  const padBottom = 10;
  const baseline = drive.baselineSeconds;
  const sampleValues = samples.map((s) => s.travelSeconds);
  const maxSample = Math.max(...sampleValues);
  const minSample = Math.min(...sampleValues);
  const ceilMinutes = sparkCeilingMinutes(maxSample - baseline);
  const floorMinutes = minSample < baseline - 120 ? Math.ceil((baseline - minSample) / 300) * 5 : 2;
  const minVal = baseline - floorMinutes * 60;
  const maxVal = baseline + ceilMinutes * 60;
  const times = samples.map((s) => Date.parse(s.at));
  const minT = Math.min(...times);
  const maxT = Math.max(...times, minT + 60_000);
  const xOf = (t: number) =>
    padLeft + ((t - minT) / (maxT - minT)) * (width - padLeft - padRight);
  const yOf = (v: number) =>
    height - padBottom - ((v - minVal) / (maxVal - minVal)) * (height - padTop - padBottom);
  const coords = samples.map((sample) => ({
    x: xOf(Date.parse(sample.at)),
    y: yOf(sample.travelSeconds),
  }));
  const points = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const baselineY = yOf(baseline);
  const topY = yOf(maxVal);
  const areaPoints = [
    `${coords[0]!.x.toFixed(1)},${baselineY.toFixed(1)}`,
    ...coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
    `${coords.at(-1)!.x.toFixed(1)},${baselineY.toFixed(1)}`,
  ].join(" ");
  const last = samples.at(-1)!;
  const mid = samples.length >= 4 ? samples[Math.floor(samples.length / 2)] : null;
  const peakMinutes = Math.max(0, Math.round((maxSample - baseline) / 60));
  const ceilingLabel = ceilMinutes >= 60 && ceilMinutes % 60 === 0 ? `+${ceilMinutes / 60}h` : `+${ceilMinutes}m`;
  return (
    <div className={styles.sparkWrap}>
      <div className={styles.sparkHeader}>
        <span>Observed drive from {originName}</span>
        <span className={styles.sparkLegend}>
          <span className={styles.sparkSwatch} aria-hidden="true" />
          Normal {formatDriveMinutes(baseline)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={styles.sparkSvg}
        role="img"
        aria-label={`Observed drive time from ${originName} between ${clockTime(samples[0]!.at)} and ${clockTime(last.at)}, normal ${formatDriveMinutes(baseline)}, peak +${peakMinutes} minutes`}
      >
        <line
          x1={padLeft}
          x2={width - padRight}
          y1={topY}
          y2={topY}
          className={styles.sparkGrid}
        />
        <text x={padLeft - 6} y={topY + 3} textAnchor="end" className={styles.sparkAxis}>
          {ceilingLabel}
        </text>
        <line
          x1={padLeft}
          x2={width - padRight}
          y1={baselineY}
          y2={baselineY}
          className={styles.sparkBaseline}
        />
        <text x={padLeft - 6} y={baselineY + 3} textAnchor="end" className={styles.sparkAxis}>
          +0m
        </text>
        <polygon points={areaPoints} className={styles.sparkArea} />
        <polyline points={points} className={styles.sparkLine} />
        <circle
          cx={coords.at(-1)!.x}
          cy={coords.at(-1)!.y}
          r={3}
          className={styles.sparkDot}
        />
      </svg>
      <div className={styles.sparkLabels}>
        <span>{clockTime(samples[0]!.at)}</span>
        {mid && <span>{clockTime(mid.at)}</span>}
        <span>{clockTime(last.at)}</span>
      </div>
    </div>
  );
}

function MoreDetails({
  resort,
  mapsQuery,
  morningCamera,
  roadEntry,
  forecast,
  morningWeather,
  originName,
  now,
  openDay,
  recordAction,
}: {
  resort: ResortConditions;
  mapsQuery?: string;
  morningCamera?: Camera;
  roadEntry: ResortRoadEntry | null;
  forecast: ResortForecast | null;
  morningWeather?: MorningWeatherResort | null;
  originName: string;
  now: number;
  openDay: (day: Day) => void;
  recordAction: RecordAnalyticsAction;
}) {
  const todayDate = denverDateString(now);
  const reportedDays = reportedSnowByDate(resort, todayDate, morningCamera);
  const report = resort.report.data;
  const saved = reportOf(resort, todayDate) === null;
  const snowpack = resort.snowpack.data;
  const percent =
    resort.snowpack.freshness.normal === "current"
      ? snowpack.percentOfNormal
      : null;
  const measuredAt =
    snowpack.swe?.reportedAt ?? snowpack.stationDepth?.reportedAt ?? null;
  const statusUrl = statusPageUrl(resort);
  const drive = roadEntry?.drive ?? null;
  const road = roadEntry?.road ?? null;
  const delayText = drive ? formatDelayMinutes(drive.delaySeconds) : null;
  const surface = road ? surfaceLabel(road.surface) : null;
  const cleanedCondition = cleanSurfaceCondition(road?.worstCondition ?? null);
  const trendLevel = drive ? driveTrendLevel(drive.trend30mSeconds) : null;
  const trendMinutes =
    drive?.trend30mSeconds !== null && drive?.trend30mSeconds !== undefined
      ? Math.round(drive.trend30mSeconds / 60)
      : null;
  const detailAlerts = (() => {
    if (!road?.alerts.length) return [];
    const seen = new Set<string>();
    return road.alerts.flatMap((alert) => {
      const location = shortAlertLocation(alert.summary);
      const dedupeKey = `${alert.route}|${alert.title}|${location ?? ""}`;
      if (seen.has(dedupeKey)) return [];
      seen.add(dedupeKey);
      return [{ ...alert, location }];
    });
  })();
  return (
    <>
      <nav className={styles.actions} aria-label={`${resort.name} links`}>
        <a href={resort.reportUrl} onClick={() => recordAction("external_link_click", `${resort.resortId}:report`)} target="_blank" rel="noreferrer">
          Snow report ↗
        </a>
        {statusUrl !== resort.reportUrl && (
          <a href={statusUrl} onClick={() => recordAction("external_link_click", `${resort.resortId}:status`)} target="_blank" rel="noreferrer">
            Lifts & trails ↗
          </a>
        )}
        <a
          href={appleMapsUrl(resort.resortId, resort.name, mapsQuery)}
          target="_blank"
          rel="noreferrer"
          onClick={() =>
            recordAction("directions_click", `${resort.resortId}:apple`)
          }
        >
          Apple Maps ↗
        </a>
        <a
          href={googleMapsUrl(resort.resortId, resort.name, mapsQuery)}
          target="_blank"
          rel="noreferrer"
          onClick={() =>
            recordAction("directions_click", `${resort.resortId}:google`)
          }
        >
          Google Maps ↗
        </a>
      </nav>
      <section className={styles.section} aria-label="Resort report">
        {report ? (
          <>
            <dl className={styles.totals}>
              {(
                [
                  ["24h", "24 hours", report.snow24],
                  [
                    shortWindow(resort.overnightLabel),
                    resort.overnightLabel,
                    report.overnight,
                  ],
                  ["48h", "48 hours", report.snow48],
                  ["7d", "7 days", report.snow7],
                  ["Base", "Base depth", report.base],
                ] as const
              ).map(([label, full, value]) => (
                <div key={full}>
                  <dt title={full}>{label}</dt>
                  <dd>{inches(value)}</dd>
                </div>
              ))}
            </dl>
            <Note warning={saved}>
              {saved ? "Saved report · " : ""}
              {report.reportedAt
                ? `Reported ${shortStamp(report.reportedAt, now)}`
                : "Report time not supplied"}
            </Note>
          </>
        ) : (
          <Note warning>No resort report yet today.</Note>
        )}
        {resort.report.error && <Note warning>{resort.report.error}</Note>}
      </section>
      {morningWeather && (
        <section className={styles.section} aria-label="First-chair weather">
          <div className={styles.sectionHeading}>
            <h4>First-chair &amp; lift hours weather</h4>
            {morningWeather.gridUrl && (
              <a
                href={morningWeather.gridUrl}
                target="_blank"
                rel="noreferrer"
              >
                NWS grid ↗
              </a>
            )}
          </div>
          <dl className={recStyles.weatherGrid}>
            <div>
              <dt>Lift temps</dt>
              <dd>
                {morningWeather.tempLowF !== null && morningWeather.tempHighF !== null
                  ? `${morningWeather.tempLowF}–${morningWeather.tempHighF}°F`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Peak gust</dt>
              <dd
                className={
                  morningWeather.peakGustMph !== null && morningWeather.peakGustMph >= 35
                    ? recStyles.weatherGustWarn
                    : undefined
                }
              >
                {morningWeather.peakGustMph !== null
                  ? `${morningWeather.peakGustMph} mph${morningWeather.peakGustAt ? ` @ ${formatShortHour(morningWeather.peakGustAt)}` : ""}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Snow during lifts</dt>
              <dd
                className={
                  morningWeather.liftHoursSnowInches !== null &&
                  morningWeather.liftHoursSnowInches >= 0.4
                    ? recStyles.weatherSnowChip
                    : undefined
                }
              >
                {morningWeather.liftHoursSnowInches !== null
                  ? `${morningWeather.liftHoursSnowInches.toFixed(1)}″`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Surface temp</dt>
              <dd className={morningWeather.thawDuringLifts ? recStyles.weatherThawChip : undefined}>
                {morningWeather.thawDuringLifts
                  ? "Thaw >32°F"
                  : morningWeather.openTempF !== null
                    ? `${morningWeather.openTempF}°F at open`
                    : "Stays frozen"}
              </dd>
            </div>
          </dl>
          <Note>
            {[
              skyLabel(morningWeather.avgCloudPct),
              compassDirection(morningWeather.windDirectionDeg)
                ? `Peak gust from ${compassDirection(morningWeather.windDirectionDeg)}`
                : null,
              morningWeather.elevationFeet
                ? `NWS grid ${morningWeather.elevationFeet.toLocaleString()} ft`
                : null,
              `Updated ${shortStamp(morningWeather.updatedAt, now)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Note>
        </section>
      )}
      {forecast && forecast.runs.length > 0 && (
        <section className={styles.section} aria-label="Snow forecast">
          <ForecastStagger
            recordAction={recordAction}
            resort={resort}
            forecast={forecast}
            morningCamera={morningCamera}
            now={now}
          />
        </section>
      )}
      {(drive !== null ||
        (road !== null &&
          (road.surface !== "unknown" || road.alerts.length > 0))) && (
        <section
          className={styles.section}
          aria-label="Drive and road conditions"
        >
          <div className={styles.sectionHeading}>
            <h4>Drive & roads</h4>
            <a
              href="https://maps.cotrip.org/"
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                recordAction("directions_click", `${resort.resortId}:cotrip`)
              }
            >
              COtrip ↗
            </a>
          </div>
          {drive && (
            <div className={styles.driveHeadline}>
              <strong>{formatDriveMinutes(drive.travelSeconds)}</strong>
              <span className={styles.muted}>from {originName}</span>
              {delayText && (
                <span
                  className={
                    drive.delaySeconds >= 1800
                      ? styles.roadChipSevere
                      : styles.roadChipWarn
                  }
                >
                  {delayText} traffic
                </span>
              )}
              {trendLevel && (
                <span className={styles.roadChip}>
                  <DriveTrendIcon level={trendLevel} size={13} />
                  <span>
                    {driveTrendLabel(trendLevel)}
                    {trendMinutes !== null && trendMinutes !== 0
                      ? ` (${trendMinutes > 0 ? `+${trendMinutes}` : trendMinutes}m/30m)`
                      : ""}
                  </span>
                </span>
              )}
            </div>
          )}
          {drive && <DriveSparkline drive={drive} originName={originName} />}
          {drive && drive.samples.length < 2 && (
            <Note>
              Normal {formatDriveMinutes(drive.baselineSeconds)} · Updated{" "}
              {shortStamp(drive.capturedAt, now)}
            </Note>
          )}
          {road && (
            <div className={styles.roadBadges}>
              {road.closed && (
                <span className={styles.roadChipSevere}>Road closed</span>
              )}
              {road.chainLaw && (
                <span className={styles.roadChipWarn}>Chain law</span>
              )}
              {road.tractionLaw && (
                <span className={styles.roadChipWarn}>Traction law</span>
              )}
              {surface && !road.closed && (
                <span
                  className={
                    road.surface === "icy" || road.surface === "snow"
                      ? styles.roadChipWarn
                      : styles.roadChip
                  }
                >
                  {surface}
                </span>
              )}
            </div>
          )}
          {cleanedCondition && road?.worstSegment && (
            <Note>
              {road.worstSegment}: {cleanedCondition}
            </Note>
          )}
          {detailAlerts.length > 0 && (
            <ul className={styles.detailAlerts}>
              {detailAlerts.map((alert) => (
                <li key={alert.id}>
                  <strong>{alert.route}</strong> · {alert.title}
                  {alert.location && (
                    <span className={styles.detailAlertLoc}>
                      {" "}
                      — {alert.location}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section className={styles.section}>
        <h4>Daily 24h snow</h4>
        <ul className={styles.dayList}>
          {[...resort.history].reverse().map((day) => {
            const reported =
              reportedDays.get(day.date) ??
              reportedSnowForDay(resort, day, todayDate, morningCamera);
            const snow = reported.depth;
            const bare = reported.stakeBare;
            return (
              <li key={day.date}>
                <button
                  type="button"
                  className={styles.dayRow}
                  aria-label={`${longDate(day.date)}: ${missingInches(snow)} reported${bare ? " (stake looked bare)" : ""}. ${day.stake ? "Open saved stake image." : "No saved stake image."}`}
                  onClick={() => openDay(day)}
                >
                  <span>{dayName(day.date)}</span>
                  <strong
                    className={
                      bare
                        ? styles.contradicted
                        : snow
                          ? undefined
                          : styles.muted
                    }
                  >
                    {snow ? inches(snow) : "—"}
                  </strong>
                  <span className={styles.muted}>
                    {day.stake
                      ? `${captionNames[day.stake.basis] ?? "Stake"} ${clockTime(day.stake.capturedAt)}${bare ? " · Stake bare" : ""}`
                      : "No image"}
                  </span>
                  <ChevronRight aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <details className={styles.sources}>
        <summary>
          <ChevronRight aria-hidden="true" /> Snowpack & sources
        </summary>
        <Note>
          {snowpack.station.name} ·{" "}
          {snowpack.station.elevationFeet.toLocaleString("en-US")} ft · about{" "}
          {snowpack.context.distanceMiles} mi away
        </Note>
        <Note>
          Snow water {snowpack.swe ? `${snowpack.swe.value}″` : "—"}
          {percent !== null &&
            ` (${Math.round(percent)}% of the 1991–2020 median for this date)`}
          {" · "}Depth{" "}
          {snowpack.stationDepth ? `${snowpack.stationDepth.value}″` : "—"}
          {measuredAt && ` · ${shortStamp(measuredAt, now)}`}
        </Note>
        <Note>{snowpack.context.caveat}</Note>
        <Note>
          <Source href={snowpack.sourceUrl} onClick={() => recordAction("external_link_click", `${resort.resortId}:snotel`)}>NRCS station ↗</Source>
          {" · "}
          {{
            open: "Open for season",
            "not-yet-open": "Not open yet",
            closed: "Season closed",
          }[resort.season.status] ?? "Season status unknown"}
          {" · "}
          <Source href={resort.season.source} onClick={() => recordAction("external_link_click", `${resort.resortId}:season`)}>Season source ↗</Source>
        </Note>
      </details>
    </>
  );
}

function DayDetails({
  recordAction,
  resort,
  day,
  morningCamera,
  reference,
  now,
  onBack,
}: {
  recordAction: RecordAnalyticsAction;
  resort: ResortConditions;
  day: Day;
  morningCamera?: Camera;
  reference?: Camera["clearedReference"];
  now: number;
  onBack?: () => void;
}) {
  const stake = day.stake;
  const archive = day.snow24Source;
  const reportedAt = archive ? archive.reportedAt : day.reportedAt;
  const reported = reportedSnowForDay(
    resort,
    day,
    denverDateString(now),
    morningCamera,
  );
  return (
    <>
      {onBack && (
        <nav>
          <button type="button" className={styles.back} onClick={onBack}>
            <ChevronLeft aria-hidden="true" /> {resort.name}
          </button>
        </nav>
      )}
      <Note>
        {reported.depth
          ? `${inches(reported.depth)} reported in 24h`
          : "No 24h report"}
        {reportedAt && ` · ${shortStamp(reportedAt, now)}`}
        {archive && (
          <>
            {" "}
            · <Source href={archive.url} onClick={() => recordAction("external_link_click", `${resort.resortId}:archive`)}>{archive.name} ↗</Source>
          </>
        )}
      </Note>
      {stake ? (
        <>
          <Note>
            {basisNames[stake.basis]} ·{" "}
            {stake.timeBasis === "unknown" ? "Fetched " : ""}
            {clockTime(stake.capturedAt)}
            {stake.clearing &&
              ` · cleared ${clockTime(stake.clearing.from)}–${clockTime(stake.clearing.to)}`}
            {reference && " · hold the image for the clear stake"}
          </Note>
          <StakePhoto
            className={styles.original}
            frame={stake}
            reference={reference}
            label={`${resort.name} saved morning stake, ${stamp(stake.capturedAt)}`}
            unavailable="The saved image file is unavailable. This date has no replacement image."
          />
        </>
      ) : (
        <Note warning>No saved stake image for this date.</Note>
      )}
    </>
  );
}

export function ResortDetails({
  resort,
  mapsQuery,
  day,
  morningCamera,
  reference,
  roadEntry,
  forecast,
  morningWeather,
  originName,
  now,
  onBack,
  openDay,
  onClose,
  restoreFocus,
  recordAction,
}: {
  resort: ResortConditions;
  mapsQuery?: string;
  day?: Day;
  morningCamera?: Camera;
  reference?: Camera["clearedReference"];
  roadEntry: ResortRoadEntry | null;
  forecast: ResortForecast | null;
  morningWeather?: MorningWeatherResort | null;
  originName: string;
  now: number;
  onBack?: () => void;
  openDay: (day: Day) => void;
  onClose: () => void;
  restoreFocus: () => void;
  recordAction: RecordAnalyticsAction;
}) {
  return (
    <SnowDialog
      className={styles.dialog}
      onClose={onClose}
      restoreFocus={restoreFocus}
      title={day ? `${resort.name} · ${longDate(day.date)}` : resort.name}
      description={
        day ? "Daily report and saved stake image" : statusLine(resort, now)
      }
    >
      <div className={viewer.viewerBody}>
        {day ? (
          <DayDetails
            recordAction={recordAction}
            key={resort.resortId}
            resort={resort}
            day={day}
            morningCamera={morningCamera}
            reference={reference}
            now={now}
            onBack={onBack}
          />
        ) : (
          <MoreDetails
            resort={resort}
            mapsQuery={mapsQuery}
            morningCamera={morningCamera}
            roadEntry={roadEntry}
            forecast={forecast}
            morningWeather={morningWeather}
            originName={originName}
            now={now}
            openDay={openDay}
            recordAction={recordAction}
          />
        )}
      </div>
    </SnowDialog>
  );
}
