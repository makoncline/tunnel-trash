import type { ReactNode } from "react";
import { CLOSED_SNOW_ORIGIN } from "@/lib/closed-snow";

export default function ClosedSnowLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <link
        rel="preconnect"
        href={CLOSED_SNOW_ORIGIN}
        crossOrigin="anonymous"
      />
      <link rel="dns-prefetch" href={CLOSED_SNOW_ORIGIN} />
      {children}
    </>
  );
}
