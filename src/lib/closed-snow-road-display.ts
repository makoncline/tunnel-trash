import type {
  ResortRoadEntry,
  ResortRoadState,
  RoadAlert,
  RoadsFeed,
} from "./closed-snow-roads.ts";

export function isFarResort(resortId: string, roads?: RoadsFeed | null): boolean {
  const baseline = roads?.resorts.find((entry) => entry.resortId === resortId)
    ?.drive?.baselineSeconds;
  return baseline == null
    ? resortId === "steamboat" || resortId === "monarch"
    : baseline > 120 * 60;
}

export type DriveTrendLevel =
  | "falling-fast"
  | "falling"
  | "steady"
  | "rising"
  | "rising-fast";

export function driveTrendLevel(trend30mSeconds: number | null): DriveTrendLevel | null {
  if (trend30mSeconds === null) return null;
  if (trend30mSeconds >= 900) return "rising-fast";
  if (trend30mSeconds >= 300) return "rising";
  if (trend30mSeconds <= -900) return "falling-fast";
  if (trend30mSeconds <= -300) return "falling";
  return "steady";
}

export function driveTrendLabel(level: DriveTrendLevel): string {
  return {
    "falling-fast": "Decreasing quickly",
    falling: "Decreasing",
    steady: "Steady",
    rising: "Increasing",
    "rising-fast": "Increasing quickly",
  }[level];
}

export function cleanSurfaceCondition(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^\d+[a-z]?(?:-\d+[a-z]?)*(?:\s*-\s*|\s+)/i, "")
    .trim();
  if (!cleaned) return raw.trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function shortAlertLocation(summary: string | null): string | null {
  if (!summary) return null;
  const firstSentence = summary.split(/\.(?:\s|$)/)[0]?.trim() ?? "";
  if (!firstSentence) return null;
  const compact = firstSentence
    .replace(/\s+from Mile Point\s+[\d.]+\s+to Mile Point\s+[\d.]+$/i, "")
    .replace(/\s+at Mile Point\s+[\d.]+$/i, "")
    .trim();
  return compact.length > 0 && compact.length <= 120 ? compact : null;
}

export function formatDriveMinutes(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function formatDelayMinutes(delaySeconds: number): string | null {
  const minutes = Math.round(delaySeconds / 60);
  return minutes >= 5 ? `+${minutes}m` : null;
}

export function surfaceLabel(surface: ResortRoadState["surface"]): string | null {
  return {
    dry: "Dry",
    wet: "Wet",
    slush: "Slush",
    snow: "Snow-packed",
    icy: "Icy",
    closed: "Closed",
    unknown: null,
  }[surface];
}

export function isPassengerChainLaw(alert: RoadAlert): boolean {
  if (alert.kind !== "chain-law") return false;
  return !/\bcode\s*18\b|\bcommercial\b/i.test(`${alert.title} ${alert.summary ?? ""}`);
}

export function isMajorRoadAlert(alert: RoadAlert): boolean {
  return (
    alert.kind === "closure" ||
    alert.kind === "incident" ||
    isPassengerChainLaw(alert)
  );
}

export function driveSeverity(
  entry: ResortRoadEntry | null | undefined,
): "normal" | "warn" | "severe" {
  if (!entry) return "normal";
  if (entry.road.closed) return "severe";
  const delayMin = entry.drive ? Math.round(entry.drive.delaySeconds / 60) : 0;
  if (delayMin >= 30) return "severe";
  if (delayMin >= 15 || entry.road.alerts.some(isMajorRoadAlert)) {
    return "warn";
  }
  return "normal";
}
