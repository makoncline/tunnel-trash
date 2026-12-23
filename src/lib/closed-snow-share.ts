import { CLOSED_SNOW_SITE_ORIGIN, findSeoResort } from "./closed-snow-seo.ts";

export type SharePayload = {
  url: string;
};

export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed";

export function resortShareUrl(resortId: string): string {
  const path = findSeoResort(resortId)
    ? `/closed-snow/${resortId}`
    : `/closed-snow?resort=${encodeURIComponent(resortId)}`;
  return `${CLOSED_SNOW_SITE_ORIGIN}${path}`;
}

export function briefShareUrl(): string {
  return `${CLOSED_SNOW_SITE_ORIGIN}/closed-snow`;
}

export function buildResortShareData({
  resortId,
}: {
  resortId: string;
  name?: string;
}): SharePayload {
  return {
    url: resortShareUrl(resortId),
  };
}

export function buildBriefShareData(): SharePayload {
  return {
    url: briefShareUrl(),
  };
}

export async function triggerShare(
  payload: SharePayload,
  nav: Pick<Navigator, "share" | "clipboard"> | undefined =
    typeof navigator === "undefined" ? undefined : navigator,
): Promise<ShareOutcome> {
  if (typeof nav?.share === "function") {
    try {
      await nav.share({ url: payload.url });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to clipboard copy if native share is blocked or unsupported.
    }
  }
  if (typeof nav?.clipboard?.writeText === "function") {
    try {
      await nav.clipboard.writeText(payload.url);
      return "copied";
    } catch {
      return "failed";
    }
  }
  return "failed";
}
