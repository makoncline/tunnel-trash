import type { Metadata, Viewport } from "next";
import { env } from "@/env";
import { loadConditions, loadFeed, type Feed } from "@/lib/closed-snow";
import { loadBrief } from "@/lib/closed-snow-brief";
import { loadForecast, type ForecastFeed } from "@/lib/closed-snow-forecast";
import { loadMorningWeather } from "@/lib/closed-snow-morning-weather";
import { loadRoads, type RoadsFeed } from "@/lib/closed-snow-roads";
import { loadResortsMeta } from "@/lib/closed-snow-resorts";
import {
  CLOSED_SNOW_INDEX_DESCRIPTION,
  CLOSED_SNOW_INDEX_OG_TITLE,
  CLOSED_SNOW_INDEX_TITLE,
  closedSnowIndexJsonLd,
  shareCardOgUrl,
} from "@/lib/closed-snow-seo";
import { currentBuildId } from "@/lib/closed-snow-version";
import { SnowCameras } from "./snow-cameras";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.tunnel-trash.com"),
  title: CLOSED_SNOW_INDEX_TITLE,
  description: CLOSED_SNOW_INDEX_DESCRIPTION,
  alternates: {
    canonical: "/closed-snow",
  },
  manifest: "/closed-snow.webmanifest?v=3",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Closed Snow",
    startupImage: ([
      [375, 667, 2],
      [375, 812, 3],
      [390, 844, 3],
      [393, 852, 3],
      [402, 874, 3],
      [414, 896, 2],
      [414, 896, 3],
      [428, 926, 3],
      [430, 932, 3],
      [440, 956, 3],
    ] as const).flatMap(([width, height, ratio]) =>
      ["dark", "light"].map((scheme) => ({
        url: `/closed-snow-splash-${scheme}-${width * ratio}x${height * ratio}.png?v=2`,
        media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait) and (prefers-color-scheme: ${scheme})`,
      })),
    ),
  },
  icons: {
    apple: [
      { url: "/closed-snow-apple-icon.png?v=2", sizes: "180x180", type: "image/png" },
    ],
    icon: [
      { url: "/closed-snow-favicon.svg?v=2", type: "image/svg+xml" },
      { url: "/closed-snow-favicon-32.png?v=2", sizes: "32x32", type: "image/png" },
      { url: "/closed-snow-favicon-48.png?v=2", sizes: "48x48", type: "image/png" },
      { url: "/closed-snow-icon-192.png?v=2", sizes: "192x192", type: "image/png" },
    ],
  },
  openGraph: {
    title: CLOSED_SNOW_INDEX_OG_TITLE,
    description: CLOSED_SNOW_INDEX_DESCRIPTION,
    url: "/closed-snow",
    siteName: "Tunnel Trash",
    type: "website",
    images: [
      {
        url: shareCardOgUrl("all"),
        width: 1200,
        height: 630,
        alt: "Closed Snow — Colorado morning snow stake cameras and snow reports",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: CLOSED_SNOW_INDEX_OG_TITLE,
    description: CLOSED_SNOW_INDEX_DESCRIPTION,
    images: [shareCardOgUrl("all")],
  },
};

export const revalidate = 21600;

export const viewport: Viewport = {
  themeColor: "#111516",
  colorScheme: "dark",
  viewportFit: "cover",
};

function compactRoadsForSsr(roads: RoadsFeed | null): RoadsFeed | null {
  if (!roads) return null;
  return {
    ...roads,
    resorts: roads.resorts.map((entry) => ({
      ...entry,
      drive: entry.drive ? { ...entry.drive, samples: [] } : null,
    })),
  };
}

function compactForecastForSsr(
  forecast: ForecastFeed | null,
): ForecastFeed | null {
  if (!forecast?.outlook) return null;
  return { ...forecast, resorts: [] };
}

export default async function ClosedSnowPage() {
  const isr = { revalidate };
  const [morning, conditions, brief, roads, forecast, resortsMeta, morningWeather] = await Promise.all([
    loadFeed("morning", fetch, isr),
    loadConditions(fetch, Date.now, isr),
    loadBrief(fetch, isr),
    loadRoads(fetch, isr),
    loadForecast(fetch, isr),
    loadResortsMeta(fetch, isr),
    loadMorningWeather(fetch, isr),
  ]);
  const emptyCurrent: Feed = {
    kind: "current",
    checkedAt: morning.checkedAt,
    runId: null,
    generatedAt: null,
    date: morning.date,
    entries: [],
    omissions: [],
    requestId: null,
    correlationId: null,
    issue: null,
  };
  const shirtPrice = env.NEXT_PUBLIC_EISENHOWER_PRICE;
  const indexJsonLd = closedSnowIndexJsonLd();
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(indexJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <SnowCameras
        current={emptyCurrent}
        morning={morning}
        conditions={conditions}
        asOf={morning.checkedAt}
        brief={brief}
        roads={compactRoadsForSsr(roads)}
        forecast={compactForecastForSsr(forecast)}
        morningWeather={morningWeather}
        resortsMeta={resortsMeta}
        shirtPrice={shirtPrice}
        buildId={currentBuildId()}
      />
    </>
  );
}
