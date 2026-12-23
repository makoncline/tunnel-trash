"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Pin, Share } from "lucide-react";
import type { RecordAnalyticsAction } from "@/lib/closed-snow-analytics";
import { selectActiveOutlook, type Brief } from "@/lib/closed-snow-brief";
import { filterOutlookRegions } from "@/lib/closed-snow-filters";
import type { ForecastFeed } from "@/lib/closed-snow-forecast";
import { orderOutlookRegions } from "@/lib/closed-snow-pins";
import { buildBriefShareData, triggerShare } from "@/lib/closed-snow-share";
import styles from "./snow.module.css";

const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const trendLabel = { up: "↑ Trending up", down: "↓ Trending down", steady: "→ Steady", new: "New" };

export function ClankBrief({
  brief,
  forecast,
  pinnedResorts = [],
  regionByResort,
  visibleRegions,
  recordAction,
}: {
  brief: Brief | null;
  forecast?: ForecastFeed | null;
  pinnedResorts?: readonly string[];
  regionByResort?: Record<string, string | undefined>;
  visibleRegions?: ReadonlySet<string>;
  recordAction?: RecordAnalyticsAction;
}) {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
  }, []);

  const outlook = selectActiveOutlook(forecast?.outlook, brief?.modelOutlook);
  if (!brief && !outlook) return null;

  async function handleShare() {
    const outcome = await triggerShare(buildBriefShareData());
    if (outcome === "shared" || outcome === "copied") {
      recordAction?.("share_click", "brief");
    }
    if (outcome === "copied") {
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
    }
  }

  const shareButton = (
    <button
      type="button"
      className={styles.briefShareButton}
      data-copied={copied ? "true" : undefined}
      aria-label={copied ? "Closed Snow link copied" : "Share Closed Snow brief"}
      title={copied ? "Link copied" : "Share Closed Snow"}
      onClick={handleShare}
    >
      {copied ? (
        <>
          <Check size={12} aria-hidden="true" />
          <span>Copied</span>
        </>
      ) : (
        <Share size={13} aria-hidden="true" />
      )}
    </button>
  );
  type OutlookEvent = NonNullable<typeof outlook>["events"][number];
  const visibleEvents: Array<{
    event: OutlookEvent;
    regions: OutlookEvent["regions"] | null;
  }> = [];
  for (const event of outlook?.events ?? []) {
    if (!event.regions?.length) {
      if (visibleRegions?.size !== 0) {
        visibleEvents.push({ event, regions: null });
      }
      continue;
    }
    const regions = visibleRegions
      ? filterOutlookRegions(event.regions, visibleRegions)
      : event.regions;
    if (regions.length) {
      visibleEvents.push({ event, regions });
    }
  }
  return (
    <section className={styles.clank} aria-labelledby={brief ? "clank-heading" : "outlook-heading"}>
      {brief && (
        <>
          <div className={styles.clankHeader}>
            <h2 id="clank-heading" className={brief.headline ? styles.clankEyebrow : undefined}>
              {brief.edition === "evening" ? "Evening brief" : "Morning brief"}
            </h2>
            <div className={styles.clankMeta}>
              <time dateTime={brief.generatedAt}>{time.format(new Date(brief.generatedAt))} MT</time>
              {shareButton}
            </div>
          </div>
          {brief.headline && <p className={styles.clankHeadline}>{brief.headline}</p>}
          {brief.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </>
      )}
      {outlook && (
        <div
          className={brief ? styles.modelOutlook : styles.modelOutlookSolo}
          aria-label="7-day snow outlook"
        >
          <div className={styles.modelOutlookHeader}>
            <h3 id={brief ? undefined : "outlook-heading"}>7-day snow outlook</h3>
            {!brief && shareButton}
          </div>
          {visibleEvents.length > 0 ? (
            <ul className={styles.modelEvents}>
              {visibleEvents.map(({ event, regions }) => {
                const hasRegions = !!regions?.length;
                return (
                  <li key={event.window} className={styles.modelEvent}>
                    <div className={styles.modelEventTop}>
                      <strong className={styles.modelWindow}>{event.window}</strong>
                      {!hasRegions && (
                        <span className={styles.modelSnow}>{event.snowfall}</span>
                      )}
                      <span className={styles.modelTrend} data-trend={event.trend}>
                        {trendLabel[event.trend]}
                      </span>
                    </div>
                    {hasRegions && (
                      <p className={styles.modelRegions}>
                        {orderOutlookRegions(regions, pinnedResorts, regionByResort).map((region, index) => (
                          <span key={region.id} className={styles.modelRegionItem}>
                            {index > 0 && (
                              <span className={styles.modelRegionSep} aria-hidden="true">
                                ·
                              </span>
                            )}
                            <span
                              className={
                                region.pinned
                                  ? styles.modelRegionPinned
                                  : region.lead
                                    ? styles.modelRegionLead
                                    : undefined
                              }
                              data-pinned={region.pinned ? "true" : undefined}
                            >
                              {region.pinned && (
                                <Pin
                                  size={10}
                                  fill="currentColor"
                                  className={styles.modelRegionPinIcon}
                                  aria-hidden="true"
                                />
                              )}
                              {region.label}{" "}
                              <strong
                                className={
                                  region.pinned
                                    ? styles.modelRegionSnowPinned
                                    : region.lead
                                      ? styles.modelRegionSnowLead
                                      : styles.modelRegionSnow
                                }
                              >
                                {region.snowfall}
                              </strong>
                            </span>
                          </span>
                        ))}
                      </p>
                    )}
                    <p className={styles.modelDetail}>
                      {hasRegions && event.confidence
                        ? `${event.confidence} · ${event.trendNote}.`
                        : `${event.agreement}. ${event.trendNote}.`}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : outlook.events.length > 0 ? (
            <p className={styles.modelDetail}>
              {visibleRegions?.size === 0
                ? "Select a pass to see the 7-day regional outlook."
                : "No significant snow forecast for your selected resorts."}
            </p>
          ) : (
            <p className={styles.modelSummary}>{outlook.summary}</p>
          )}
        </div>
      )}
      <p className={styles.briefBrand} aria-hidden="true">tunnel-trash.com/closed-snow</p>
    </section>
  );
}
