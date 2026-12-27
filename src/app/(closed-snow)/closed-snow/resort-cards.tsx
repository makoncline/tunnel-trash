"use client";

import dynamic from "next/dynamic";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type UIEvent } from "react";
import {
  AlertTriangle,
  Car,
  Check,
  Maximize2,
  Moon,
  Pin,
  Play,
  Share,
  Square,
} from "lucide-react";
import {
  assetUrl,
  denverDateString,
  freshSnowOf,
  freshSnowRank,
  hasStakeSnow,
  isSameCapture,
  last5DaysOf,
  last5TotalOf,
  matchingSnowBand,
  morningHeroSnowOf,
  openTrailPercent,
  reportedSnowByDate,
  reportOf,
  reportStake,
  stakeContradictsReport,
  stakeShowsUnreportedSnow,
  sumReportedSnow,
  upcomingForecastWindow,
  type Conditions,
  type Feed,
  type ReportedSnowDay,
} from "@/lib/closed-snow-display";
import {
  loadTimeline,
  preloadClip,
  type Camera,
  type Clip,
  type ClipTimeline,
  type ResortConditions,
} from "@/lib/closed-snow";
import type { RecordAnalyticsAction } from "@/lib/closed-snow-analytics";
import { filterResorts } from "@/lib/closed-snow-filters";
import type { ResortMetaMap } from "@/lib/closed-snow-resorts";
import { findSeoResort } from "@/lib/closed-snow-seo";
import {
  driveSeverity,
  driveTrendLabel,
  driveTrendLevel,
  formatDelayMinutes,
  formatDriveMinutes,
  isMajorRoadAlert,
  surfaceLabel,
} from "@/lib/closed-snow-road-display";
import type { ResortRoadEntry, RoadsFeed } from "@/lib/closed-snow-roads";
import type { SkiDay } from "@/lib/closed-snow-weather";
import {
  formatShortHour,
  skyLabel,
  type MorningWeatherFeed,
  type MorningWeatherResort,
} from "@/lib/closed-snow-morning-weather";
import type { ForecastDay, ForecastFeed, ResortForecast } from "@/lib/closed-snow-forecast";
import recStyles from "./recs.module.css";
import { comparePinnedFirst } from "@/lib/closed-snow-pins";
import { listCameraClips, pickDefaultClip } from "@/lib/closed-snow-cameras";
import { buildResortShareData, triggerShare } from "@/lib/closed-snow-share";
import type { CameraMode, ResortFilters } from "@/lib/closed-snow-preferences";
import viewer from "./snow.module.css";
import styles from "./resort-cards.module.css";
import { StakePhoto } from "./stake-photo";
import {
  basisNames, captionNames, clockTime, DriveTrendIcon, inches, longDate, missingInches, shortStamp,
  stamp, statusPageUrl, zone,
} from "./resort-format";

const ResortDetails = dynamic(
  () => import("./resort-details").then((mod) => mod.ResortDetails),
  { ssr: false },
);
const DriveMenu = lazy(() => import("./drive-menu").then(({ DriveMenu }) => ({ default: DriveMenu })));

export type OpenCameraTarget = {
  resortId: string;
  name: string;
  initialMedia: string;
};
type InlinePlayback = { resortId: string; kind: Clip["kind"] };

type Day = ResortConditions["history"][number];
type View = { camera: Camera; basis: string; title: string };

function isStale(camera: Camera, now: number) {
  return (
    camera.stale ||
    (camera.morning
      ? camera.morning.basis === "unavailable"
      : now - Date.parse(camera.capturedAt) > 30 * 60_000)
  );
}
function resortCamera(resortId: string, feed: Feed) {
  return feed.entries.find(
    (entry) => entry.cameraId === resortId || entry.stakeId === resortId,
  );
}
function leadView(resort: ResortConditions, morning: Feed): View | null {
  const camera = resortCamera(resort.resortId, morning);
  const pick = camera?.morning;
  if (
    !camera ||
    pick?.date !== resort.skiDay.date ||
    pick.basis === "unavailable"
  )
    return null;
  return { camera, basis: pick.basis, title: basisNames[pick.basis] };
}
function currentView(resortId: string, current: Feed): View | null {
  const camera = resortCamera(resortId, current);
  if (!camera) return null;
  return { camera, basis: "now", title: "Now" };
}
function cameraStamp(camera: Camera) {
  return `${camera.timeBasis === "unknown" ? "Fetched " : ""}${stamp(camera.capturedAt)}`;
}
function hasNewSnow(
  resort: ResortConditions,
  morningView: View | null,
  todayDate: string,
): boolean {
  const hero = morningHeroSnowOf(resort, todayDate);
  const verdictStake = reportStake(resort, morningView?.camera);
  if (
    stakeContradictsReport(
      hero.depth,
      verdictStake,
      reportOf(resort, todayDate)?.overnight,
    )
  )
    return false;
  if (hero.depth) return hero.depth.max > 0;
  const band = matchingSnowBand(morningView?.camera)?.band;
  return hasStakeSnow(band);
}

function InlineCardClip({
  name,
  camera,
  posterCamera,
  clip,
  onStop,
  onExpand,
}: {
  name: string;
  camera: Camera;
  posterCamera: Camera;
  clip: Clip;
  onStop: () => void;
  onExpand: (button: HTMLButtonElement) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [timeline, setTimeline] = useState<ClipTimeline | null>(null);
  const timelineRef = useRef<ClipTimeline | null>(null);
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const [framePainted, setFramePainted] = useState(false);
  const [failed, setFailed] = useState(false);
  const posterFile = posterCamera.thumbnail?.file ?? posterCamera.image.file;

  useEffect(() => {
    let cancelled = false;
    timelineRef.current = null;
    loadTimeline(clip.timeline.file)
      .then((data) => {
        if (!cancelled) {
          timelineRef.current = data;
          setTimeline(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          timelineRef.current = null;
          setTimeline(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [clip.timeline.file]);

  useEffect(() => {
    const player = video.current;
    if (!player || failed) return;
    if (player.readyState >= 2) {
      setReady(true);
    }
    let callback = 0;
    const hasRvfc = typeof player.requestVideoFrameCallback === "function";
    if (hasRvfc) {
      const update = (_now: number, metadata: VideoFrameCallbackMetadata) => {
        setFramePainted(true);
        const activeTimeline = timelineRef.current;
        if (activeTimeline) {
          setIndex(
            Math.min(
              activeTimeline.frames.length - 1,
              Math.floor(metadata.mediaTime * activeTimeline.fps + 0.0001),
            ),
          );
        }
        callback = player.requestVideoFrameCallback(update);
      };
      callback = player.requestVideoFrameCallback(update);
    }
    if (ready || player.readyState >= 2) {
      void player.play().catch(() => undefined);
    }
    return () => {
      if (callback && hasRvfc) player.cancelVideoFrameCallback(callback);
      player.pause();
    };
  }, [ready, failed]);

  const frame = timeline?.frames[index];
  const frameTime = !framePainted
    ? "Loading…"
    : frame
      ? clockTime(frame.capturedAt)
      : "Playing…";

  return (
    <div className={styles.media}>
      <div className={styles.inlineClipStage}>
        {failed ? (
          <p className={styles.inlineClipError} role="status">
            Timelapse unavailable
          </p>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className={styles.inlinePoster}
              crossOrigin="anonymous"
              src={assetUrl(posterFile)}
              alt=""
              aria-hidden="true"
            />
            <video
              ref={video}
              className={styles.inlineVideo}
              data-ready={framePainted ? "true" : undefined}
              src={assetUrl(clip.asset.file)}
              preload="auto"
              muted
              loop
              playsInline
              autoPlay
              aria-label={`${name} timelapse`}
              onLoadedData={() => {
                setReady(true);
                if (typeof video.current?.requestVideoFrameCallback !== "function") {
                  setFramePainted(true);
                }
              }}
              onPlaying={() => {
                setReady(true);
                if (typeof video.current?.requestVideoFrameCallback !== "function") {
                  setFramePainted(true);
                }
              }}
              onError={() => setFailed(true)}
              onClick={() => onStop()}
            />
            {camera.overlay && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className={styles.inlineGuide}
                crossOrigin="anonymous"
                src={assetUrl(camera.overlay.file)}
                alt=""
                aria-hidden="true"
              />
            )}
          </>
        )}
      </div>
      <div className={styles.overlayControls}>
        <span className={styles.caption}>Timelapse · {frameTime}</span>
        <div className={styles.clipActions}>
          <button
            type="button"
            className={styles.clipPill}
            aria-label={`Stop ${name} timelapse`}
            onClick={() => onStop()}
          >
            <Square size={10} fill="currentColor" aria-hidden="true" />
            <span>Stop</span>
          </button>
          <button
            type="button"
            className={styles.clipIconPill}
            aria-label={`Expand ${name} timelapse controls`}
            title="Expand frame controls"
            onClick={(event) => onExpand(event.currentTarget)}
          >
            <Maximize2 size={12} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function StakeMedia({
  resortId,
  name,
  morningView,
  nowView,
  activeMode,
  playingClip,
  priority = false,
  eagerLoad = false,
  showHoldHint = false,
  onSelectMode,
  onPlayClip,
  onStopClip,
  open,
  now,
  recordAction,
}: {
  resortId: string;
  name: string;
  morningView: View | null;
  nowView: View | null;
  activeMode: CameraMode;
  playingClip: Clip["kind"] | undefined;
  priority?: boolean;
  eagerLoad?: boolean;
  showHoldHint?: boolean;
  onSelectMode: (next: CameraMode) => void;
  onPlayClip: (kind: Clip["kind"]) => void;
  onStopClip: () => void;
  open: (target: OpenCameraTarget, button: HTMLButtonElement) => void;
  now: number;
  recordAction: RecordAnalyticsAction;
}) {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
  }, []);

  async function handleShare(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    const outcome = await triggerShare(buildResortShareData({ resortId, name }));
    if (outcome === "shared" || outcome === "copied") {
      recordAction("share_click", `${resortId}:card`);
    }
    if (outcome === "copied") {
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
    }
  }
  const distinctNow =
    !!nowView && (!morningView || !isSameCapture(morningView.camera, nowView.camera));
  const activeView = activeMode === "now" ? nowView : morningView;
  const clips = listCameraClips(
    morningView?.camera ?? null,
    nowView?.camera ?? null,
  );
  const playing = clips.find(({ clip }) => clip.kind === playingClip);
  const primaryClip = pickDefaultClip(clips, activeMode)?.clip;

  if (playing) {
    return (
      <InlineCardClip
        name={name}
        camera={playing.source}
        posterCamera={activeView?.camera ?? playing.source}
        clip={playing.clip}
        onStop={onStopClip}
        onExpand={(button) =>
          open({ resortId, name, initialMedia: playing.clip.kind }, button)
        }
      />
    );
  }

  if (!activeView) {
    return (
      <div className={styles.noImageBox}>
        <p className={styles.noImage}>Pre-open image unavailable</p>
        {nowView && (
          <button
            type="button"
            className={styles.inlineSwitch}
            onClick={() => onSelectMode("now")}
          >
            Show Now · {clockTime(nowView.camera.capturedAt)}
          </button>
        )}
      </div>
    );
  }

  const stale = isStale(activeView.camera, now);
  const morningStale = morningView ? isStale(morningView.camera, now) : false;
  const nowStale = nowView ? isStale(nowView.camera, now) : false;

  return (
    <div className={styles.media}>
      <StakePhoto
        frame={activeView.camera}
        loading={priority || eagerLoad ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "low"}
        preferThumbnail
        reference={activeView.camera.clearedReference}
        className={styles.stake}
        onOpen={(button) =>
          open(
            {
              resortId,
              name,
              initialMedia: activeMode === "now" && distinctNow ? "now" : "morning",
            },
            button,
          )
        }
        label={`Enlarge ${name} stake, ${activeView.title}. ${cameraStamp(activeView.camera)}.`}
      />
      <div className={styles.overlayControls}>
        {morningView && nowView && distinctNow ? (
          <div
            className={styles.stateSwitch}
            role="group"
            aria-label={`${name} camera time`}
          >
            <button
              type="button"
              className={`${styles.stateOption}${morningStale ? ` ${styles.warning}` : ""}`}
              aria-pressed={activeMode === "morning"}
              title={`${morningView.title} · ${cameraStamp(morningView.camera)}${morningStale ? " · Stale" : ""}`}
              onClick={() => onSelectMode("morning")}
            >
              <span>{captionNames[morningView.basis] ?? "Morning"}</span>
              <span className={styles.pillTime}>
                {clockTime(morningView.camera.capturedAt)}
              </span>
            </button>
            <button
              type="button"
              className={`${styles.stateOption}${nowStale ? ` ${styles.warning}` : ""}`}
              aria-pressed={activeMode === "now"}
              title={`Now · ${cameraStamp(nowView.camera)}${nowStale ? " · Stale" : ""}`}
              onClick={() => onSelectMode("now")}
            >
              <span>Now</span>
              <span className={styles.pillTime}>
                {clockTime(nowView.camera.capturedAt)}
              </span>
            </button>
          </div>
        ) : (
          <span
            className={`${styles.caption}${stale ? ` ${styles.warning}` : ""}`}
            title={`${activeView.camera.timeBasis === "unknown" ? "Fetched" : "Captured"} ${stamp(activeView.camera.capturedAt)}`}
          >
            {captionNames[activeView.basis] ?? "Now"} ·{" "}
            {activeView.camera.timeBasis === "unknown" && "Fetched "}
            {clockTime(activeView.camera.capturedAt)}
            {stale ? " · Stale" : ""}
          </span>
        )}
        {primaryClip && (
          <button
            type="button"
            className={`${styles.clipPill} ${styles.clipTopRight}`}
            aria-label={`Play ${name} timelapse`}
            onPointerEnter={() => preloadClip(primaryClip)}
            onTouchStart={() => preloadClip(primaryClip)}
            onFocus={() => preloadClip(primaryClip)}
            onClick={() => {
              recordAction("clip_play", `${resortId}:${primaryClip.kind}`);
              onPlayClip(primaryClip.kind);
            }}
          >
            <Play size={11} aria-hidden="true" />
            <span>Timelapse</span>
          </button>
        )}
        {showHoldHint && activeView.camera.clearedReference && (
          <span className={styles.holdHint} aria-hidden="true">
            Hold for clear
          </span>
        )}
        <button
          type="button"
          className={styles.shareButton}
          data-copied={copied ? "true" : undefined}
          aria-label={copied ? `${name} link copied` : `Share ${name} snow stake`}
          title={copied ? "Link copied" : `Share ${name} snow stake`}
          onClick={handleShare}
        >
          {copied ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Share size={14} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}

const weatherDay = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short" });
const range = (low: number, high: number) => (low === high ? `${low}` : `${low}–${high}`);

function StakeWeather({
  resortId,
  name,
  mapsQuery,
  forecast,
  morningWeather,
  roadEntry,
  originName,
  now,
  onOpenDetails,
  recordAction,
}: {
  resortId: string;
  name: string;
  mapsQuery?: string;
  forecast: SkiDay | null;
  morningWeather?: MorningWeatherResort | null;
  roadEntry: ResortRoadEntry | null;
  originName: string;
  now: number;
  onOpenDetails?: (button: HTMLButtonElement) => void;
  recordAction: RecordAnalyticsAction;
}) {
  const [menuActivation, setMenuActivation] = useState<"keyboard" | "pointer" | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const day = forecast?.resorts.find((entry) => entry.resortId === resortId);
  const weekday = forecast ? weatherDay.format(new Date(forecast.startsAt)) : null;
  const drive = roadEntry?.drive ?? null;
  const road = roadEntry?.road ?? null;
  const hasDriveDetails =
    drive !== null ||
    (road !== null && (road.surface !== "unknown" || road.alerts.length > 0));
  const severity = driveSeverity(roadEntry);
  const hasMajorAlert = road?.alerts.some(isMajorRoadAlert) ?? false;
  const delayText = drive ? formatDelayMinutes(drive.delaySeconds) : null;
  const trendLevel = drive ? driveTrendLevel(drive.trend30mSeconds) : null;
  const surface = road ? surfaceLabel(road.surface) : null;
  const roadTags = [
    road?.closed ? "Road closed" : null,
    road?.chainLaw ? "Chain law" : null,
    road?.tractionLaw ? "Traction law" : null,
    !road?.closed && surface && surface !== "Dry" ? surface : null,
  ].filter((tag): tag is string => Boolean(tag));
  const pillClass = [
    styles.driveLink,
    drive || road?.closed ? styles.drivePill : "",
    severity === "warn" ? styles.driveWarn : "",
    severity === "severe" ? styles.driveSevere : "",
  ]
    .filter(Boolean)
    .join(" ");
  const driveSummary = [
    drive ? `${formatDriveMinutes(drive.travelSeconds)} from ${originName}` : null,
    delayText ? `${delayText} delay` : null,
    trendLevel ? driveTrendLabel(trendLevel) : null,
    ...roadTags,
  ]
    .filter(Boolean)
    .join(" · ");

  function openDriveMenu(activation: "keyboard" | "pointer") {
    recordAction("drive_menu_open", resortId);
    setMenuActivation(activation);
  }

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      className={pillClass}
      aria-haspopup="menu"
      onClick={menuActivation ? undefined : (event) => openDriveMenu(event.detail ? "pointer" : "keyboard")}
      onKeyDown={menuActivation ? undefined : (event) => {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          openDriveMenu("keyboard");
        }
      }}
      aria-label={
        driveSummary
          ? `Driving directions to ${name} (${driveSummary})`
          : `Driving directions to ${name}`
      }
      title={driveSummary ? `${driveSummary} · Open directions` : `Directions to ${name}`}
    >
      <Car size={13} aria-hidden="true" />
      {road?.closed ? (
        <span className={styles.driveTime}>Closed</span>
      ) : (
        drive && (
          <>
            <span className={styles.driveTime}>
              {formatDriveMinutes(drive.travelSeconds)}
            </span>
            {delayText && <span className={styles.driveDelay}>{delayText}</span>}
            {trendLevel && <DriveTrendIcon level={trendLevel} />}
          </>
        )
      )}
      {road && !road.closed && hasMajorAlert && (
        <AlertTriangle size={11} className={styles.driveAlertIcon} aria-hidden="true" />
      )}
    </button>
  );

  return (
    <div className={styles.weatherRow}>
      {morningWeather ? (() => {
        const snowing =
          morningWeather.liftHoursSnowInches !== null &&
          morningWeather.liftHoursSnowInches >= 0.4;
        const windy =
          morningWeather.peakGustMph !== null && morningWeather.peakGustMph >= 35;
        const sky = !snowing && !windy ? skyLabel(morningWeather.avgCloudPct) : null;
        const gustClock = formatShortHour(morningWeather.peakGustAt);
        return (
          <p className={styles.weather}>
            <time
              dateTime={morningWeather.opensAt}
              title={`Lift hours (${morningWeather.date}) · NWS grid`}
            >
              {weatherDay.format(new Date(morningWeather.opensAt))}
            </time>
            {morningWeather.tempLowF !== null && morningWeather.tempHighF !== null && (
              <span>{range(morningWeather.tempLowF, morningWeather.tempHighF)}°F</span>
            )}
            {sky && <span>{sky}</span>}
            {morningWeather.peakGustMph !== null && (
              <span
                className={windy ? recStyles.weatherGustWarn : undefined}
                title={
                  gustClock
                    ? `Peak gust ${morningWeather.peakGustMph} mph around ${gustClock}`
                    : `Peak gust ${morningWeather.peakGustMph} mph`
                }
              >
                Gust {morningWeather.peakGustMph} mph
                {windy && gustClock ? ` @ ${gustClock}` : ""}
              </span>
            )}
            {snowing && morningWeather.liftHoursSnowInches !== null && (
              <span className={recStyles.weatherSnowChip}>
                +{morningWeather.liftHoursSnowInches.toFixed(1)}″ lifts
              </span>
            )}
            {morningWeather.thawDuringLifts && !snowing && (
              <span className={recStyles.weatherThawChip}>Thaw &gt;32°</span>
            )}
          </p>
        );
      })() : forecast && day && weekday ? (
        <p className={styles.weather}>
          <time dateTime={forecast.startsAt} title={`${weekday} ski hours (9 AM–4 PM MT)`}>
            {weekday}
          </time>
          <span>{range(day.lowF, day.highF)}°F</span>
          <span>{day.weather}</span>
          {day.windMph && <span>Wind {range(day.windMph.low, day.windMph.high)} mph</span>}
        </p>
      ) : (
        <span />
      )}
      {menuActivation ? (
        <Suspense fallback={trigger}>
          <DriveMenu
            trigger={trigger}
            focusFirstItem={menuActivation === "keyboard"}
            resortId={resortId}
            name={name}
            mapsQuery={mapsQuery}
            originName={originName}
            now={now}
            road={road}
            drive={drive}
            roadTags={roadTags}
            delayText={delayText}
            trendLevel={trendLevel}
            onOpenDetails={onOpenDetails && hasDriveDetails ? () => {
              if (triggerRef.current) onOpenDetails(triggerRef.current);
            } : undefined}
            recordAction={recordAction}
          />
        </Suspense>
      ) : trigger}
    </div>
  );
}

export function AvailableStakes({
  morning,
  current,
  now,
  weather,
  roads,
  resortsMeta,
  mode,
  overrides,
  onCardMode,
  pinnedResorts = [],
  onTogglePin,
  open,
  recordAction,
}: {
  morning: Feed;
  current: Feed;
  now: number;
  weather: SkiDay | null;
  roads: RoadsFeed | null;
  resortsMeta?: ResortMetaMap;
  mode: CameraMode;
  overrides: Record<string, CameraMode>;
  onCardMode: (resortId: string, next: CameraMode) => void;
  pinnedResorts?: readonly string[];
  onTogglePin?: (resortId: string) => void;
  open: (target: OpenCameraTarget, button: HTMLButtonElement) => void;
  recordAction: RecordAnalyticsAction;
}) {
  const [playback, setPlayback] = useState<InlinePlayback | null>(null);
  const ids = new Map<string, { name: string; morning: View | null; now: View | null }>();
  for (const camera of morning.entries) {
    const basis = camera.morning?.basis;
    if (basis && basis !== "unavailable" && !ids.has(camera.stakeId)) {
      ids.set(camera.stakeId, {
        name: camera.name,
        morning: { camera, basis, title: basisNames[basis] },
        now: null,
      });
    }
  }
  for (const camera of current.entries) {
    const existing = ids.get(camera.stakeId);
    const nowView: View = { camera, basis: "now", title: "Now" };
    if (existing) existing.now = nowView;
    else ids.set(camera.stakeId, { name: camera.name, morning: null, now: nowView });
  }
  if (!ids.size) return <p className={viewer.notice}>No camera images available.</p>;
  const orderedIds = [...ids].sort(([aId], [bId]) =>
    comparePinnedFirst(aId, bId, pinnedResorts),
  );
  return (
    <section className={styles.cards} aria-label="Available stake images">
      {orderedIds.map(([id, entry], index) => {
        const isPinned = pinnedResorts.includes(id);
        const chosen = overrides[id] ?? mode;
        const activeMode: CameraMode =
          chosen === "now" && entry.now
            ? "now"
            : entry.morning
              ? "morning"
              : "now";
        return (
          <article
            key={id}
            className={`${styles.card} ${styles.cameraOnly}${isPinned ? ` ${styles.cardPinned}` : ""}`}
            data-resort-id={id}
            data-pinned={isPinned ? "true" : undefined}
          >
            <StakeMedia
              resortId={id}
              priority={index === 0}
              name={entry.name}
              morningView={entry.morning}
              nowView={entry.now}
              activeMode={activeMode}
              playingClip={playback?.resortId === id ? playback.kind : undefined}
              onSelectMode={(next) => {
                setPlayback((prev) => (prev?.resortId === id ? null : prev));
                onCardMode(id, next);
              }}
              onPlayClip={(kind) => setPlayback({ resortId: id, kind })}
              onStopClip={() => setPlayback(null)}
              open={open}
              now={now}
              recordAction={recordAction}
            />
            <header className={styles.header}>
              <h2>{entry.name}</h2>
              {onTogglePin && (
                <div className={styles.headerRight}>
                  <button
                    type="button"
                    className={styles.pinButton}
                    aria-pressed={isPinned}
                    aria-label={isPinned ? `Unpin ${entry.name}` : `Pin ${entry.name} to top`}
                    title={isPinned ? "Unpin resort" : "Pin to top"}
                    onClick={() => onTogglePin(id)}
                  >
                    <Pin
                      size={13}
                      fill={isPinned ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              )}
            </header>
            <StakeWeather
              resortId={id}
              name={entry.name}
              mapsQuery={resortsMeta?.[id]?.mapsQuery}
              forecast={weather}
              roadEntry={roads?.resorts.find((r) => r.resortId === id) ?? null}
              originName={roads?.origin.name ?? "Denver"}
              now={now}
              recordAction={recordAction}
            />
          </article>
        );
      })}
    </section>
  );
}

const valueFitsInBar = 0.55;

function DayButton({
  day,
  reported,
  scale,
  isToday = false,
  onOpen,
}: {
  day: Day;
  reported: ReportedSnowDay;
  scale: number;
  isToday?: boolean;
  onOpen: (button: HTMLButtonElement) => void;
}) {
  const weekday = new Date(`${day.date}T12:00:00Z`).getUTCDay();
  const snow = reported.depth;
  const bare = reported.stakeBare;
  const inside = !bare && snow !== null && snow.min / scale >= valueFitsInBar;
  return (
    <button
      type="button"
      className={`${styles.day}${weekday === 0 || weekday === 6 ? ` ${styles.weekend}` : ""}${isToday ? ` ${styles.today}` : ""}`}
      data-day={day.date}
      data-today={isToday ? "true" : undefined}
      title={`${missingInches(snow)} · ${longDate(day.date)}${isToday ? " (today)" : ""} · reported 24h${bare ? " · stake looked bare" : ""}`}
      aria-label={`${longDate(day.date)}${isToday ? " (today)" : ""} · ${missingInches(snow)} reported in 24 hours${bare ? " (stake looked bare)" : ""}. ${day.stake ? "Open saved morning image." : "No saved morning image."}`}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className={styles.track} aria-hidden="true">
        {snow ? (
          <span
            className={`${styles.mark}${snow.max === 0 ? ` ${styles.zero}` : ""}${bare ? ` ${styles.contradictedBar}` : ""}${inside ? ` ${styles.inside}` : ""}`}
            style={{ height: `${(snow.max / scale) * 100}%` }}
          >
            <span
              className={styles.fill}
              style={{
                height: `${snow.max ? (snow.min / snow.max) * 100 : 0}%`,
              }}
            />
            {snow.min !== snow.max && <span className={styles.range} />}
            <span
              className={styles.value}
              style={
                inside
                  ? { top: `calc(${(1 - snow.min / snow.max) * 100}% + 1px)` }
                  : undefined
              }
            >
              {inches(snow)}
            </span>
          </span>
        ) : (
          <span className={styles.missing}>—</span>
        )}
      </span>
      <span className={styles.label}>
        {"SMTWTFS"[weekday]} {Number(day.date.slice(-2))}
      </span>
    </button>
  );
}

const forecastCardBarMaxPx = 12;

function formatForecastInches(total: number): string {
  if (total < 0.45) return "0″";
  return `${Math.round(total)}″`;
}

function formatExactForecast(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (value < 0.05) return "0″";
  return `${Number(value.toFixed(1))}″`;
}

function ForecastDayButton({
  date,
  entry,
  scale,
  onOpen,
}: {
  date: string;
  entry: ForecastDay | null;
  scale: number;
  onOpen: (button: HTMLButtonElement) => void;
}) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const available = !!entry && (entry.night !== null || entry.day !== null);
  const complete = !!entry && entry.night !== null && entry.day !== null;
  const nVal = entry?.night !== null && entry?.night !== undefined && entry.night >= 0.35 ? entry.night : 0;
  const dVal = entry?.day !== null && entry?.day !== undefined && entry.day >= 0.35 ? entry.day : 0;
  const rawTotal = available ? (entry.night ?? 0) + (entry.day ?? 0) : null;
  const hasSnow = available && (nVal > 0 || dVal > 0 || (rawTotal ?? 0) >= 0.35);
  const total = Math.max(rawTotal ?? 0, nVal + dVal);
  const outerHeight = hasSnow
    ? Math.max(4, Math.round((Math.min(total, scale) / scale) * forecastCardBarMaxPx))
    : 0;
  const innerMax = Math.max(2, outerHeight - 1);
  const nightHeight =
    nVal > 0
      ? Math.min(innerMax, Math.max(2, Math.round((nVal / scale) * forecastCardBarMaxPx)))
      : 0;
  const dayHeight =
    dVal > 0
      ? Math.min(innerMax, Math.max(2, Math.round((dVal / scale) * forecastCardBarMaxPx)))
      : 0;
  const totalLabel = total >= 0.95 ? `${Math.round(total)}″` : "";
  const summaryText = !available
    ? "Forecast unavailable"
    : `${complete ? formatExactForecast(rawTotal) : "Partial"} forecast (Night ${formatExactForecast(entry.night)} · Day ${formatExactForecast(entry.day)})`;

  return (
    <button
      type="button"
      className={`${styles.day} ${styles.forecastDay}${weekday === 0 || weekday === 6 ? ` ${styles.weekend}` : ""}`}
      data-forecast-day={date}
      title={`${longDate(date)} · ${summaryText}`}
      aria-label={`${longDate(date)} · ${summaryText}. Open forecast details.`}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className={styles.forecastTrack} aria-hidden="true">
        {!available ? (
          <span className={styles.missing}>—</span>
        ) : hasSnow ? (
          <span className={styles.forecastShell} style={{ height: outerHeight }}>
            {totalLabel && <span className={styles.forecastValue}>{totalLabel}</span>}
            <span className={styles.forecastSlot}>
              {nightHeight > 0 && (
                <span className={styles.forecastInner} style={{ height: nightHeight }} />
              )}
            </span>
            <span className={styles.forecastSlot}>
              {dayHeight > 0 && (
                <span className={styles.forecastInner} style={{ height: dayHeight }} />
              )}
            </span>
          </span>
        ) : (
          <span className={styles.forecastZero} />
        )}
      </span>
      <span className={styles.forecastLabel}>
        {"SMTWTFS"[weekday]} {Number(date.slice(-2))}
      </span>
    </button>
  );
}

function ResortCard({
  resort,
  morningView,
  nowView,
  activeMode,
  playingClip,
  priority = false,
  eagerLoad = false,
  showHoldHint = false,
  onSelectMode,
  onPlayClip,
  onStopClip,
  scale,
  forecastScale,
  resortForecast,
  registerTimeline,
  onTimelineInteract,
  onTimelineScroll,
  now,
  weather,
  morningWeather,
  roadEntry,
  mapsQuery,
  originName,
  open,
  openMore,
  openDay,
  pinned = false,
  onTogglePin,
  recordAction,
}: {
  resort: ResortConditions;
  morningView: View | null;
  nowView: View | null;
  activeMode: CameraMode;
  playingClip: Clip["kind"] | undefined;
  priority?: boolean;
  eagerLoad?: boolean;
  showHoldHint?: boolean;
  onSelectMode: (next: CameraMode) => void;
  onPlayClip: (kind: Clip["kind"]) => void;
  onStopClip: () => void;
  scale: number;
  forecastScale: number;
  resortForecast: ResortForecast | null;
  registerTimeline: (resortId: string, node: HTMLDivElement | null) => void;
  onTimelineInteract: (node: HTMLDivElement) => void;
  onTimelineScroll: (event: UIEvent<HTMLDivElement>) => void;
  now: number;
  weather: SkiDay | null;
  morningWeather?: MorningWeatherResort | null;
  roadEntry: ResortRoadEntry | null;
  mapsQuery?: string;
  originName: string;
  open: (target: OpenCameraTarget, button: HTMLButtonElement) => void;
  openMore: (button: HTMLButtonElement) => void;
  openDay: (day: Day, button: HTMLButtonElement) => void;
  pinned?: boolean;
  onTogglePin?: () => void;
  recordAction: RecordAnalyticsAction;
}) {
  const name = useRef<HTMLButtonElement>(null);
  const timelineRef = useCallback(
    (node: HTMLDivElement | null) => registerTimeline(resort.resortId, node),
    [registerTimeline, resort.resortId],
  );
  const today = resort.history.at(-1)!;
  const todayDate = denverDateString(now);
  const report = reportOf(resort, todayDate);
  const status = resort.operatingStatus.value;
  const trails = resort.operatingStatus.trails;
  const openPct = status === "open" ? openTrailPercent(trails) : null;
  const statusLabel = {
    open: openPct !== null ? `${openPct}% Open` : "Open",
    closed: "Closed",
    unknown: "",
  }[status];
  const lifts = resort.operatingStatus.lifts;
  const liftBadge =
    status === "open" && lifts && lifts.open > 0
      ? `${lifts.open}/${lifts.total} lifts`
      : null;
  const reportedDays = reportedSnowByDate(resort, todayDate, morningView?.camera);
  const last5Entries = last5DaysOf(resort, todayDate, morningView?.camera);
  const last5Total = sumReportedSnow(last5Entries.map((entry) => entry.reported));
  const { days: forecastDays, total: forecastTotal } = upcomingForecastWindow(
    resortForecast,
    todayDate,
    7,
  );
  const heroSnow = morningHeroSnowOf(resort, todayDate);
  const fresh = heroSnow.depth;
  const freshLabel = heroSnow.windowLabel;
  const verdictStake = reportStake(resort, morningView?.camera);
  const stakeBare =
    reportedDays.get(todayDate)?.stakeBare ??
    stakeContradictsReport(fresh, verdictStake, report?.overnight);
  const stakeSnow = stakeShowsUnreportedSnow(
    freshSnowOf(resort, todayDate),
    verdictStake,
  );
  const showHeroLabel = !stakeBare && !stakeSnow && heroSnow.kind !== "missing";
  const reportedAt = resort.report.data?.reportedAt ?? null;
  const reportIsCurrent = report !== null;
  const reportStatus =
    !reportIsCurrent && resort.report.data
      ? "Saved report"
      : stakeBare
        ? "Reported, stake looks bare"
        : stakeSnow
          ? "Reported 0″, snow on stake"
          : fresh
            ? "Reported ✓"
            : "Not reported";
  return (
    <article
      className={`${styles.card}${pinned ? ` ${styles.cardPinned}` : ""}`}
      data-resort-id={resort.resortId}
      data-pinned={pinned ? "true" : undefined}
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest("button, a, video"))
          name.current?.click();
      }}
    >
      <StakeMedia
        resortId={resort.resortId}
        name={resort.name}
        morningView={morningView}
        nowView={nowView}
        activeMode={activeMode}
        playingClip={playingClip}
        priority={priority}
        eagerLoad={eagerLoad}
        showHoldHint={showHoldHint}
        onSelectMode={onSelectMode}
        onPlayClip={onPlayClip}
        onStopClip={onStopClip}
        open={open}
        now={now}
        recordAction={recordAction}
      />
      <header className={styles.header}>
        <h2>
          <button
            ref={name}
            type="button"
            className={styles.name}
            aria-haspopup="dialog"
            aria-label={`${resort.name}, more details`}
            onClick={(event) => openMore(event.currentTarget)}
          >
            {resort.name}
          </button>
        </h2>
        <span className={styles.base}>Base {inches(report?.base ?? null)}</span>
        <div className={styles.headerRight}>
          <a
            href={statusPageUrl(resort)}
            onClick={() => recordAction("external_link_click", `${resort.resortId}:status`)}
            target="_blank"
            rel="noreferrer"
            className={`${styles.status} ${styles[status]}`}
            aria-label={`${statusLabel || "Operating status unknown"} · Open ${resort.name} terrain and lift status`}
            title={[
              statusLabel || "Operating status unknown",
              status === "open" && trails && trails.open > 0
                ? `${trails.open}/${trails.total} trails`
                : null,
              status !== "unknown" &&
                resort.operatingStatus.reportedAt &&
                stamp(resort.operatingStatus.reportedAt),
              "View lifts & trails",
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <span className={styles.statusInfo}>
              <span className={styles.availability}>
                <span className={styles.dot} />
                {statusLabel}
              </span>
              {liftBadge && (
                <span>
                  <span className={styles.statusSeparator}> · </span>
                  {liftBadge}
                </span>
              )}
            </span>
            <span className={styles.statusArrow} aria-hidden="true">↗</span>
          </a>
          {onTogglePin && (
            <button
              type="button"
              className={styles.pinButton}
              aria-pressed={pinned}
              aria-label={pinned ? `Unpin ${resort.name}` : `Pin ${resort.name} to top`}
              title={pinned ? "Unpin resort" : "Pin to top"}
              onClick={onTogglePin}
            >
              <Pin
                size={13}
                fill={pinned ? "currentColor" : "none"}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </header>
      <StakeWeather
        resortId={resort.resortId}
        name={resort.name}
        mapsQuery={mapsQuery}
        forecast={weather}
        morningWeather={morningWeather}
        roadEntry={roadEntry}
        originName={originName}
        now={now}
        onOpenDetails={openMore}
        recordAction={recordAction}
      />
      <section
        className={styles.history}
        aria-label={
          forecastDays.length > 0
            ? `${resort.name} snow history and 7-day forecast`
            : `${resort.name} six report dates`
        }
      >
        {(() => {
          const primaryTimeline = (
            <div
              className={`${styles.timeline}${forecastDays.length > 0 ? ` ${styles.primaryPane}` : ""}`}
            >
              <div className={styles.plot}>
                <div className={styles.period}>
                  <span>{`Last ${last5Entries.length} days`}</span>{" "}
                  <span
                    className={last5Total ? styles.total : styles.incomplete}
                  >
                    {last5Total ? inches(last5Total) : "—"}
                  </span>
                </div>
                {last5Entries.map(({ day, reported, isToday, inHistory }) => (
                  <DayButton
                    key={day.date}
                    day={day}
                    reported={reported}
                    scale={scale}
                    isToday={isToday}
                    onOpen={(button) =>
                      inHistory ? openDay(day, button) : openMore(button)
                    }
                  />
                ))}
              </div>
              <button
                type="button"
                className={styles.hero}
                data-new-snow={
                  reportIsCurrent && !stakeBare && (fresh?.max ?? 0) > 0
                }
                data-has-label={showHeroLabel ? "true" : undefined}
                aria-label={`${freshLabel} ${inches(fresh)}${heroSnow.kind === "24h-only" ? " (24h only)" : ""}. ${reportStatus}. ${stamp(reportedAt)}. ${today.stake ? "Open saved morning image." : "No saved morning image."}`}
                onClick={(event) => openDay(today, event.currentTarget)}
              >
                {showHeroLabel && (
                  <span className={styles.heroLabel}>
                    {heroSnow.kind === "overnight" ? (
                      <>
                        <Moon
                          size={10}
                          strokeWidth={2.25}
                          fill="currentColor"
                          className={styles.heroMoon}
                          aria-hidden="true"
                        />
                        <span>Overnight</span>
                      </>
                    ) : (
                      <span>24h only</span>
                    )}
                  </span>
                )}
                <span
                  className={`${styles.fresh}${fresh ? "" : ` ${styles.muted}`}${stakeBare ? ` ${styles.contradicted}` : ""}${inches(fresh).includes("–") ? ` ${styles.range2}` : ""}`}
                >
                  {inches(fresh)}
                </span>
                {reportedAt && (
                  <time
                    dateTime={reportedAt}
                    className={!reportIsCurrent ? styles.warning : undefined}
                  >
                    {shortStamp(reportedAt, now)}
                    {fresh && !stakeBare && !stakeSnow ? " ✓" : ""}
                  </time>
                )}
                {stakeBare && <span className={styles.bareNote}>Stake bare</span>}
                {stakeSnow && <span className={styles.snowNote}>Snow on stake</span>}
              </button>
            </div>
          );

          if (forecastDays.length === 0) return primaryTimeline;

          return (
            <div
              ref={timelineRef}
              className={styles.timelineScroll}
              onPointerDown={(event) => onTimelineInteract(event.currentTarget)}
              onTouchStart={(event) => onTimelineInteract(event.currentTarget)}
              onWheel={(event) => {
                if (Math.abs(event.deltaX) > 0 || event.shiftKey) {
                  onTimelineInteract(event.currentTarget);
                }
              }}
              onScroll={onTimelineScroll}
            >
              <div className={styles.timelineTrack}>
                {primaryTimeline}
                <div className={styles.forecastPane}>
                  <div className={styles.forecastPlot}>
                    <div className={styles.period}>
                      <span>Next 7 days</span>{" "}
                      <span
                        className={
                          forecastTotal !== null ? styles.total : styles.incomplete
                        }
                      >
                        {forecastTotal !== null
                          ? formatForecastInches(forecastTotal)
                          : "—"}
                      </span>
                    </div>
                    {forecastDays.map(({ date, entry }) => (
                      <ForecastDayButton
                        key={date}
                        date={date}
                        entry={entry}
                        scale={forecastScale}
                        onOpen={(button) => openMore(button)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </section>
    </article>
  );
}

export function ResortCards({
  conditions,
  morning,
  current,
  now,
  weather,
  morningWeather,
  roads,
  forecast,
  resortsMeta,
  mode,
  filters,
  onShowAllResorts,
  onShowFar,
  overrides,
  onCardMode,
  pinnedResorts = [],
  onTogglePin,
  open,
  recordAction,
  single = false,
}: {
  conditions: Conditions;
  morning: Feed;
  current: Feed;
  now: number;
  weather: SkiDay | null;
  morningWeather?: MorningWeatherFeed | null;
  roads: RoadsFeed | null;
  forecast?: ForecastFeed | null;
  resortsMeta?: ResortMetaMap;
  mode: CameraMode;
  filters: ResortFilters;
  onShowAllResorts: () => void;
  onShowFar?: () => void;
  overrides: Record<string, CameraMode>;
  onCardMode: (resortId: string, next: CameraMode) => void;
  pinnedResorts?: readonly string[];
  onTogglePin?: (resortId: string) => void;
  open: (target: OpenCameraTarget, button: HTMLButtonElement) => void;
  recordAction: RecordAnalyticsAction;
  single?: boolean;
}) {
  const [dialog, setDialog] = useState<{
    resortId: string;
    date: string | null;
    fromDetails?: boolean;
  } | null>(null);
  const [playback, setPlayback] = useState<InlinePlayback | null>(null);
  const [warmOffscreen, setWarmOffscreen] = useState(false);
  const warmedImages = useRef(new Set<string>());
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const timelineNodes = useRef(new Map<string, HTMLDivElement>());
  const sharedScrollLeft = useRef(0);
  const sharedScrollRatio = useRef(0);
  const activeScroller = useRef<HTMLDivElement | null>(null);
  const releaseTimer = useRef<number | null>(null);

  useEffect(() => {
    const activate = () => setWarmOffscreen(true);
    const events: Array<keyof WindowEventMap> = [
      "scroll",
      "touchstart",
      "pointermove",
      "wheel",
      "keydown",
    ];
    for (const name of events) {
      window.addEventListener(name, activate, { passive: true, once: true });
    }
    return () => {
      for (const name of events) {
        window.removeEventListener(name, activate);
      }
      if (releaseTimer.current !== null) window.clearTimeout(releaseTimer.current);
    };
  }, []);

  const registerTimeline = useCallback(
    (resortId: string, node: HTMLDivElement | null) => {
      if (node) {
        timelineNodes.current.set(resortId, node);
        const max = node.scrollWidth - node.clientWidth;
        if (max > 0) {
          const target = Math.min(sharedScrollLeft.current, max);
          if (Math.abs(node.scrollLeft - target) >= 0.5) {
            node.scrollLeft = target;
          }
        }
      } else {
        const previous = timelineNodes.current.get(resortId);
        if (previous && activeScroller.current === previous) {
          activeScroller.current = null;
        }
        timelineNodes.current.delete(resortId);
      }
    },
    [],
  );

  const onTimelineInteract = useCallback((node: HTMLDivElement) => {
    activeScroller.current = node;
    if (releaseTimer.current !== null) window.clearTimeout(releaseTimer.current);
    releaseTimer.current = window.setTimeout(() => {
      if (activeScroller.current === node) activeScroller.current = null;
      releaseTimer.current = null;
    }, 250);
  }, []);

  const onTimelineScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const source = event.currentTarget;
    if (activeScroller.current && activeScroller.current !== source) return;
    activeScroller.current = source;

    const sourceMax = source.scrollWidth - source.clientWidth;
    sharedScrollLeft.current = source.scrollLeft;
    sharedScrollRatio.current = sourceMax > 0 ? source.scrollLeft / sourceMax : 0;

    for (const node of timelineNodes.current.values()) {
      if (node === source) continue;
      const nodeMax = node.scrollWidth - node.clientWidth;
      if (nodeMax <= 0) continue;
      const nextLeft =
        Math.abs(nodeMax - sourceMax) <= 2
          ? Math.min(source.scrollLeft, nodeMax)
          : sharedScrollRatio.current * nodeMax;
      if (Math.abs(node.scrollLeft - nextLeft) >= 0.5) {
        node.scrollLeft = nextLeft;
      }
    }

    if (releaseTimer.current !== null) window.clearTimeout(releaseTimer.current);
    releaseTimer.current = window.setTimeout(() => {
      if (activeScroller.current === source) activeScroller.current = null;
      releaseTimer.current = null;
    }, 150);
  }, []);
  const dialogResort = conditions.entries.find(
    (resort) => resort.resortId === dialog?.resortId,
  );
  const dialogDay = dialogResort?.history.find(
    (day) => day.date === dialog?.date,
  );
  const dialogOpen = !!dialogResort && (dialog?.date === null || !!dialogDay);
  const reference = current.entries.find((camera) => camera.cameraId === dialogResort?.resortId)?.clearedReference
    ?? morning.entries.find((camera) => camera.cameraId === dialogResort?.resortId)?.clearedReference;
  const todayDate = denverDateString(now);
  const order = morning.entries.map((entry) => entry.cameraId);
  const position = (id: string) =>
    order.includes(id) ? order.indexOf(id) : 99;
  const reportedFresh = (resort: ResortConditions) =>
    morningHeroSnowOf(resort, todayDate).depth?.max ?? -1;
  const reported24h = (resort: ResortConditions) =>
    freshSnowOf(resort, todayDate)?.max ?? -1;
  const freshRank = (resort: ResortConditions) =>
    freshSnowRank(
      morningHeroSnowOf(resort, todayDate).depth,
      reportStake(resort, leadView(resort, morning)?.camera),
      reportOf(resort, todayDate)?.overnight,
    );
  const week = (resort: ResortConditions) =>
    last5TotalOf(resort, todayDate, leadView(resort, morning)?.camera)?.max ??
    -1;
  const baseDepth = (resort: ResortConditions) =>
    reportOf(resort, todayDate)?.base?.max ?? -1;
  const roadById = new Map(
    (roads?.resorts ?? []).map((entry) => [entry.resortId, entry]),
  );
  const forecastById = new Map(
    (forecast?.resorts ?? []).map((entry) => [entry.resortId, entry]),
  );
  const originName = roads?.origin.name ?? "Denver";
  const driveSeconds = (resort: ResortConditions) => {
    const entry = roadById.get(resort.resortId);
    if (!entry || entry.road.closed || !entry.drive) return Number.MAX_SAFE_INTEGER;
    return entry.drive.travelSeconds;
  };
  const pinnedSet = new Set(pinnedResorts);
  const { visibleResorts, hiddenFarResorts } = filterResorts({
    resorts: conditions.entries,
    filters,
    resortsMeta,
    roads,
    pinned: pinnedSet,
    hasNewSnow: (resort) =>
      hasNewSnow(resort, leadView(resort, morning), todayDate),
  });
  const farNames = hiddenFarResorts
    .map(({ resortId, name }) =>
      resortsMeta?.[resortId]?.shortName ?? findSeoResort(resortId)?.name ?? name,
    )
    .join(", ");
  visibleResorts.sort((a, b) => {
    const pinnedDiff = comparePinnedFirst(a.resortId, b.resortId, pinnedResorts);
    if (pinnedDiff) return pinnedDiff;
    const openDiff =
      Number(a.operatingStatus.value !== "open") -
      Number(b.operatingStatus.value !== "open");
    if (openDiff) return openDiff;
    if (filters.sortBy === "drive") {
      return (
        driveSeconds(a) - driveSeconds(b) ||
        freshRank(b) - freshRank(a) ||
        position(a.resortId) - position(b.resortId)
      );
    }
    if (filters.sortBy === "week") {
      return (
        week(b) - week(a) ||
        reportedFresh(b) - reportedFresh(a) ||
        position(a.resortId) - position(b.resortId)
      );
    }
    if (filters.sortBy === "base") {
      return (
        baseDepth(b) - baseDepth(a) ||
        reportedFresh(b) - reportedFresh(a) ||
        position(a.resortId) - position(b.resortId)
      );
    }
    return (
      freshRank(b) - freshRank(a) ||
      reported24h(b) - reported24h(a) ||
      week(b) - week(a) ||
      position(a.resortId) - position(b.resortId)
    );
  });

  useEffect(() => {
    if (!warmOffscreen) return;
    const files: string[] = [];
    for (const resort of conditions.entries) {
      const morningCamera = leadView(resort, morning)?.camera;
      const nowCamera = currentView(resort.resortId, current)?.camera;
      const chosen = overrides[resort.resortId] ?? mode;
      const active =
        chosen === "now" && nowCamera
          ? nowCamera
          : (morningCamera ?? nowCamera);
      if (!active) continue;
      files.push(active.thumbnail?.file ?? active.image.file);
      if (active.overlay?.file) files.push(active.overlay.file);
    }
    for (const file of files) {
      if (warmedImages.current.has(file)) continue;
      warmedImages.current.add(file);
      const img = new window.Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.src = assetUrl(file);
      if (typeof img.decode === "function") {
        void img.decode().catch(() => undefined);
      }
    }
  }, [warmOffscreen, conditions.entries, morning, current, mode, overrides]);
  const forecastScale = Math.max(
    3,
    Math.ceil(
      Math.max(
        0,
        ...(forecast?.resorts ?? []).flatMap((entry) =>
          upcomingForecastWindow(entry, todayDate, 7).days.map(
            ({ entry: day }) => (day?.night ?? 0) + (day?.day ?? 0),
          ),
        ),
      ),
    ),
  );
  const scale = Math.max(
    6,
    Math.ceil(
      Math.max(
        0,
        ...conditions.entries.flatMap((resort) => {
          const morningCamera = leadView(resort, morning)?.camera;
          return last5DaysOf(resort, todayDate, morningCamera).map(
            ({ reported }) => reported.trustedDepth?.max ?? 0,
          );
        }),
      ),
    ),
  );
  const show = (
    resort: ResortConditions,
    day: Day | null,
    button: HTMLButtonElement,
  ) => {
    recordAction(day ? "day_open" : "resort_open", resort.resortId);
    returnFocus.current = button;
    setDialog({ resortId: resort.resortId, date: day?.date ?? null });
  };
  const totalCount = conditions.entries.length;
  const shownCount = visibleResorts.length;
  const hiddenCount = Math.max(0, totalCount - shownCount);
  const hiddenFarCount = hiddenFarResorts.length;
  const resortCountLabel =
    hiddenCount === 0
      ? `All ${totalCount} resorts`
      : hiddenFarCount > 0 && hiddenFarCount === hiddenCount
        ? `${shownCount} of ${totalCount} resorts · ${hiddenFarCount} hidden (2h+)`
        : hiddenFarCount > 0
          ? `${shownCount} of ${totalCount} resorts · ${hiddenCount} hidden (${hiddenFarCount} 2h+)`
          : `${shownCount} of ${totalCount} resorts · ${hiddenCount} hidden`;
  return (
    <>
      {conditions.issue && (
        <p className={viewer.notice} role="status">{conditions.issue}</p>
      )}
      {!single && totalCount > 0 && (
        <p className={styles.resortCount} aria-live="polite">
          {resortCountLabel}
        </p>
      )}
      {visibleResorts.length === 0 ? (
        <div className={styles.emptyFilter} role="status">
          <p>No resorts match the selected filters.</p>
          {hiddenFarResorts.length > 0 && (
            <button type="button" className={styles.textButton} onClick={onShowFar}>
              Show 2h+
            </button>
          )}
          <button
            type="button"
            className={styles.textButton}
            onClick={onShowAllResorts}
          >
            Show all resorts
          </button>
        </div>
      ) : (
        <div
          className={single ? `${styles.cards} ${styles.cardsSingle}` : styles.cards}
          data-scale={scale}
        >
          {(() => {
            let shownHoldHint = false;
            return visibleResorts.map((resort, index) => {
              const morningView = leadView(resort, morning);
              const nowView = currentView(resort.resortId, current);
              const chosen = overrides[resort.resortId] ?? mode;
              const activeMode: CameraMode =
                chosen === "now" && nowView
                  ? "now"
                  : morningView
                    ? "morning"
                    : nowView
                      ? "now"
                      : "morning";
              const activeView = activeMode === "now" ? nowView : morningView;
              const showHoldHint =
                !shownHoldHint && !!activeView?.camera.clearedReference;
              if (showHoldHint) shownHoldHint = true;
              return (
                <ResortCard
                  key={resort.resortId}
                  resort={resort}
                  morningView={morningView}
                  nowView={nowView}
                  activeMode={activeMode}
                  playingClip={playback?.resortId === resort.resortId ? playback.kind : undefined}
                  priority={index === 0}
                  eagerLoad={warmOffscreen}
                  showHoldHint={showHoldHint}
                  onSelectMode={(next) => {
                    setPlayback((prev) => (prev?.resortId === resort.resortId ? null : prev));
                    onCardMode(resort.resortId, next);
                  }}
                  onPlayClip={(kind) => setPlayback({ resortId: resort.resortId, kind })}
                  onStopClip={() => setPlayback(null)}
                  scale={scale}
                  forecastScale={forecastScale}
                  resortForecast={forecastById.get(resort.resortId) ?? null}
                  registerTimeline={registerTimeline}
                  onTimelineInteract={onTimelineInteract}
                  onTimelineScroll={onTimelineScroll}
                  now={now}
                  weather={weather}
                  morningWeather={
                    morningWeather?.resorts.find((entry) => entry.resortId === resort.resortId) ??
                    null
                  }
                  roadEntry={roadById.get(resort.resortId) ?? null}
                  mapsQuery={resortsMeta?.[resort.resortId]?.mapsQuery}
                  originName={originName}
                  open={(target, button) => {
                    setPlayback(null);
                    open(target, button);
                  }}
                  openMore={(button) => show(resort, null, button)}
                  openDay={(day, button) => show(resort, day, button)}
                  pinned={pinnedSet.has(resort.resortId)}
                  onTogglePin={
                    onTogglePin ? () => onTogglePin(resort.resortId) : undefined
                  }
                  recordAction={recordAction}
                />
              );
            });
          })()}
        </div>
      )}
      {visibleResorts.length > 0 && hiddenFarResorts.length > 0 && (
        <button type="button" className={styles.showFar} onClick={onShowFar}>
          <span>
            +{hiddenFarResorts.length} farther{" "}
            {hiddenFarResorts.length === 1 ? "resort" : "resorts"} ({farNames})
          </span>
          {" · "}
          <strong>Show 2h+</strong>
        </button>
      )}
      {dialogOpen && dialogResort && (
        <ResortDetails
          resort={dialogResort}
          mapsQuery={resortsMeta?.[dialogResort.resortId]?.mapsQuery}
          day={dialogDay}
          morningCamera={leadView(dialogResort, morning)?.camera}
          reference={reference}
          roadEntry={roadById.get(dialogResort.resortId) ?? null}
          forecast={forecastById.get(dialogResort.resortId) ?? null}
          morningWeather={
            morningWeather?.resorts.find((entry) => entry.resortId === dialogResort.resortId) ??
            null
          }
          originName={originName}
          now={now}
          onBack={dialog?.fromDetails ? () => setDialog({ resortId: dialogResort.resortId, date: null }) : undefined}
          openDay={(day) => {
            recordAction("day_open", dialogResort.resortId);
            setDialog({ resortId: dialogResort.resortId, date: day.date, fromDetails: true });
          }}
          onClose={() => setDialog(null)}
          restoreFocus={() => returnFocus.current?.focus()}
          recordAction={recordAction}
        />
      )}
    </>
  );
}
