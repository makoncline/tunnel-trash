import { Pin } from "lucide-react";
import type { Brief } from "@/lib/closed-snow-brief";
import type { ForecastFeed } from "@/lib/closed-snow-forecast";
import { orderOutlookRegions } from "@/lib/closed-snow-pins";
import styles from "./snow.module.css";

const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" });
const passes = { epic: "Epic", ikon: "Ikon" };
const trendLabel = { up: "↑ Trending up", down: "↓ Trending down", steady: "→ Steady", new: "New" };

export function ClankBrief({
  brief,
  forecast,
  pinnedResorts = [],
  regionByResort,
}: {
  brief: Brief | null;
  forecast?: ForecastFeed | null;
  pinnedResorts?: readonly string[];
  regionByResort?: Record<string, string | undefined>;
}) {
  const forecastOutlook = forecast?.outlook ?? null;
  const briefOutlook = brief?.modelOutlook ?? null;
  const outlook =
    forecastOutlook && briefOutlook
      ? Date.parse(forecastOutlook.initializedAt) >= Date.parse(briefOutlook.initializedAt)
        ? forecastOutlook
        : briefOutlook
      : forecastOutlook ?? briefOutlook;
  if (!brief && !outlook) return null;
  return (
    <section className={styles.clank} aria-labelledby={brief ? "clank-heading" : "outlook-heading"}>
      {brief && (
        <>
          <div className={styles.clankHeader}>
            <h2 id="clank-heading">{brief.edition === "evening" ? "Evening brief" : "Morning brief"}</h2>
            <time dateTime={brief.generatedAt}>{time.format(new Date(brief.generatedAt))} MT</time>
          </div>
          {brief.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {brief.picks.length > 0 && (
            <ul className={styles.clankPicks}>
              {brief.picks.map((pick) => (
                <li key={`${pick.date}-${pick.kind}-${pick.scope}`}>
                  <strong>
                    {pick.kind === "watch" || brief.edition === "evening"
                      ? `${weekday.format(new Date(`${pick.date}T00:00Z`))} ${pick.kind}`
                      : "Today’s pick"}
                    {pick.pass ? ` · ${passes[pick.pass]}` : ""}: {pick.resortName}.
                  </strong>{" "}{pick.reason}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {outlook && (
        <div
          className={brief ? styles.modelOutlook : styles.modelOutlookSolo}
          aria-label="7-day snow outlook"
        >
          <div className={styles.modelOutlookHeader}>
            <h3 id={brief ? undefined : "outlook-heading"}>7-day snow outlook</h3>
          </div>
          {outlook.events.length > 0 ? (
            <ul className={styles.modelEvents}>
              {outlook.events.map((event) => {
                const hasRegions = !!event.regions?.length;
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
                        {orderOutlookRegions(event.regions!, pinnedResorts, regionByResort).map((region, index) => (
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
          ) : (
            <p className={styles.modelSummary}>{outlook.summary}</p>
          )}
        </div>
      )}
    </section>
  );
}
