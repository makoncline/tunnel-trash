"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { assetUrl } from "@/lib/closed-snow-display";
import { loadTimeline, type Camera, type Clip, type ClipTimeline } from "@/lib/closed-snow";
import styles from "./snow.module.css";

const format = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short",
});

export function Timelapse({ clip, camera, overlay, onPlay }: {
  clip: Clip; camera: Camera; overlay: Camera["overlay"]; onPlay: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [timeline, setTimeline] = useState<ClipTimeline | null>(null);
  const timelineRef = useRef<ClipTimeline | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [framePainted, setFramePainted] = useState(false);
  const [failed, setFailed] = useState(false);
  const posterFile = camera.thumbnail?.file ?? camera.image.file;

  useEffect(() => {
    let cancelled = false;
    timelineRef.current = null;
    loadTimeline(clip.timeline.file).then(data => {
      if (!cancelled) {
        timelineRef.current = data;
        setTimeline(data);
      }
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [clip.timeline.file]);

  useEffect(() => {
    const player = video.current;
    if (!player || failed) return;
    if (player.readyState >= 2) setReady(true);
    let callback = 0;
    const hasRvfc = typeof player.requestVideoFrameCallback === "function";
    if (hasRvfc) {
      // The decoded frame time is authoritative, including after a seek or loop.
      const update = (_now: number, metadata: VideoFrameCallbackMetadata) => {
        setFramePainted(true);
        const activeTimeline = timelineRef.current;
        if (activeTimeline) {
          setIndex(Math.min(activeTimeline.frames.length - 1, Math.floor(metadata.mediaTime * activeTimeline.fps + 0.0001)));
        }
        callback = player.requestVideoFrameCallback(update);
      };
      callback = player.requestVideoFrameCallback(update);
    }
    if ((ready || player.readyState >= 2) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      void player.play().catch(() => { /* The Play button handles browser autoplay rules. */ });
    }
    return () => {
      if (callback && hasRvfc) player.cancelVideoFrameCallback(callback);
      player.pause();
    };
  }, [ready, failed]);

  function seek(next: number) {
    const player = video.current;
    if (!player || !timeline) return;
    player.pause();
    player.currentTime = (next + 0.5) / timeline.fps;
  }
  function toggle() {
    const player = video.current;
    if (!player) return;
    if (player.paused) {
      onPlay();
      void player.play().catch(() => setFailed(true));
    } else player.pause();
  }
  const frame = timeline?.frames[index];
  const stamp = !framePainted
    ? "Loading timelapse…"
    : frame
      ? `${frame.timeBasis === "unknown" ? "Fetched " : ""}${format.format(new Date(frame.capturedAt))}`
      : "Loading frame times…";
  const enabled = !!timeline && ready && !failed;

  return <>
    <div className={styles.media}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.videoPoster} crossOrigin="anonymous" src={assetUrl(posterFile)} alt="" aria-hidden="true" />
      <video
        ref={video}
        className={styles.timelapseVideo}
        data-ready={framePainted ? "true" : undefined}
        src={assetUrl(clip.asset.file)}
        preload="auto"
        muted
        loop
        playsInline
        aria-label={`${camera.name} timelapse`}
        onLoadedData={() => {
          setReady(true);
          if (typeof video.current?.requestVideoFrameCallback !== "function") setFramePainted(true);
        }}
        onPlay={() => {
          setPlaying(true);
          if (typeof video.current?.requestVideoFrameCallback !== "function") setFramePainted(true);
        }}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      {overlay && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.guide} crossOrigin="anonymous" src={assetUrl(overlay.file)} alt="" aria-hidden="true" />
      )}
    </div>
    {failed ? <p className={styles.notice} role="status">Timelapse unavailable. Select Image or reopen this camera.</p> :
      <div className={styles.playback}>
        <div className={styles.transport}>
          <Button variant="outline" onClick={() => seek(index - 1)} disabled={!enabled || index === 0} aria-label="Previous frame" title="Previous frame"><ChevronLeft aria-hidden="true" /></Button>
          <Button variant="outline" onClick={toggle} disabled={!enabled} aria-label={playing ? "Pause timelapse" : "Play timelapse"} title={playing ? "Pause" : "Play"}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</Button>
          <Button variant="outline" onClick={() => seek(index + 1)} disabled={!enabled || index === (timeline?.frames.length ?? 0) - 1} aria-label="Next frame" title="Next frame"><ChevronRight aria-hidden="true" /></Button>
          <time dateTime={frame?.capturedAt}>{stamp}</time>
        </div>
        <input type="range" min={0} max={(timeline?.frames.length ?? 1) - 1} step={1} value={index} disabled={!enabled}
          aria-label="Timelapse frame" aria-valuetext={stamp} onChange={event => seek(Number(event.target.value))} />
      </div>}
  </>;
}
