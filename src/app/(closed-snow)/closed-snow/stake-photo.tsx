"use client";

import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { assetUrl } from "@/lib/closed-snow-display";
import type { Camera } from "@/lib/closed-snow";
import { cn } from "@/lib/utils";
import styles from "./stake-photo.module.css";

type Frame = Pick<Camera, "image" | "overlay" | "thumbnail" | "blurDataUrl">;
type Reference = Pick<Camera, "image" | "overlay"> & { capturedAt: string };
const referenceDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver", month: "short", day: "numeric", year: "numeric",
});

export function StakePhoto({ frame, reference, label, className, onOpen, children, loading, fetchPriority, preferThumbnail = false, unavailable = "Image unavailable" }: {
  frame: Frame;
  reference?: Reference | null;
  label: string;
  className?: string;
  onOpen?: (button: HTMLButtonElement) => void;
  children?: ReactNode;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  preferThumbnail?: boolean;
  unavailable?: string;
}) {
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null);
  const thumbnailFile = preferThumbnail ? frame.thumbnail?.file : undefined;
  const nextImageFile = thumbnailFile && failedThumbnail !== thumbnailFile
    ? thumbnailFile
    : frame.image.file;
  const nextOverlayFile = frame.overlay?.file ?? null;
  const [shown, setShown] = useState<{ imageFile: string; overlayFile: string | null }>({
    imageFile: nextImageFile,
    overlayFile: nextOverlayFile,
  });
  if (shown.imageFile === nextImageFile && shown.overlayFile !== nextOverlayFile) {
    setShown({ imageFile: nextImageFile, overlayFile: nextOverlayFile });
  }
  const [failedFile, setFailedFile] = useState<string | null>(null);
  const [loadedImageFile, setLoadedImageFile] = useState<string | null>(null);
  const [loadReference, setLoadReference] = useState(false);
  const [readyReference, setReadyReference] = useState<string | null>(null);
  const [held, setHeld] = useState(false);
  const press = useRef<{ id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const ignoreClick = useRef(false);
  const hintId = useId();
  const imageRef = useRef<HTMLImageElement>(null);
  const activeImageFile = shown.imageFile === nextImageFile ? nextImageFile : shown.imageFile;
  const activeOverlayFile =
    nextOverlayFile === null
      ? null
      : shown.imageFile === nextImageFile
        ? nextOverlayFile
        : shown.overlayFile;
  const failed = failedFile === activeImageFile;
  const imageLoaded = loadedImageFile === activeImageFile && !failed;
  const comparing = held && readyReference === reference?.image.file;

  useEffect(() => () => clearTimeout(press.current?.timer), []);

  useEffect(() => {
    const img = imageRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoadedImageFile(activeImageFile);
    }
  }, [activeImageFile]);

  useEffect(() => {
    if (shown.imageFile === nextImageFile) return;
    let cancelled = false;
    const loader = new window.Image();
    loader.crossOrigin = "anonymous";

    const commit = () => {
      if (cancelled) return;
      setShown({ imageFile: nextImageFile, overlayFile: nextOverlayFile });
      setLoadedImageFile(nextImageFile);
      setFailedFile((current) => (current === nextImageFile ? null : current));
    };

    const finishLoad = () => {
      if (typeof loader.decode === "function") {
        void loader.decode().then(commit, commit);
      } else {
        void Promise.resolve().then(commit);
      }
    };

    loader.onload = finishLoad;
    loader.onerror = () => {
      if (cancelled) return;
      if (nextImageFile === thumbnailFile) {
        setFailedThumbnail(nextImageFile);
      } else {
        setShown({ imageFile: nextImageFile, overlayFile: nextOverlayFile });
        setFailedFile(nextImageFile);
      }
    };
    const startLoad = () => {
      loader.src = assetUrl(nextImageFile);
      if (loader.complete && loader.naturalWidth > 0) {
        loader.onload = null;
        finishLoad();
      }
    };
    const photo = imageRef.current?.parentElement;
    let observer: IntersectionObserver | undefined;
    if (loading === "lazy" && photo && "IntersectionObserver" in window) {
      observer = new IntersectionObserver(([entry]) => {
        if (!entry?.isIntersecting || cancelled) return;
        observer?.disconnect();
        startLoad();
      }, { rootMargin: "300px" });
      observer.observe(photo);
    } else {
      startLoad();
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      loader.onload = null;
      loader.onerror = null;
    };
  }, [loading, nextImageFile, nextOverlayFile, shown.imageFile, thumbnailFile]);

  function stop() {
    clearTimeout(press.current?.timer);
    press.current = null;
    setHeld(false);
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    ignoreClick.current = false;
    if (!reference) return;
    setLoadReference(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      timer: setTimeout(() => {
        ignoreClick.current = true;
        setHeld(true);
      }, 400),
    };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = press.current;
    if (active?.id !== event.pointerId || ignoreClick.current) return;
    if (Math.hypot(event.clientX - active.x, event.clientY - active.y) > 12) {
      ignoreClick.current = true;
      stop();
    }
  }

  function release(event: PointerEvent<HTMLButtonElement>) {
    if (press.current?.id === event.pointerId) stop();
  }

  const image = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imageRef}
        className={styles.image}
        crossOrigin="anonymous"
        src={assetUrl(activeImageFile)}
        alt={onOpen ? "" : label}
        loading={loading}
        decoding="async"
        fetchPriority={fetchPriority ?? (loading === "eager" ? "high" : undefined)}
        draggable={false}
        onLoad={() => {
          setLoadedImageFile(activeImageFile);
          setFailedFile((current) => (current === activeImageFile ? null : current));
        }}
        onError={() => {
          if (activeImageFile === thumbnailFile) setFailedThumbnail(activeImageFile);
          else setFailedFile(activeImageFile);
        }}
      />
      {!failed && activeOverlayFile && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.guide}
          data-ready={imageLoaded ? "true" : undefined}
          crossOrigin="anonymous"
          src={assetUrl(activeOverlayFile)}
          loading={loading}
          decoding="async"
          fetchPriority={fetchPriority ?? (loading === "eager" ? "high" : undefined)}
          alt=""
          draggable={false}
        />
      )}
      {failed && <span className={styles.error} role="status">{unavailable}</span>}
      {children}
      {reference && loadReference && (
        <span className={styles.reference} hidden={!comparing}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.referenceImage} crossOrigin="anonymous" src={assetUrl(reference.image.file)} alt="" draggable={false}
            onLoad={() => setReadyReference(reference.image.file)} />
          {reference.overlay && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={styles.guide} data-ready={comparing ? "true" : undefined} crossOrigin="anonymous" src={assetUrl(reference.overlay.file)} alt="" draggable={false} />
          )}
          <span className={styles.referenceLabel}>Clear reference · {referenceDate.format(new Date(reference.capturedAt))}</span>
        </span>
      )}
    </>
  );

  const blurStyle =
    preferThumbnail && !failed && frame.blurDataUrl
      ? { backgroundImage: `url("${frame.blurDataUrl}")` }
      : undefined;

  if (!onOpen && !reference) {
    return (
      <div className={cn(styles.photo, blurStyle && styles.hasBlur, className)} style={blurStyle}>
        {image}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={cn(styles.photo, styles.interactive, blurStyle && styles.hasBlur, className)}
      style={blurStyle}
      data-comparing={comparing ? "true" : undefined}
      aria-label={label}
      aria-describedby={reference ? hintId : undefined}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onBlur={stop}
      onContextMenu={reference ? (event) => event.preventDefault() : undefined}
      onClick={(event) => {
        if (event.detail !== 0 && ignoreClick.current) return;
        onOpen?.(event.currentTarget);
      }}
      onKeyDown={(event) => {
        if (onOpen || !reference || event.key !== " ") return;
        event.preventDefault();
        if (!event.repeat) {
          setLoadReference(true);
          setHeld(true);
        }
      }}
      onKeyUp={(event) => {
        if (onOpen || !reference || event.key !== " ") return;
        event.preventDefault();
        stop();
      }}
    >
      {image}
      {reference && <span id={hintId} hidden>{onOpen ? "Press and hold for the clear reference." : "Press and hold, or hold Space, for the clear reference."}</span>}
    </button>
  );
}
