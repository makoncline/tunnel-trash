import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  assetUrl,
  freshLabelOf,
  freshSnowOf,
  isSameCapture,
  loadConditions,
  loadFeed,
  openTrailPercent,
  reportOf,
} from "@/lib/closed-snow";
import { loadRoads } from "@/lib/closed-snow-roads";
import {
  SEO_RESORTS,
  closedSnowResortJsonLd,
  closedSnowResortSeoMeta,
  findSeoResort,
  formatDepthPlain,
  formatDrivePlain,
  passDisplayLabel,
} from "@/lib/closed-snow-seo";
import styles from "./resort-page.module.css";

export const revalidate = 60;

export const viewport: Viewport = {
  themeColor: "#111516",
  colorScheme: "dark",
  viewportFit: "cover",
};

const denverDateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const denverShortDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  weekday: "short",
  month: "short",
  day: "numeric",
});

function formatDenverTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return `${denverDateTime.format(new Date(ms))} MT`;
}

function formatHistoryDate(dateStr: string): string {
  const ms = Date.parse(`${dateStr}T12:00:00Z`);
  if (!Number.isFinite(ms)) return dateStr;
  return denverShortDate.format(new Date(ms));
}

function morningBasisLabel(basis: string | undefined): string {
  switch (basis) {
    case "before-clearing":
      return "Pre-clear morning stake";
    case "at-opening":
      return "At-opening morning stake";
    case "so-far":
      return "Overnight so far";
    case "manual":
      return "Selected morning stake";
    default:
      return "Morning snow stake";
  }
}

export function generateStaticParams() {
  return SEO_RESORTS.map((resort) => ({ resort: resort.id }));
}

type PageProps = {
  params: Promise<{ resort: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { resort: resortId } = await params;
  const resort = findSeoResort(resortId);
  if (!resort) return {};

  const isr = { revalidate: 60 };
  const [morning, conditions, roads] = await Promise.all([
    loadFeed("morning", fetch, isr),
    loadConditions(fetch, Date.now, isr),
    loadRoads(fetch, isr),
  ]);

  const condition =
    conditions.entries.find((entry) => entry.resortId === resort.id) ?? null;
  const morningCamera =
    morning.entries.find(
      (entry) => entry.cameraId === resort.id || entry.stakeId === resort.id,
    ) ?? null;
  const road =
    roads?.resorts.find((entry) => entry.resortId === resort.id) ?? null;

  const meta = closedSnowResortSeoMeta({
    resort,
    condition,
    morningCamera,
    road,
  });

  return {
    metadataBase: new URL("https://www.tunnel-trash.com"),
    title: meta.title,
    description: meta.description,
    alternates: {
      canonical: meta.canonical,
    },
    openGraph: {
      title: meta.title,
      description: meta.description,
      url: meta.canonical,
      siteName: "Tunnel Trash",
      type: "website",
      images: [
        {
          url: meta.imageUrl,
          alt: meta.imageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: meta.title,
      description: meta.description,
      images: [meta.imageUrl],
    },
  };
}

export default async function ResortSnowStakePage({ params }: PageProps) {
  const { resort: resortId } = await params;
  const resort = findSeoResort(resortId);
  if (!resort) notFound();

  const isr = { revalidate: 60 };
  const [morning, current, conditions, roads] = await Promise.all([
    loadFeed("morning", fetch, isr),
    loadFeed("current", fetch, isr),
    loadConditions(fetch, Date.now, isr),
    loadRoads(fetch, isr),
  ]);

  const condition =
    conditions.entries.find((entry) => entry.resortId === resort.id) ?? null;
  const morningCamera =
    morning.entries.find(
      (entry) => entry.cameraId === resort.id || entry.stakeId === resort.id,
    ) ?? null;
  const currentCamera =
    current.entries.find(
      (entry) => entry.cameraId === resort.id || entry.stakeId === resort.id,
    ) ?? null;
  const road =
    roads?.resorts.find((entry) => entry.resortId === resort.id) ?? null;

  const report = condition ? reportOf(condition) : null;
  const fresh = condition ? freshSnowOf(condition) : null;
  const freshLabel = condition ? freshLabelOf(condition) : "24 hr";
  const prev5 = condition?.periods.find((p) => p.label === "Prev 5") ?? null;
  const isCurrentReport = condition?.report.status === "current";
  const reportTime = formatDenverTime(report?.reportedAt);
  const primaryCamera = morningCamera ?? currentCamera;
  const showNowComparison =
    currentCamera !== null &&
    morningCamera !== null &&
    !isSameCapture(currentCamera, morningCamera);
  const clearReference = primaryCamera?.clearedReference ?? null;

  const lifts = condition?.operatingStatus.lifts;
  const trails = condition?.operatingStatus.trails;
  const statusValue = condition?.operatingStatus.value ?? "unknown";
  const openPct = statusValue === "open" ? openTrailPercent(trails) : null;
  const statusLabel =
    statusValue === "open"
      ? openPct !== null
        ? `${openPct}% Open`
        : "Open"
      : statusValue === "closed"
        ? "Closed"
        : "Status pending";
  const terrainDetail = [
    lifts ? `${lifts.open}/${lifts.total} lifts` : null,
    trails ? `${trails.open}/${trails.total} trails` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const snowpack = condition?.snowpack.data ?? null;
  const swePct =
    condition?.snowpack.freshness.normal === "current" &&
    snowpack?.percentOfNormal !== null &&
    snowpack?.percentOfNormal !== undefined
      ? `${Math.round(snowpack.percentOfNormal)}%`
      : null;

  const driveTime = formatDrivePlain(road?.drive?.travelSeconds);
  const delayMin =
    road?.drive && road.drive.delaySeconds >= 300
      ? `+${Math.round(road.drive.delaySeconds / 60)}m delay`
      : null;

  const jsonLd = closedSnowResortJsonLd({
    resort,
    condition,
    morningCamera: primaryCamera,
  });

  const siblings = SEO_RESORTS.filter((item) => item.id !== resort.id);

  return (
    <main className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <div className={styles.topBar}>
        <Link href="/closed-snow" className={styles.backLink}>
          ← All 11 Colorado stakes
        </Link>
        <span className={styles.passBadge}>
          {passDisplayLabel(resort.pass)} · {resort.region}
        </span>
      </div>

      <header className={styles.header}>
        <h1 className={styles.title}>
          {resort.fullName} Snow Stake &amp; Morning Report
        </h1>
        <p className={styles.subtitle}>
          {resort.corridor}
          {reportTime ? ` · Resort report updated ${reportTime}` : ""}
        </p>
      </header>

      {primaryCamera && (
        <figure className={styles.stakeFigure}>
          <div className={styles.stakeFrame}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={assetUrl(primaryCamera.image.file)}
              alt={`${resort.fullName} snow stake camera (${morningBasisLabel(primaryCamera.morning?.basis)})`}
              className={styles.stakePhoto}
              fetchPriority="high"
            />
            {primaryCamera.overlay && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={assetUrl(primaryCamera.overlay.file)}
                alt=""
                aria-hidden="true"
                className={styles.stakeOverlay}
              />
            )}
          </div>
          <figcaption className={styles.stakeCaption}>
            <span className={styles.stakeBasis}>
              {morningBasisLabel(primaryCamera.morning?.basis)}
            </span>
            <span>
              Captured {formatDenverTime(primaryCamera.capturedAt) ?? primaryCamera.capturedAt}
            </span>
          </figcaption>
        </figure>
      )}

      <section className={styles.statsGrid} aria-label="Snow report summary">
        <div className={styles.statCard}>
          <div className={styles.statLabel}>Fresh snow ({freshLabel})</div>
          <div
            className={`${styles.statValue} ${isCurrentReport ? styles.statFresh : styles.statWarn}`}
          >
            {isCurrentReport ? (formatDepthPlain(fresh) ?? "—") : "—"}
          </div>
          <div className={styles.statSub}>
            {isCurrentReport
              ? (reportTime ?? "Current report")
              : reportTime
                ? `Saved ${reportTime}`
                : "Awaiting report"}
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statLabel}>Base depth</div>
          <div className={styles.statValue}>
            {formatDepthPlain(report?.base) ?? "—"}
          </div>
          <div className={styles.statSub}>
            {swePct
              ? `${swePct} SNOTEL SWE (${snowpack?.station.name ?? "nearby"})`
              : (snowpack?.station.name ?? "Reported base")}
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statLabel}>Prev 5 days</div>
          <div className={styles.statValue}>
            {formatDepthPlain(prev5?.snow24) ?? "—"}
          </div>
          <div className={styles.statSub}>
            {formatDepthPlain(report?.snow7)
              ? `7-day official: ${formatDepthPlain(report?.snow7)}`
              : "5 prior reporting days"}
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statLabel}>Mountain status</div>
          <div className={styles.statValue}>{statusLabel}</div>
          <div className={styles.statSub}>
            {terrainDetail ||
              (driveTime
                ? `${driveTime} from Denver${delayMin ? ` (${delayMin})` : ""}`
                : resort.corridor)}
          </div>
        </div>
      </section>

      {condition?.summary.text && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Today&apos;s observed summary</h2>
          <p className={styles.summaryText}>{condition.summary.text}</p>
          <div className={styles.linksRow}>
            <a
              href={condition.reportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.extLink}
            >
              Official {resort.fullName} snow report ↗
            </a>
            {snowpack?.sourceUrl && (
              <a
                href={snowpack.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.extLink}
              >
                NRCS SNOTEL · {snowpack.station.name} ↗
              </a>
            )}
            {driveTime && (
              <span style={{ color: "var(--muted)" }}>
                Denver drive: {driveTime}
                {delayMin ? ` (${delayMin})` : ""}
              </span>
            )}
          </div>
        </section>
      )}

      {condition && condition.history.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Recent daily snow history</h2>
          <table className={styles.historyTable}>
            <thead>
              <tr>
                <th>Date</th>
                <th>24 hr snow</th>
                <th>Overnight</th>
              </tr>
            </thead>
            <tbody>
              {[...condition.history].reverse().map((day) => (
                <tr key={day.date}>
                  <td>{formatHistoryDate(day.date)}</td>
                  <td>{formatDepthPlain(day.snow24) ?? "—"}</td>
                  <td>{formatDepthPlain(day.overnight) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {(showNowComparison || clearReference) && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Live &amp; bare stake reference</h2>
          <div className={styles.compareGrid}>
            {showNowComparison && currentCamera && (
              <figure className={styles.compareCard}>
                <div className={styles.stakeFrame}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={assetUrl(currentCamera.image.file)}
                    alt={`${resort.fullName} live current snow stake camera`}
                    className={styles.stakePhoto}
                    loading="lazy"
                  />
                  {currentCamera.overlay && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={assetUrl(currentCamera.overlay.file)}
                      alt=""
                      aria-hidden="true"
                      className={styles.stakeOverlay}
                    />
                  )}
                </div>
                <figcaption className={styles.compareCaption}>
                  Live now · {formatDenverTime(currentCamera.capturedAt) ?? currentCamera.capturedAt}
                </figcaption>
              </figure>
            )}
            {clearReference && (
              <figure className={styles.compareCard}>
                <div className={styles.stakeFrame}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={assetUrl(clearReference.image.file)}
                    alt={`${resort.fullName} bare cleared snow stake reference`}
                    className={styles.stakePhoto}
                    loading="lazy"
                  />
                  {clearReference.overlay && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={assetUrl(clearReference.overlay.file)}
                      alt=""
                      aria-hidden="true"
                      className={styles.stakeOverlay}
                    />
                  )}
                </div>
                <figcaption className={styles.compareCaption}>
                  Bare stake reference · {formatDenverTime(clearReference.capturedAt) ?? clearReference.capturedAt}
                </figcaption>
              </figure>
            )}
          </div>
        </section>
      )}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Other Colorado snow stakes</h2>
        <nav className={styles.siblingNav} aria-label="Other Colorado snow stakes">
          {siblings.map((item) => (
            <Link
              key={item.id}
              href={`/closed-snow/${item.id}`}
              className={styles.siblingLink}
            >
              {item.fullName}
            </Link>
          ))}
        </nav>
      </section>
    </main>
  );
}
