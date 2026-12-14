"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronRight, MapPin, Check } from "lucide-react";
import {
  resortViews,
  resortViewForDate,
  type ResortView,
} from "@/lib/resort-views";
import { SnowDialog } from "./snow-dialog";

function Panorama({
  view,
  hero = false,
}: {
  view: ResortView;
  hero?: boolean;
}) {
  return (
    <Image
      alt={hero ? "" : view.description}
      src={"/resort-art/" + view.id + ".svg"}
      width={1800}
      height={246}
      loading={hero ? "eager" : "lazy"}
      fetchPriority={hero ? "high" : "auto"}
      draggable={false}
      unoptimized
      className="resort-panorama"
    />
  );
}

export function DailyView({ date }: { date: string }) {
  const today = resortViewForDate(date);
  const [current, setCurrent] = useState<ResortView>(today);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const start = resortViews.indexOf(today);
  const ordered = [...resortViews.slice(start), ...resortViews.slice(0, start)];

  return (
    <>
      <button
        type="button"
        className="daily-view"
        ref={opener}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={
          current.name +
          ", " +
          current.scene +
          ". View all resort illustrations"
        }
      >
        <Panorama view={current} hero />
        <span className="view-caption">
          <MapPin size={13} strokeWidth={2.2} aria-hidden="true" />
          <b>{current.name}</b>
          <span className="separator">·</span>
          {current.scene}
          <ChevronRight size={14} aria-hidden="true" />
        </span>
      </button>
      {open && (
        <SnowDialog
          title="Resort views"
          description="A new scene each day. Tap one to preview it."
          className="views-dialog"
          onClose={() => setOpen(false)}
          restoreFocus={() => opener.current?.focus({ preventScroll: true })}
        >
          <div className="views-list">
            {ordered.map((view) => (
              <button
                type="button"
                key={view.id}
                aria-pressed={view.id === current.id}
                onClick={() => {
                  setCurrent(view);
                  setOpen(false);
                }}
              >
                <Panorama view={view} />
                <span className="view-label">
                  <b>{view.name}</b> <span>{view.scene}</span>
                  {view === today && <span className="today-label">Today</span>}
                  {view === current && <Check size={17} aria-hidden="true" />}
                </span>
              </button>
            ))}
          </div>
        </SnowDialog>
      )}
    </>
  );
}
