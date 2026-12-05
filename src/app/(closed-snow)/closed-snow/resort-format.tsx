import {
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Minus,
} from "lucide-react";
import type { Depth, ResortConditions } from "@/lib/closed-snow";
import type { DriveTrendLevel } from "@/lib/closed-snow-road-display";
import styles from "./resort-cards.module.css";

const RESORT_DESTINATIONS: Record<string, string> = {
  vail: "Vail Ski Resort, Vail, CO",
  "beaver-creek": "Beaver Creek Resort, Avon, CO",
  breckenridge: "Breckenridge Ski Resort, Breckenridge, CO",
  keystone: "Keystone Resort, Keystone, CO",
  copper: "Copper Mountain Resort, Frisco, CO",
  "arapahoe-basin": "Arapahoe Basin Ski Area, Dillon, CO",
  loveland: "Loveland Ski Area, Georgetown, CO",
  "winter-park": "Winter Park Resort, Winter Park, CO",
  eldora: "Eldora Mountain Resort, Nederland, CO",
  steamboat: "Steamboat Ski Resort, Steamboat Springs, CO",
  monarch: "Monarch Mountain, Salida, CO",
};

export function appleMapsUrl(resortId: string, name: string, mapsQuery?: string): string {
  const destination = mapsQuery ?? RESORT_DESTINATIONS[resortId] ?? `${name} Ski Resort, CO`;
  return `https://maps.apple.com/?daddr=${encodeURIComponent(destination)}&dirflg=d`;
}
export function googleMapsUrl(resortId: string, name: string, mapsQuery?: string): string {
  const destination = mapsQuery ?? RESORT_DESTINATIONS[resortId] ?? `${name} Ski Resort, CO`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
}

export const zone = "America/Denver";
const longFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: zone,
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});
const partsFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: zone,
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const dateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
export const stamp = (at: string | null) =>
  at ? longFormat.format(new Date(at)) : "Time not supplied";
export const longDate = (date: string) =>
  dateFormat.format(new Date(`${date}T12:00:00Z`));
const round = (n: number) => Number(n.toFixed(1)).toString();
export const inches = (value: Depth | null) =>
  !value
    ? "—"
    : `${round(value.min)}${value.min === value.max ? "" : `–${round(value.max)}`}″`;
export const missingInches = (value: Depth | null) =>
  value ? inches(value) : "— (missing)";
export const captionNames: Record<string, string> = {
  "before-clearing": "Before clear",
  "at-opening": "Opening",
  "so-far": "Overnight",
  manual: "Morning",
};

function parts(at: string) {
  return Object.fromEntries(
    partsFormat
      .formatToParts(new Date(at))
      .map((part) => [part.type, part.value]),
  );
}
export function shortStamp(at: string, now: number) {
  const p = parts(at);
  const date =
    now - Date.parse(at) < 6 * 86_400_000 ? p.weekday : `${p.month} ${p.day}`;
  return `${date} ${p.hour}:${p.minute}${p.dayPeriod === "AM" ? "a" : "p"}`;
}
export function clockTime(at: string) {
  const p = parts(at);
  return `${p.hour}:${p.minute}${p.dayPeriod === "AM" ? "a" : "p"}`;
}
export function DriveTrendIcon({
  level,
  size = 12,
}: {
  level: DriveTrendLevel;
  size?: number;
}) {
  const toneClass =
    level === "rising-fast"
      ? styles.trendRisingFast
      : level === "rising"
        ? styles.trendRising
        : level === "steady"
          ? styles.trendSteady
          : styles.trendFalling;
  const className = `${styles.driveTrend} ${toneClass}`;
  switch (level) {
    case "rising-fast":
      return (
        <ChevronsUp size={size} className={className} aria-hidden="true" />
      );
    case "rising":
      return <ChevronUp size={size} className={className} aria-hidden="true" />;
    case "steady":
      return <Minus size={size - 1} className={className} aria-hidden="true" />;
    case "falling":
      return (
        <ChevronDown size={size} className={className} aria-hidden="true" />
      );
    case "falling-fast":
      return (
        <ChevronsDown size={size} className={className} aria-hidden="true" />
      );
  }
}

export function statusPageUrl(resort: ResortConditions): string {
  const source = resort.operatingStatus.source;
  if (source && !/\/api\//i.test(source)) return source;
  return resort.reportUrl;
}
export const basisNames = {
  "before-clearing": "Before clearing",
  "at-opening": "At opening",
  "so-far": "Overnight so far",
  manual: "Selected by you",
};
