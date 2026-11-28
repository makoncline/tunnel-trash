import type { Camera, Clip } from "./closed-snow";
import type { CameraMode } from "./closed-snow-preferences";

export const clipNames: Record<Clip["kind"], string> = {
  "close-to-open": "Since close",
  "until-opening": "Since close",
  today: "Today",
  "until-clearing": "Pre-clear",
  "last-24h": "24h",
  "last-48h": "48h",
  "last-72h": "72h",
};
const clipOrder = Object.keys(clipNames) as Clip["kind"][];
type CameraClip = { clip: Clip; source: Camera };

export function listCameraClips(
  morning: Camera | null,
  current: Camera | null,
) {
  const clips: CameraClip[] = [];
  for (const kind of clipOrder) {
    for (const source of [morning, current]) {
      const clip = source?.clips.find((item) => item.kind === kind);
      if (source && clip) {
        clips.push({ clip, source });
        break;
      }
    }
  }
  return clips;
}

export function pickDefaultClip(
  clips: readonly CameraClip[],
  mode: CameraMode,
) {
  if (mode === "now") {
    const today = clips.find(({ clip }) => clip.kind === "today");
    if (today) return today;
  }
  return clips.find(({ clip }) => clip.kind !== "today") ?? clips[0] ?? null;
}
