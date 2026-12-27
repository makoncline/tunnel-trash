"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { DailyView } from "./design";
import "./options.css";
import {
  assetUrl,
  CLOSED_SNOW_ORIGIN,
  CONDITIONS_DELAY_MS,
  CONDITIONS_STALE_MS,
  SNOW_REPORTS_OFFLINE,
  conditionsFreshness,
  denverDateString,
  isSameCapture,
  skiDayHeading,
  type Conditions,
  type Feed,
} from "@/lib/closed-snow-display";
import {
  createBrowserAnalyticsTracker,
  type RecordAnalyticsAction,
} from "@/lib/closed-snow-analytics";
import { currentBrief, currentForecast } from "@/lib/closed-snow-freshness";
import { visibleOutlookRegionIds } from "@/lib/closed-snow-filters";
import type { Brief } from "@/lib/closed-snow-brief";
import type { ForecastFeed } from "@/lib/closed-snow-forecast";
import {
  isFreshMorningWeather,
  type MorningWeatherFeed,
} from "@/lib/closed-snow-morning-weather";
import { normalizePinnedResorts, togglePinnedResort } from "@/lib/closed-snow-pins";
import {
  defaultPreferences,
  initialPreferences,
  parsePreferences,
  passOptions,
  togglePassFilter,
  type CameraMode,
  type PassOption,
  type Preferences,
  type ResortFilters,
} from "@/lib/closed-snow-preferences";
import type { RoadsFeed } from "@/lib/closed-snow-roads";
import type { ResortMetaMap } from "@/lib/closed-snow-resorts";
import { SEO_RESORTS } from "@/lib/closed-snow-seo";
import {
  buildDocumentRefreshUrl,
  cleanRefreshParams,
  EXPECTED_BUILD_QUERY_PARAM,
  parseReloadGuard,
  RELOADED_BUILD_STORAGE_KEY,
  shouldAutoReloadForBuild,
} from "@/lib/closed-snow-version";
import type { SkiDay } from "@/lib/closed-snow-weather";
import styles from "./snow.module.css";
import { ClankBrief } from "./clank-brief";
import { FeedbackForm } from "./feedback-form";
import { RoadBanner } from "./road-banner";
import { SupportFooter } from "./support-footer";
import {
  AvailableStakes,
  ResortCards,
  type OpenCameraTarget,
} from "./resort-cards";

const CameraViewer = dynamic(
  () => import("./camera-viewer").then((mod) => mod.CameraViewer),
  { ssr: false },
);

const PushAlerts = dynamic(() => import("./push-alerts"), { ssr: false });

const clockFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  hour: "numeric",
  minute: "2-digit",
});
const reportDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  month: "short",
  day: "numeric",
});
const shortClock = (at: number) =>
  clockFormat
    .format(new Date(at))
    .replace(/\s*AM$/i, "a")
    .replace(/\s*PM$/i, "p");
const FEED_REFRESH_MS = 60_000;
const WEATHER_REFRESH_MS = 15 * FEED_REFRESH_MS;
const PULL_THRESHOLD = 60;
const PULL_MAX = 96;
const PULL_HOLD = 44;
const PULL_START_SLOP = 10;

const preferencesKey = "closed-snow:prefs:v1";
const allResortFilters = { ...defaultPreferences.filters, showFar: true };

function todayInDenver() {
  return denverDateString(Date.now());
}

function findCamera(feed: Feed, resortId: string) {
  return (
    feed.entries.find(
      (entry) => entry.cameraId === resortId || entry.stakeId === resortId,
    ) ?? null
  );
}

export type FocusResort = {
  id: string;
  fullName: string;
  region: string;
  corridor: string;
  passLabel: string;
};

export function SnowCameras({
  current,
  morning,
  conditions,
  asOf,
  brief,
  roads,
  forecast,
  morningWeather,
  resortsMeta,
  shirtPrice,
  buildId,
  focusResort,
}: {
  current: Feed;
  morning: Feed;
  conditions: Conditions;
  asOf: number;
  brief: Brief | null;
  roads: RoadsFeed | null;
  forecast: ForecastFeed | null;
  morningWeather?: MorningWeatherFeed | null;
  resortsMeta?: ResortMetaMap;
  shirtPrice: string;
  buildId: string;
  focusResort?: FocusResort;
}) {
  const [weather, setWeather] = useState<SkiDay | null>(null);
  const [latestBrief, setLatestBrief] = useState(brief);
  const [latestRoads, setLatestRoads] = useState(roads);
  const [latestForecast, setLatestForecast] = useState(forecast);
  const [latestMorningWeather, setLatestMorningWeather] = useState(morningWeather ?? null);
  const [latestResortsMeta, setLatestResortsMeta] = useState<ResortMetaMap>(resortsMeta ?? {});
  const [feeds, setFeeds] = useState({ current, morning });
  const [resorts, setResorts] = useState(conditions);
  const [mode, setMode] = useState<CameraMode>("morning");
  const [gridFilters, setGridFilters] = useState(defaultPreferences.filters);
  const filters = focusResort ? allResortFilters : gridFilters;
  const [overrides, setOverrides] = useState<Record<string, CameraMode>>({});
  const polished = !focusResort;
  const [selected, setSelected] = useState<{ resortId: string; name: string } | null>(null);
  const [pendingUpdateBuild, setPendingUpdateBuild] = useState<string | null>(null);
  const [media, setMedia] = useState("morning");
  const [gauges, setGauges] = useState(defaultPreferences.gauges);
  const [pinned, setPinned] = useState(defaultPreferences.pinned);
  const savedPreferences = useRef(defaultPreferences);
  const [linkedResortId, setLinkedResortId] = useState<string | null>(null);
  const scrolledToLinkedResort = useRef(false);
  const [browserTime, setBrowserTime] = useState<number | null>(null);
  const briefAt = brief ? Date.parse(brief.generatedAt) || 0 : 0;
  const checkedAt = browserTime ?? Math.max(asOf, conditions.checkedAt, briefAt);
  const lastFeedCheck = useRef(Math.min(asOf, morning.checkedAt, conditions.checkedAt));
  const nextWeatherCheck = useRef(0);
  const lastVersionCheckRef = useRef(0);
  const versionCheckInFlightRef = useRef<Promise<void> | null>(null);
  const [showAlerts, setShowAlerts] = useState(false);
  const titleTap = useRef({ count: 0, at: 0 });
  const handleTitleTap = () => {
    const now = Date.now();
    const next = now - titleTap.current.at < 2000 ? titleTap.current.count + 1 : 1;
    if (next >= 5) {
      titleTap.current = { count: 0, at: 0 };
      setShowAlerts((open) => !open);
    } else {
      titleTap.current = { count: next, at: now };
    }
  };
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const feedRequest = useRef<{ done: Promise<void>; deferredOnly: boolean } | null>(null);
  const pullRef = useRef({ active: false, engaged: false, startX: 0, startY: 0, distance: 0 });
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const analytics = useRef<ReturnType<typeof createBrowserAnalyticsTracker>>(null);
  const reportsAvailable = resorts.entries.length > 0;
  const freshness = conditionsFreshness(resorts, checkedAt);
  const reportBuiltAt = Date.parse(resorts.builtAt ?? "");
  const activeMorningWeather = isFreshMorningWeather(latestMorningWeather, checkedAt)
    ? latestMorningWeather
    : null;
  const activeWeather =
    !activeMorningWeather && weather && checkedAt < Date.parse(weather.endsAt)
      ? weather
      : null;

  const hasDistinctNow = feeds.current.entries.some((live) => {
    const m = findCamera(feeds.morning, live.cameraId);
    if (!m || m.morning?.basis === "unavailable") return true;
    return !isSameCapture(m, live);
  });

  const headingRawDate =
    feeds.morning.date ??
    (reportsAvailable ? (resorts.entries[0]?.skiDay.date ?? null) : null);
  const headingDate = skiDayHeading(headingRawDate, checkedAt);
  const filterTags = [
    filters.passes.length < passOptions.length
      ? (filters.passes.length ? filters.passes.join("+") : "none")
      : null,
    filters.showFar ? "far" : null,
    filters.newSnowOnly ? "new-snow" : null,
    filters.sortBy !== "fresh" ? `sort:${filters.sortBy}` : null,
  ].filter(Boolean);
  const filterSummary = filterTags.length ? filterTags.join(", ") : "all";
  const hasFilters = filterTags.length > 0;

  useEffect(() => {
    const clearBadge = () => {
      if (document.visibilityState === "visible") {
        void navigator.clearAppBadge?.().catch(() => undefined);
      }
    };
    clearBadge();
    document.addEventListener("visibilitychange", clearBadge);
    return () => document.removeEventListener("visibilitychange", clearBadge);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("alerts") !== "1") return;
    const timer = setTimeout(() => setShowAlerts(true), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    analytics.current ??= createBrowserAnalyticsTracker(
      CLOSED_SNOW_ORIGIN,
      todayInDenver(),
    );
    return analytics.current?.start();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      let saved = defaultPreferences;
      try {
        saved = parsePreferences(localStorage.getItem(preferencesKey));
      } catch {
        // The browser can block storage even when URL preferences still work.
      }
      savedPreferences.current = saved;
      const initial = initialPreferences(saved, new URL(window.location.href), todayInDenver());
      setGridFilters(initial.filters);
      setMode(initial.mode);
      setLinkedResortId(initial.resortId);
      setGauges(saved.gauges);
      setPinned(normalizePinnedResorts(saved.pinned));
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!linkedResortId || scrolledToLinkedResort.current) return;
    const card = document.querySelector(`[data-resort-id="${linkedResortId}"]`);
    if (!card) return;
    scrolledToLinkedResort.current = true;
    card.scrollIntoView();
  }, [linkedResortId, feeds, resorts]);

  const checkForAppUpdate = useCallback(() => {
    if (buildId === "dev" || versionCheckInFlightRef.current) return;
    const now = Date.now();
    if (now - lastVersionCheckRef.current < FEED_REFRESH_MS) return;

    const run = (async () => {
      const fetchRemoteBuild = async (): Promise<string | null> => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await fetch("/api/closed-snow/version", {
              cache: "no-store",
              signal: AbortSignal.timeout(4000),
            });
            if (!response.ok) return null;
            const payload = (await response.json()) as { buildId?: unknown };
            lastVersionCheckRef.current = Date.now();
            return typeof payload.buildId === "string" ? payload.buildId : null;
          } catch {
            if (attempt === 1) return null;
          }
        }
        return null;
      };

      const remoteBuild = await fetchRemoteBuild();
      if (!remoteBuild || document.visibilityState !== "visible") return;

      const checkTime = Date.now();
      const expectedBuildInUrl = new URLSearchParams(window.location.search).get(
        EXPECTED_BUILD_QUERY_PARAM,
      );
      let guard = null;
      try {
        guard = parseReloadGuard(sessionStorage.getItem(RELOADED_BUILD_STORAGE_KEY));
      } catch {
        guard = null;
      }

      const showUpdate = shouldAutoReloadForBuild({
        currentBuild: buildId,
        remoteBuild,
        expectedBuildInUrl,
        guard,
        now: checkTime,
      });
      setPendingUpdateBuild(showUpdate ? remoteBuild : null);
    })().finally(() => {
      versionCheckInFlightRef.current = null;
    });

    versionCheckInFlightRef.current = run;
  }, [buildId]);

  const refreshFeeds = useCallback(function refreshFeeds(deferredOnly = false): Promise<void> {
    const inFlight = feedRequest.current;
    if (inFlight) {
      if (!deferredOnly && inFlight.deferredOnly) {
        return inFlight.done.then(() => refreshFeeds(false));
      }
      return inFlight.done;
    }
    setRefreshing(!deferredOnly);
    const request = import("./feed-loaders")
      .then(async ({ loadBrief, loadConditions, loadFeed, loadForecast, loadMorningWeather, loadResortsMeta, loadRoads }) => {
        const currentRequest = loadFeed("current").then((nextCurrent) => {
          setFeeds((previous) => ({
            ...previous,
            current: nextCurrent.entries.length ? nextCurrent : previous.current,
          }));
        });
        const roadsRequest = loadRoads().then((value) => {
          if (value) setLatestRoads(value);
        });
        const forecastRequest = loadForecast().then((value) => {
          if (value) setLatestForecast(value);
        });
        const weatherRequest = loadMorningWeather().then((value) => {
          if (value) setLatestMorningWeather(value);
        });
        const resortsMetaRequest = loadResortsMeta().then((value) => {
          if (Object.keys(value).length) setLatestResortsMeta(value);
        });
        const requests = [currentRequest, roadsRequest, forecastRequest, weatherRequest, resortsMetaRequest];
        if (!deferredOnly) {
          lastFeedCheck.current = Date.now();
          requests.push(
            loadConditions().then((value) => {
              if (value.entries.length) setResorts(value);
              setBrowserTime(Date.now());
            }),
            loadFeed("morning").then((nextMorning) => {
              if (nextMorning.entries.length) {
                setFeeds((previous) => ({ ...previous, morning: nextMorning }));
              }
            }),
            loadBrief().then((value) => {
              if (value) setLatestBrief(value);
            }),
          );
        }
        await Promise.all(requests);
      })
      .catch(() => undefined)
      .finally(() => {
        feedRequest.current = null;
        setRefreshing(false);
      });
    feedRequest.current = { done: request, deferredOnly };
    return request;
  }, []);

  const refreshWeather = useCallback(async () => {
    if (isFreshMorningWeather(latestMorningWeather, Date.now())) return;
    const now = Date.now();
    if (now < nextWeatherCheck.current) return;
    nextWeatherCheck.current = now + FEED_REFRESH_MS;
    try {
      const response = await fetch("/api/closed-snow/weather", {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return;
      const nextWeather = (await response.json()) as SkiDay | null;
      if (nextWeather) {
        setWeather(nextWeather);
        nextWeatherCheck.current = now + WEATHER_REFRESH_MS;
      }
    } catch {
      // A failed refresh leaves the last ski-day forecast available.
    }
  }, [latestMorningWeather]);

  useEffect(() => {
    const cleaned = cleanRefreshParams(window.location.href, buildId);
    if (cleaned.nextUrl) {
      window.history.replaceState(null, "", cleaned.nextUrl);
    }
    const isProdOrigin =
      window.location.hostname === "www.tunnel-trash.com" ||
      window.location.hostname === "tunnel-trash.com";
    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production" && isProdOrigin) {
        void navigator.serviceWorker
          .register("/closed-snow-sw.js", { scope: "/closed-snow" })
          .catch(() => undefined);
      } else if (!isProdOrigin) {
        void navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
          .catch(() => undefined);
      }
    }
    const onVisible = () => {
      if (document.hidden) return;
      const now = Date.now();
      setBrowserTime(now);
      if (now - lastFeedCheck.current >= FEED_REFRESH_MS) void refreshFeeds();
      void refreshWeather();
      void checkForAppUpdate();
    };
    const initialRefresh = () => {
      const stale = Date.now() - lastFeedCheck.current >= FEED_REFRESH_MS;
      void refreshFeeds(!stale && !cleaned.hadManualRefresh);
      onVisible();
    };
    let cancelInitialRefresh: (() => void) | undefined;
    const afterLoad = () => {
      if (typeof window.requestIdleCallback === "function") {
        const idle = window.requestIdleCallback(initialRefresh, { timeout: 2500 });
        cancelInitialRefresh = () => window.cancelIdleCallback(idle);
      } else {
        const timer = window.setTimeout(initialRefresh, 0);
        cancelInitialRefresh = () => window.clearTimeout(timer);
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) onVisible();
    };
    if (document.readyState === "complete") afterLoad();
    else window.addEventListener("load", afterLoad, { once: true });
    const timer = setInterval(onVisible, FEED_REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("load", afterLoad);
      cancelInitialRefresh?.();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [buildId, checkForAppUpdate, refreshFeeds, refreshWeather]);

  const refreshManually = useCallback(() => {
    analytics.current?.record("refresh_click");
    void checkForAppUpdate();
    void refreshWeather();
    return refreshFeeds();
  }, [checkForAppUpdate, refreshFeeds, refreshWeather]);

  function applyUpdate(build: string) {
    const now = Date.now();
    try {
      sessionStorage.setItem(
        RELOADED_BUILD_STORAGE_KEY,
        JSON.stringify({ build, at: now }),
      );
    } catch {
      // The URL records the requested build when storage is blocked.
    }
    analytics.current?.record("refresh_click");
    window.location.replace(
      buildDocumentRefreshUrl(window.location.href, String(now), build),
    );
  }

  useEffect(() => {
    const resetPull = () => {
      pullRef.current.active = false;
      pullRef.current.engaged = false;
      pullRef.current.distance = 0;
      setPullDistance(0);
    };
    const onTouchStart = (event: TouchEvent) => {
      if (
        event.touches.length !== 1 ||
        window.scrollY > 0 ||
        document.querySelector('[data-slot="dialog-content"]')
      ) {
        return;
      }
      const target =
        event.target instanceof Element
          ? event.target
          : ((event.target as Node | null)?.parentElement ?? null);
      if (target?.closest('input, textarea, select, [role="slider"]')) return;
      const touch = event.touches[0]!;
      pullRef.current = {
        active: true,
        engaged: false,
        startX: touch.clientX,
        startY: touch.clientY,
        distance: 0,
      };
    };
    const onTouchMove = (event: TouchEvent) => {
      const state = pullRef.current;
      if (!state.active) return;
      if (
        event.touches.length !== 1 ||
        window.scrollY > 0 ||
        document.querySelector('[data-slot="dialog-content"]')
      ) {
        resetPull();
        return;
      }
      const touch = event.touches[0]!;
      const dx = touch.clientX - state.startX;
      const dy = touch.clientY - state.startY;
      if (!state.engaged) {
        if (dy <= PULL_START_SLOP) {
          if (Math.abs(dx) > 12 || dy < -8) state.active = false;
          return;
        }
        if (Math.abs(dx) > dy) {
          state.active = false;
          return;
        }
        state.engaged = true;
      }
      if (dy <= 0) {
        state.distance = 0;
        setPullDistance(0);
        return;
      }
      event.preventDefault();
      const damped = Math.min(
        PULL_MAX,
        PULL_MAX * (1 - Math.exp(-(dy - PULL_START_SLOP) / 150)),
      );
      state.distance = damped;
      setPullDistance(damped);
    };
    const onTouchEnd = () => {
      const state = pullRef.current;
      if (!state.active) return;
      const triggered = state.engaged && state.distance >= PULL_THRESHOLD;
      state.active = false;
      state.engaged = false;
      state.distance = 0;
      if (!triggered) {
        setPullDistance(0);
        return;
      }
      setPullRefreshing(true);
      setPullDistance(PULL_HOLD);
      void refreshManually().finally(() => {
        setPullRefreshing(false);
        setPullDistance(0);
      });
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", resetPull, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", resetPull);
    };
  }, [refreshManually]);

  useEffect(() => {
    if (!reportsAvailable) return;
    const now = Date.now();
    const nextMinute = now - (now % 60_000) + 60_000;
    const thresholds = [
      reportBuiltAt + CONDITIONS_DELAY_MS,
      reportBuiltAt + CONDITIONS_STALE_MS + 1,
    ].filter((at) => at > checkedAt);
    const nextCheck = Math.min(nextMinute, ...thresholds);
    const timer = setTimeout(
      () => setBrowserTime(Date.now()),
      Math.max(0, nextCheck - now),
    );
    return () => clearTimeout(timer);
  }, [checkedAt, reportBuiltAt, reportsAvailable]);

  const recordAction = useCallback<RecordAnalyticsAction>((kind, target) => {
    analytics.current?.record(kind, target);
  }, []);

  function savePreferences(update: Partial<Preferences>) {
    savedPreferences.current = { ...savedPreferences.current, ...update };
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(savedPreferences.current));
    } catch {
      return;
    }
  }

  function setGlobalMode(next: CameraMode) {
    recordAction("mode_switch", `dock:${next}`);
    setMode(next);
    setOverrides({});
    savePreferences({ mode: next, modeDate: todayInDenver() });
  }

  function setCardMode(resortId: string, next: CameraMode) {
    recordAction("mode_switch", `card:${next}`);
    setOverrides((previous) => {
      const updated = { ...previous };
      if (next === mode) delete updated[resortId];
      else updated[resortId] = next;
      return updated;
    });
  }

  function togglePin(resortId: string) {
    const wasPinned = pinned.includes(resortId);
    recordAction("filter_change", `${wasPinned ? "unpin" : "pin"}:${resortId}`);
    const next = togglePinnedResort(pinned, resortId);
    setPinned(next);
    savePreferences({ pinned: next });
  }

  function updateFilters(update: Partial<ResortFilters>) {
    setGridFilters((previous) => ({ ...previous, ...update }));
    savePreferences({ filters: { ...savedPreferences.current.filters, ...update } });
  }

  function setShowFar(showFar: boolean) {
    recordAction("filter_change", showFar ? "far:on" : "far:off");
    updateFilters({ showFar });
  }

  function togglePass(pass: PassOption) {
    const next = togglePassFilter(filters.passes, pass);
    const active = !filters.passes.includes(pass);
    recordAction("filter_change", `pass:${pass}:${active ? "on" : "off"}`);
    updateFilters({ passes: next });
  }

  function resetFilters() {
    recordAction("filter_change", "reset");
    updateFilters(defaultPreferences.filters);
  }

  function showAllResorts() {
    recordAction("filter_change", "show-all");
    updateFilters(allResortFilters);
  }

  function open(target: OpenCameraTarget, button: HTMLButtonElement) {
    recordAction("camera_open", target.resortId);
    returnFocus.current = button;
    const m = findCamera(feeds.morning, target.resortId);
    const c = findCamera(feeds.current, target.resortId);
    const hasM = !!m && m.morning?.basis !== "unavailable";
    const resolvedMedia =
      target.initialMedia === "morning" && !hasM && c ? "now" : target.initialMedia;
    setSelected({ resortId: target.resortId, name: target.name });
    setMedia(resolvedMedia);
    for (const file of [
      m?.clearedReference?.image.file,
      c?.clearedReference?.image.file,
      m?.image.file,
      c?.image.file,
    ]) {
      if (file) {
        const image = new window.Image();
        image.crossOrigin = "anonymous";
        image.src = assetUrl(file);
      }
    }
  }

  const reportAgeMinutes = Math.max(0, Math.floor((checkedAt - reportBuiltAt) / 60_000));
  const refreshLabel = browserTime === null && reportsAvailable
    ? `Updated ${shortClock(reportBuiltAt)}`
    : reportAgeMinutes ? `Updated ${reportAgeMinutes}m ago` : "Updated just now";
  const updatingFromCache = refreshing && freshness !== "fresh";
  let freshMetaLabel: string | null = null;
  if (updatingFromCache) {
    freshMetaLabel = "Updating…";
  } else if (freshness === "fresh") {
    freshMetaLabel = refreshLabel;
  } else if (freshness === "delayed") {
    freshMetaLabel = `Delayed · ${shortClock(reportBuiltAt)}`;
  } else if (freshness === "stale") {
    const reportTime = shortClock(reportBuiltAt);
    const reportStamp =
      denverDateString(reportBuiltAt) === denverDateString(checkedAt)
        ? reportTime
        : `${reportDateFormat.format(reportBuiltAt)}, ${reportTime}`;
    freshMetaLabel = `Stale · ${reportStamp}`;
  }

  const displayedConditions = focusResort
    ? {
        ...resorts,
        entries: resorts.entries.filter((entry) => entry.resortId === focusResort.id),
      }
    : resorts;
  const displayedMorning = focusResort
    ? {
        ...feeds.morning,
        entries: feeds.morning.entries.filter(
          (entry) =>
            entry.cameraId === focusResort.id || entry.stakeId === focusResort.id,
        ),
      }
    : feeds.morning;
  const displayedCurrent = focusResort
    ? {
        ...feeds.current,
        entries: feeds.current.entries.filter(
          (entry) =>
            entry.cameraId === focusResort.id || entry.stakeId === focusResort.id,
        ),
      }
    : feeds.current;
  const focusedCondition = focusResort
    ? (displayedConditions.entries[0] ?? null)
    : null;

  return (
    <main className={styles.page} data-polished={polished || undefined}>
      <div
        className={styles.pullIndicator}
        data-pulling={pullDistance > 0 && !pullRefreshing ? "true" : undefined}
        data-ready={pullDistance >= PULL_THRESHOLD && !pullRefreshing ? "true" : undefined}
        data-refreshing={pullRefreshing ? "true" : undefined}
        style={{ height: pullDistance }}
        aria-live="polite"
        aria-hidden={pullDistance === 0 && !pullRefreshing}
      >
        {(pullDistance > 0 || pullRefreshing) && (
          <div className={styles.pullPill}>
            <RefreshCw
              size={13}
              className={pullRefreshing ? styles.spinning : undefined}
              style={
                pullRefreshing
                  ? undefined
                  : { transform: `rotate(${Math.round((pullDistance / PULL_THRESHOLD) * 180)}deg)` }
              }
              aria-hidden="true"
            />
            <span>
              {pullRefreshing
                ? "Refreshing…"
                : pullDistance >= PULL_THRESHOLD
                  ? "Release to refresh"
                  : "Pull to refresh"}
            </span>
          </div>
        )}
      </div>
      {focusResort ? (
        <header className={styles.focusHeader}>
          <div className={styles.focusTopRow}>
            <Link href="/closed-snow" prefetch={false} className={styles.focusBack} onClick={() => recordAction("resort_link_click", "back:index")}>
              ← Colorado snow stakes
            </Link>
            <div className={styles.toolbarMeta}>
              <div className={styles.toolbarText}>
                {headingDate && <p className={styles.dayContext}>{headingDate}</p>}
                {freshMetaLabel && (
                  <span
                    className={styles.freshMeta}
                    data-freshness={updatingFromCache ? "fresh" : freshness}
                  >
                    {freshMetaLabel}
                  </span>
                )}
              </div>
              <button
                type="button"
                className={styles.refreshButton}
                data-update={pendingUpdateBuild ? "true" : undefined}
                aria-label={pendingUpdateBuild ? "Reload for app update" : "Refresh reports and cameras"}
                title={pendingUpdateBuild ? "App update ready — tap to reload" : "Refresh reports and cameras"}
                onClick={() => {
                  if (pendingUpdateBuild) applyUpdate(pendingUpdateBuild);
                  else void refreshManually();
                }}
              >
                <RefreshCw
                  size={13}
                  className={refreshing ? styles.spinning : undefined}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
          <h1 className={styles.focusTitle}>
            {focusResort.fullName} Snow Stake &amp; Morning Report
          </h1>
          <p className={styles.focusMeta}>
            {focusResort.passLabel} · {focusResort.region} · {focusResort.corridor}
          </p>
        </header>
      ) : (
        <header className={styles.toolbar}>
          <DailyView
            key={denverDateString(checkedAt)}
            date={denverDateString(checkedAt)}
          />
          <h1 onClick={handleTitleTap}>Closed Snow</h1>
          <div className={styles.toolbarMeta}>
            <div className={styles.toolbarText}>
              {headingDate && <p className={styles.dayContext}>{headingDate}</p>}
              {freshMetaLabel && (
                <span
                  className={styles.freshMeta}
                  data-freshness={updatingFromCache ? "fresh" : freshness}
                >
                  {freshMetaLabel}
                </span>
              )}
            </div>
            <button
              type="button"
              className={styles.refreshButton}
              data-update={pendingUpdateBuild ? "true" : undefined}
              aria-label={pendingUpdateBuild ? "Reload for app update" : "Refresh reports and cameras"}
              title={pendingUpdateBuild ? "App update ready — tap to reload" : "Refresh reports and cameras"}
              onClick={() => {
                if (pendingUpdateBuild) applyUpdate(pendingUpdateBuild);
                else void refreshManually();
              }}
            >
              <RefreshCw
                size={13}
                className={refreshing ? styles.spinning : undefined}
                aria-hidden="true"
              />
            </button>
          </div>
        </header>
      )}
      {!focusResort && showAlerts && <PushAlerts />}
      {!focusResort &&
        (() => {
          const activeBrief = currentBrief(latestBrief, checkedAt) ? latestBrief : null;
          const activeForecast = currentForecast(latestForecast, checkedAt)
            ? latestForecast
            : null;
          const regionByResort = Object.keys(latestResortsMeta).length
            ? Object.fromEntries(
                Object.entries(latestResortsMeta).map(([id, meta]) => [id, meta.regionId]),
              )
            : undefined;
          const visibleRegions = visibleOutlookRegionIds({
            resortIds: resorts.entries.map((entry) => entry.resortId),
            filters,
            resortsMeta: latestResortsMeta,
            roads: latestRoads,
            pinned: new Set(pinned),
            regionByResort,
          });
          return (
            <ClankBrief
              brief={activeBrief}
              forecast={activeForecast}
              pinnedResorts={pinned}
              regionByResort={regionByResort}
              visibleRegions={visibleRegions}
              recordAction={recordAction}
            />
          );
        })()}
      {!focusResort && <RoadBanner recordAction={recordAction} roads={latestRoads} />}
      {!focusResort && reportsAvailable && (
        <div className={styles.filterBar} role="region" aria-label="Filter resorts">
          <div className={styles.filterGroup} role="group" aria-label="Pass">
            {(
              [
                ["epic", "Epic"],
                ["ikon", "Ikon"],
                ["independent", "Indie"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={styles.filterOption}
                aria-pressed={filters.passes.includes(value)}
                onClick={() => togglePass(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.filterChip}
            aria-pressed={filters.showFar}
            title="Include resorts more than two hours away in normal traffic"
            onClick={() => setShowFar(!filters.showFar)}
          >
            2h+
          </button>
          <button
            type="button"
            className={styles.filterChip}
            aria-pressed={filters.newSnowOnly}
            onClick={() => {
              recordAction("filter_change", filters.newSnowOnly ? "new-snow:off" : "new-snow:on");
              updateFilters({ newSnowOnly: !filters.newSnowOnly });
            }}
          >
            New snow
          </button>
          <label className={styles.sortWrap}>
            <span className={styles.srOnly}>Sort resorts</span>
            <select
              className={styles.sortSelect}
              aria-label="Sort resorts"
              value={filters.sortBy}
              onChange={(event) => {
                const sortBy = event.currentTarget.value as ResortFilters["sortBy"];
                recordAction("sort_change", sortBy);
                updateFilters({ sortBy });
              }}
            >
              <option value="fresh">Sort: Fresh</option>
              <option value="week">Sort: 5-day</option>
              <option value="base">Sort: Base</option>
              {latestRoads && <option value="drive">Sort: Drive</option>}
            </select>
          </label>
          {hasFilters && (
            <button
              type="button"
              className={styles.filterReset}
              onClick={resetFilters}
            >
              Reset
            </button>
          )}
        </div>
      )}
      {reportsAvailable ? (
        <ResortCards
          conditions={displayedConditions}
          morning={displayedMorning}
          current={displayedCurrent}
          now={checkedAt}
          weather={activeWeather}
          morningWeather={activeMorningWeather}
          roads={latestRoads}
          forecast={currentForecast(latestForecast, checkedAt) ? latestForecast : null}
          resortsMeta={latestResortsMeta}
          mode={mode}
          filters={filters}
          onShowAllResorts={showAllResorts}
          onShowFar={() => setShowFar(true)}
          overrides={overrides}
          onCardMode={setCardMode}
          pinnedResorts={pinned}
          onTogglePin={togglePin}
          open={open}
          recordAction={recordAction}
          single={!!focusResort}
        />
      ) : (
        <>
          <p className={styles.notice} role="status">{SNOW_REPORTS_OFFLINE}</p>
          <AvailableStakes
            morning={displayedMorning}
            current={displayedCurrent}
            now={checkedAt}
            weather={activeWeather}
            roads={latestRoads}
            resortsMeta={latestResortsMeta}
            mode={mode}
            overrides={overrides}
            onCardMode={setCardMode}
            pinnedResorts={pinned}
            onTogglePin={togglePin}
            open={open}
            recordAction={recordAction}
          />
        </>
      )}
      {focusResort && (
        <section className={styles.focusSummary} aria-label={`${focusResort.fullName} observed summary`}>
          {focusedCondition?.summary.text && (
            <p className={styles.focusSummaryText}>{focusedCondition.summary.text}</p>
          )}
          <div className={styles.focusLinks}>
            {focusedCondition?.reportUrl && (
              <a
                href={focusedCondition.reportUrl}
                onClick={() => recordAction("external_link_click", `${focusResort.id}:report`)}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.focusExtLink}
              >
                Official {focusResort.fullName} snow report ↗
              </a>
            )}
            {focusedCondition?.snowpack.data.sourceUrl && (
              <a
                href={focusedCondition.snowpack.data.sourceUrl}
                onClick={() => recordAction("external_link_click", `${focusResort.id}:snotel`)}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.focusExtLink}
              >
                NRCS SNOTEL · {focusedCondition.snowpack.data.station.name} ↗
              </a>
            )}
          </div>
          <nav className={styles.focusSiblings} aria-label="Other Colorado snow stakes">
            {SEO_RESORTS.filter((item) => item.id !== focusResort.id).map((item) => (
              <Link
                key={item.id}
                href={`/closed-snow/${item.id}`}
                onClick={() => recordAction("resort_link_click", `sibling:${item.id}`)}
                prefetch={false}
                className={styles.resortDirectoryLink}
              >
                {item.name}
              </Link>
            ))}
          </nav>
        </section>
      )}
      <SupportFooter recordAction={recordAction} shirtPrice={shirtPrice} />
      {(() => {
        const activeForecast = currentForecast(latestForecast, checkedAt)
          ? latestForecast
          : null;
        const activeBrief = currentBrief(latestBrief, checkedAt) ? latestBrief : null;
        const attribution =
          activeForecast?.attribution ??
          activeForecast?.outlook?.attribution ??
          activeBrief?.modelOutlook?.attribution ??
          null;
        return attribution ? <p className={styles.pageCredit}>{attribution}</p> : null;
      })()}
      <p className={styles.pageCredit}>
        <a
          href={CLOSED_SNOW_ORIGIN}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => recordAction("external_link_click", "api:mcp")}
          className={styles.creditLink}
        >
          API &amp; MCP
        </a>
        {" · Personal use only"}
      </p>
      <FeedbackForm recordAction={recordAction} context={{ mode, filters: filterSummary }} />
      {!focusResort && hasDistinctNow && (
        <nav className={styles.dock} aria-label="All stake cameras">
          <div className={styles.dockGroup} role="group" aria-label="Camera time view">
            <button
              type="button"
              className={styles.dockButton}
              aria-pressed={mode === "morning" && Object.keys(overrides).length === 0}
              data-active={mode === "morning" ? "true" : undefined}
              onClick={() => setGlobalMode("morning")}
            >
              Morning
            </button>
            <button
              type="button"
              className={styles.dockButton}
              aria-pressed={mode === "now" && Object.keys(overrides).length === 0}
              data-active={mode === "now" ? "true" : undefined}
              onClick={() => setGlobalMode("now")}
            >
              <span className={styles.liveDot} aria-hidden="true" />
              Now
            </button>
          </div>
        </nav>
      )}
      {selected && (
        <CameraViewer
          {...selected}
          morningCamera={findCamera(feeds.morning, selected.resortId)}
          nowCamera={findCamera(feeds.current, selected.resortId)}
          media={media}
          setMedia={setMedia}
          gauges={gauges}
          onGaugesChange={(value) => {
            setGauges(value);
            savePreferences({ gauges: value });
          }}
          onClose={() => setSelected(null)}
          restoreFocus={() => returnFocus.current?.focus()}
          recordAction={recordAction}
        />
      )}
    </main>
  );
}
