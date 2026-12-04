import type { Metadata } from "next";
import type { ReactNode } from "react";
import { WebMcpTools } from "@/components/WebMcpTools";
import { AGENT_PATHS } from "@/lib/agent-ready";
import { CLOSED_SNOW_ORIGIN } from "@/lib/closed-snow-display";
import { agentMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = { other: agentMetadata };

export default function ClosedSnowLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="ai-catalog" href={AGENT_PATHS.aiCatalog} />
        <link rel="api-catalog" href={AGENT_PATHS.apiCatalog} />
        <link
          rel="preconnect"
          href={CLOSED_SNOW_ORIGIN}
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href={CLOSED_SNOW_ORIGIN} />
      </head>
      <body>
        <WebMcpTools />
        {children}
      </body>
    </html>
  );
}
