import "@/styles/globals.css";

import { type Metadata } from "next";
import { Geist } from "next/font/google";
import { WebMcpTools } from "@/components/WebMcpTools";
import { AGENT_PATHS } from "@/lib/agent-ready";
import { agentMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = {
  title: "Tunnel Trash",
  description: "Tunnel Trash - Eisenhower Tee",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml", sizes: "any" },
    ],
  },
  other: agentMetadata,
};

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
});

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geist.variable}`}>
      <head>
        <link rel="ai-catalog" href={AGENT_PATHS.aiCatalog} />
        <link rel="api-catalog" href={AGENT_PATHS.apiCatalog} />
      </head>
      <body>
        <WebMcpTools />
        {children}
      </body>
    </html>
  );
}
