import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { env } from "@/env";
import { loadConditions, loadFeed, type Feed } from "@/lib/closed-snow";
import { loadForecast, type ForecastFeed } from "@/lib/closed-snow-forecast";
import { loadRoads, type RoadsFeed } from "@/lib/closed-snow-roads";
import { loadResortsMeta } from "@/lib/closed-snow-resorts";
import {
  SEO_RESORTS,
  closedSnowResortJsonLd,
  closedSnowResortSeoMeta,
  findSeoResort,
  passDisplayLabel,
} from "@/lib/closed-snow-seo";
import { currentBuildId } from "@/lib/closed-snow-version";
import { SnowCameras } from "../snow-cameras";

export const revalidate = 86400;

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
  resortId: string,
): ForecastFeed | null {
  if (!forecast) return null;
  return {
    ...forecast,
    outlook: null,
    resorts: forecast.resorts.filter((entry) => entry.resortId === resortId),
  };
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

  const isr = { revalidate };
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
    manifest: "/closed-snow.webmanifest?v=3",
    openGraph: {
      title: meta.title,
      description: meta.description,
      url: meta.canonical,
      siteName: "Tunnel Trash",
      type: "website",
      images: [
        {
          url: meta.imageUrl,
          width: 1200,
          height: 630,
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

  const isr = { revalidate };
  const [morning, conditions, roads, forecast, resortsMeta] = await Promise.all([
    loadFeed("morning", fetch, isr),
    loadConditions(fetch, Date.now, isr),
    loadRoads(fetch, isr),
    loadForecast(fetch, isr),
    loadResortsMeta(fetch, isr),
  ]);

  const condition =
    conditions.entries.find((entry) => entry.resortId === resort.id) ?? null;
  const morningCamera =
    morning.entries.find(
      (entry) => entry.cameraId === resort.id || entry.stakeId === resort.id,
    ) ?? null;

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

  const jsonLd = closedSnowResortJsonLd({
    resort,
    condition,
    morningCamera,
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <SnowCameras
        current={emptyCurrent}
        morning={morning}
        conditions={conditions}
        asOf={morning.checkedAt}
        brief={null}
        roads={compactRoadsForSsr(roads)}
        forecast={compactForecastForSsr(forecast, resort.id)}
        resortsMeta={resortsMeta}
        shirtPrice={env.NEXT_PUBLIC_EISENHOWER_PRICE}
        buildId={currentBuildId()}
        focusResort={{
          id: resort.id,
          fullName: resort.fullName,
          region: resort.region,
          corridor: resort.corridor,
          passLabel: passDisplayLabel(resort.pass),
        }}
      />
    </>
  );
}
