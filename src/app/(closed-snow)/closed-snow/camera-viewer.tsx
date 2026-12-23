"use client";

import { useEffect, useRef, useState } from "react";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { Check, Share } from "lucide-react";
import { isSameCapture } from "@/lib/closed-snow-display";
import { preloadClip, type Camera, type Clip } from "@/lib/closed-snow";
import type { RecordAnalyticsAction } from "@/lib/closed-snow-analytics";
import { clipNames, listCameraClips } from "@/lib/closed-snow-cameras";
import { buildResortShareData, triggerShare } from "@/lib/closed-snow-share";
import type { CameraMode, Preferences } from "@/lib/closed-snow-preferences";
import { SnowDialog } from "./snow-dialog";
import { StakePhoto } from "./stake-photo";
import { Timelapse } from "./timelapse";
import styles from "./snow.module.css";

const format = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const stamp = (at: string) => format.format(new Date(at));
const timestamp = (camera: { capturedAt: string; timeBasis: string }) =>
  `${camera.timeBasis === "unknown" ? "Fetched " : ""}${stamp(camera.capturedAt)}`;
const morningButtonNames: Record<string, string> = {
  "before-clearing": "Before clear",
  "at-opening": "Opening",
  "so-far": "Overnight",
  manual: "Morning",
};

function selectionLabel(camera: Camera, isNow: boolean) {
  if (isNow) return camera.stale ? "Saved live image" : "Latest camera capture";
  if (camera.morning?.basis === "unavailable")
    return "Pre-open image unavailable";
  const clearing = camera.details.clearing;
  if (clearing.status === "observed" && clearing.from && clearing.to)
    return `Cleared ${stamp(clearing.from)}–${stamp(clearing.to)}${clearing.timeBasis === "fetch" ? " · fetch times" : ""}`;
  if (clearing.status === "no-snow") return "No snow";
  if (clearing.status === "not-observed") return "No clearing observed";
  if (clearing.status === "uncertain") return "Clearing uncertain";
  if (camera.morning)
    return {
      "before-clearing": "Before clearing",
      "at-opening": "At opening",
      "so-far": "Overnight so far",
      unavailable: "Pre-open image unavailable",
      manual: "Selected by you",
    }[camera.morning.basis];
  return camera.stale ? "Saved image" : "Latest";
}

function CameraMedia({
  camera,
  activeClip,
  onPlay,
  clear = false,
  gauges = "back",
}: {
  camera: Camera;
  activeClip: { clip: Clip; source: Camera } | null;
  onPlay: (kind: Clip["kind"]) => void;
  clear?: boolean;
  gauges?: Preferences["gauges"];
}) {
  const shown =
    clear && camera.clearedReference ? camera.clearedReference : camera;
  const overlay =
    gauges === "off"
      ? null
      : gauges === "diagonal"
        ? (shown.diagonalOverlay ?? shown.overlay)
        : shown.overlay;
  if (activeClip) {
    const clipOverlay =
      gauges === "off"
        ? null
        : gauges === "diagonal"
          ? (activeClip.source.diagonalOverlay ?? activeClip.source.overlay)
          : activeClip.source.overlay;
    return (
      <Timelapse
        clip={activeClip.clip}
        camera={activeClip.source}
        overlay={clipOverlay}
        onPlay={() => onPlay(activeClip.clip.kind)}
      />
    );
  }
  const reference = clear ? null : camera.clearedReference;
  const refOverlay = reference
    ? gauges === "off"
      ? null
      : gauges === "diagonal"
        ? (reference.diagonalOverlay ?? reference.overlay)
        : reference.overlay
    : null;
  return (
    <div className={styles.media}>
      <StakePhoto
        className={styles.still}
        frame={{ image: shown.image, overlay }}
        reference={reference && { ...reference, overlay: refOverlay }}
        label={`${camera.name}${clear ? " clear platform reference" : " snow stake"}`}
        unavailable="Media unavailable. Select another view or reopen this camera."
      />
    </div>
  );
}

export function CameraViewer({
  resortId,
  name,
  morningCamera,
  nowCamera,
  media,
  setMedia,
  gauges,
  onGaugesChange,
  onClose,
  restoreFocus,
  recordAction,
}: {
  resortId: string;
  name: string;
  morningCamera: Camera | null;
  nowCamera: Camera | null;
  media: string;
  setMedia: (media: string) => void;
  gauges: Preferences["gauges"];
  onGaugesChange: (gauges: Preferences["gauges"]) => void;
  onClose: () => void;
  restoreFocus: () => void;
  recordAction: RecordAnalyticsAction;
}) {
  const usableMorning =
    morningCamera && morningCamera.morning?.basis !== "unavailable"
      ? morningCamera
      : null;
  const distinctDialogNow =
    !!nowCamera && (!usableMorning || !isSameCapture(usableMorning, nowCamera));
  const allClips = listCameraClips(usableMorning, nowCamera);
  const activeClip = allClips.find((item) => item.clip.kind === media) ?? null;
  const clear = media === "clear";
  const showingNow = media === "now" && !!nowCamera && distinctDialogNow;
  const activeCamera = showingNow ? nowCamera : (usableMorning ?? nowCamera);
  const shown =
    clear && activeCamera?.clearedReference
      ? activeCamera.clearedReference
      : activeCamera;
  const morningLabel =
    (usableMorning?.morning
      ? morningButtonNames[usableMorning.morning.basis]
      : undefined) ?? "Morning";

  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
  }, []);

  if (!activeCamera) return null;

  function selectCameraMode(next: CameraMode) {
    recordAction("mode_switch", `modal:${next}`);
    setMedia(next);
  }

  async function handleShare() {
    const outcome = await triggerShare(buildResortShareData({ resortId, name }));
    if (outcome === "shared" || outcome === "copied") {
      recordAction("share_click", `${resortId}:viewer`);
    }
    if (outcome === "copied") {
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <SnowDialog
      onClose={onClose}
      restoreFocus={restoreFocus}
      title={name}
      description={
        <>
          {clear
            ? "Clear reference · "
            : activeClip
              ? "Timelapse · "
              : showingNow
                ? "Now · "
                : `${morningLabel} · `}
          {activeClip
            ? clipNames[activeClip.clip.kind]
            : shown && timestamp(shown)}
        </>
      }
    >
      <div className={styles.viewerBody}>
        <CameraMedia
          key={`${activeCamera.cameraId}-${media}`}
          camera={activeCamera}
          activeClip={activeClip}
          onPlay={(kind) => recordAction("clip_play", `${resortId}:${kind}`)}
          clear={clear}
          gauges={gauges}
        />
        <div className={styles.viewerFooter}>
          <div className={styles.controls}>
            {usableMorning && (
              <button
                type="button"
                aria-pressed={media === "morning"}
                onClick={() => selectCameraMode("morning")}
              >
                {morningLabel}
              </button>
            )}
            {nowCamera && (!usableMorning || distinctDialogNow) && (
              <button
                type="button"
                aria-pressed={media === "now"}
                onClick={() => selectCameraMode("now")}
              >
                Now
              </button>
            )}
            {activeCamera.clearedReference && (
              <button
                type="button"
                aria-pressed={clear}
                onClick={() => {
                  recordAction("camera_control", `${resortId}:${clear ? "clear_off" : "clear_on"}`);
                  setMedia(
                    clear ? (usableMorning ? "morning" : "now") : "clear",
                  );
                }}
              >
                Clear stake
              </button>
            )}
            <button
              type="button"
              className={styles.viewerShareButton}
              data-copied={copied ? "true" : undefined}
              aria-label={copied ? `${name} link copied` : `Share ${name} snow stake`}
              onClick={handleShare}
            >
              {copied ? (
                <>
                  <Check size={14} aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Share size={14} aria-hidden="true" />
                  <span>Share</span>
                </>
              )}
            </button>
          </div>
          {allClips.length > 0 && (
            <div
              className={styles.clipControls}
              role="group"
              aria-label="Timelapse range"
            >
              <span className={styles.clipRowLabel}>Timelapse</span>
              {allClips.map(({ clip }) => (
                <button
                  type="button"
                  key={clip.kind}
                  className={styles.clipChoice}
                  aria-pressed={media === clip.kind}
                  onPointerEnter={() => preloadClip(clip)}
                  onTouchStart={() => preloadClip(clip)}
                  onFocus={() => preloadClip(clip)}
                  onClick={() => {
                    if (media !== clip.kind) {
                      recordAction("clip_play", `${resortId}:${clip.kind}`);
                    }
                    setMedia(clip.kind);
                  }}
                >
                  {clipNames[clip.kind]}
                </button>
              ))}
            </div>
          )}
          {(shown?.overlay ?? shown?.diagonalOverlay) && (
            <ToggleGroup.Root
              type="single"
              value={gauges}
              onValueChange={(value) => {
                if (
                  value === "back" ||
                  value === "diagonal" ||
                  value === "off"
                ) {
                  onGaugesChange(value);
                }
              }}
              className={styles.mode}
              aria-label="Gauge placement"
            >
              <ToggleGroup.Item value="back">Back gauges</ToggleGroup.Item>
              {shown?.diagonalOverlay && (
                <ToggleGroup.Item value="diagonal">
                  Diagonal gauges
                </ToggleGroup.Item>
              )}
              <ToggleGroup.Item value="off">No guides</ToggleGroup.Item>
            </ToggleGroup.Root>
          )}
          <p className={styles.detailNote}>
            {clear
              ? "Saved clear platform for comparison. This is not today’s clearing result."
              : activeClip
                ? `${stamp(activeClip.clip.from)} – ${stamp(activeClip.clip.to)}${activeClip.clip.complete ? "" : ` · Partial coverage; largest gap ${Math.round(activeClip.clip.maxGapMinutes)} min`}`
                : `${selectionLabel(activeCamera, showingNow)}${activeCamera.clearedReference ? " · Hold photo for clear" : ""}`}
          </p>
        </div>
      </div>
    </SnowDialog>
  );
}
