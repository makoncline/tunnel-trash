import type { Camera, Depth, ResortConditions } from "./closed-snow.ts";
import { CLOSED_SNOW_ORIGIN, denverDateString, morningHeroSnowOf, reportOf } from "./closed-snow-display.ts";
import type { ResortRoadEntry } from "./closed-snow-roads.ts";

export const CLOSED_SNOW_SITE_ORIGIN = "https://www.tunnel-trash.com";

export function shareCardOgUrl(target: string): string {
  return `${CLOSED_SNOW_ORIGIN}/v1/og/${encodeURIComponent(target)}.jpg`;
}

export type SeoResort = {
  id: string;
  name: string;
  fullName: string;
  pass: "epic" | "ikon" | "independent";
  region: string;
  corridor: string;
};

export const SEO_RESORTS: readonly SeoResort[] = [
  {
    id: "vail",
    name: "Vail",
    fullName: "Vail",
    pass: "epic",
    region: "Vail Valley",
    corridor: "I-70 West",
  },
  {
    id: "beaver-creek",
    name: "Beaver Creek",
    fullName: "Beaver Creek",
    pass: "epic",
    region: "Vail Valley",
    corridor: "I-70 West",
  },
  {
    id: "breckenridge",
    name: "Breckenridge",
    fullName: "Breckenridge",
    pass: "epic",
    region: "Summit County",
    corridor: "I-70 / Hwy 9",
  },
  {
    id: "keystone",
    name: "Keystone",
    fullName: "Keystone",
    pass: "epic",
    region: "Summit County",
    corridor: "I-70 / US-6",
  },
  {
    id: "copper",
    name: "Copper",
    fullName: "Copper Mountain",
    pass: "ikon",
    region: "Summit County",
    corridor: "I-70 West",
  },
  {
    id: "arapahoe-basin",
    name: "A-Basin",
    fullName: "Arapahoe Basin",
    pass: "ikon",
    region: "Summit County",
    corridor: "I-70 / US-6",
  },
  {
    id: "winter-park",
    name: "Winter Park",
    fullName: "Winter Park",
    pass: "ikon",
    region: "Fraser Valley",
    corridor: "I-70 / US-40",
  },
  {
    id: "eldora",
    name: "Eldora",
    fullName: "Eldora Mountain",
    pass: "ikon",
    region: "Front Range",
    corridor: "Boulder Canyon / Hwy 119",
  },
  {
    id: "steamboat",
    name: "Steamboat",
    fullName: "Steamboat",
    pass: "ikon",
    region: "Yampa Valley",
    corridor: "I-70 / Hwy 9 / US-40",
  },
  {
    id: "loveland",
    name: "Loveland",
    fullName: "Loveland Ski Area",
    pass: "independent",
    region: "Continental Divide",
    corridor: "I-70 / Loveland Pass",
  },
  {
    id: "monarch",
    name: "Monarch",
    fullName: "Monarch Mountain",
    pass: "independent",
    region: "Sawatch Range",
    corridor: "US-285 / US-50",
  },
] as const;

const seoResortById = new Map<string, SeoResort>(
  SEO_RESORTS.map((resort) => [resort.id, resort]),
);

export function findSeoResort(id: string): SeoResort | null {
  return seoResortById.get(id) ?? null;
}

export function formatDepthPlain(depth: Depth | null | undefined): string | null {
  if (!depth) return null;
  if (depth.min === depth.max) return `${depth.min}"`;
  return `${depth.min}-${depth.max}"`;
}

export function formatDrivePlain(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hours}h` : `${hours}h ${rem}m`;
}

export function passDisplayLabel(pass: SeoResort["pass"]): string {
  if (pass === "epic") return "Epic Pass";
  if (pass === "ikon") return "Ikon Pass";
  return "Independent";
}

export const CLOSED_SNOW_INDEX_TITLE =
  "Colorado Snow Stakes & Morning Snow Reports — Closed Snow";

export const CLOSED_SNOW_INDEX_OG_TITLE = "Colorado Snow Stakes — Closed Snow";

export const CLOSED_SNOW_INDEX_DESCRIPTION =
  "Live and pre-clear Colorado snow stake cameras, 24-hour snow reports, 5-day snow history, SNOTEL snowpack, and I-70 road conditions for Vail, Copper, Breckenridge, Keystone, A-Basin, Winter Park, Steamboat, Beaver Creek, Eldora, Loveland, and Monarch.";

export function closedSnowIndexJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: "Closed Snow",
        url: `${CLOSED_SNOW_SITE_ORIGIN}/closed-snow`,
        applicationCategory: "WeatherApplication",
        operatingSystem: "Any",
        isAccessibleForFree: true,
        description: CLOSED_SNOW_INDEX_DESCRIPTION,
        areaServed: {
          "@type": "State",
          name: "Colorado",
        },
        publisher: {
          "@type": "Organization",
          name: "Tunnel Trash",
          url: CLOSED_SNOW_SITE_ORIGIN,
        },
      },
      {
        "@type": "ItemList",
        name: "Colorado Ski Resort Snow Stakes",
        numberOfItems: SEO_RESORTS.length,
        itemListElement: SEO_RESORTS.map((resort, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: `${resort.fullName} Snow Stake & Morning Report`,
          url: `${CLOSED_SNOW_SITE_ORIGIN}/closed-snow/${resort.id}`,
        })),
      },
    ],
  };
}

export function closedSnowResortSeoMeta({
  resort,
  condition,
  road,
  now = Date.now(),
}: {
  resort: SeoResort;
  condition: ResortConditions | null;
  morningCamera?: Camera | null;
  road: ResortRoadEntry | null;
  now?: number;
}) {
  const title = `${resort.fullName} Snow Stake Cam & Morning Snow Report — Closed Snow`;
  const parts: string[] = [];
  const todayDate = denverDateString(now);
  const report = condition ? reportOf(condition, todayDate) : null;
  const hero = condition ? morningHeroSnowOf(condition, todayDate) : null;
  const heroText = formatDepthPlain(hero?.depth);
  const snow24Text = formatDepthPlain(report?.snow24);
  const baseText = formatDepthPlain(report?.base);
  const status = condition?.operatingStatus.value;

  if (heroText && hero) {
    if (hero.kind === "24h-only") {
      parts.push(`${heroText} in 24h`);
    } else if (
      snow24Text &&
      report?.snow24 &&
      hero.depth &&
      report.snow24.max > 0 &&
      (report.snow24.min !== hero.depth.min || report.snow24.max !== hero.depth.max)
    ) {
      parts.push(`${heroText} overnight (${snow24Text} in 24h)`);
    } else {
      parts.push(`${heroText} overnight`);
    }
  }
  if (baseText) parts.push(`${baseText} base`);
  if (status === "open") parts.push("Open");
  else if (status === "closed") parts.push("Closed");

  const driveText = formatDrivePlain(road?.drive?.travelSeconds);
  if (driveText) parts.push(`${driveText} from Denver`);

  const livePrefix = parts.length > 0 ? `${parts.join(", ")}. ` : "";
  const description = `Live and pre-clear snow stake camera for ${resort.fullName} (${resort.region}, ${passDisplayLabel(resort.pass)}): ${livePrefix}Includes official morning snow report, 5-day snowfall history, nearby SNOTEL snowpack, and ${resort.corridor} road conditions.`;

  const imageUrl = shareCardOgUrl(resort.id);

  return {
    title,
    ogTitle: `${resort.name} — Closed Snow`,
    description,
    canonical: `/closed-snow/${resort.id}`,
    imageUrl,
    imageAlt: `${resort.fullName} morning snow stake card — Closed Snow`,
  };
}

export function closedSnowResortJsonLd({
  resort,
  condition,
}: {
  resort: SeoResort;
  condition: ResortConditions | null;
  morningCamera?: Camera | null;
}) {
  const pageUrl = `${CLOSED_SNOW_SITE_ORIGIN}/closed-snow/${resort.id}`;
  const imageUrl = shareCardOgUrl(resort.id);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Closed Snow",
            item: `${CLOSED_SNOW_SITE_ORIGIN}/closed-snow`,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: `${resort.fullName} Snow Stake`,
            item: pageUrl,
          },
        ],
      },
      {
        "@type": "SkiResort",
        name: resort.fullName,
        url: pageUrl,
        image: imageUrl,
        description:
          (condition?.summary.text && condition.summary.text.length > 0
            ? condition.summary.text
            : null) ??
          `Live and pre-clear snow stake camera and morning snow report for ${resort.fullName}, Colorado.`,
        address: {
          "@type": "PostalAddress",
          addressRegion: "CO",
          addressCountry: "US",
        },
        ...(condition?.reportUrl ? { sameAs: condition.reportUrl } : {}),
      },
    ],
  };
}
