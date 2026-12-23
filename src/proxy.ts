import { NextResponse, type NextRequest } from "next/server";
import { linkHeaderValue, normalizeAgentPathname, prefersMarkdown } from "@/lib/agent-ready";
import { CLOSED_SNOW_ORIGIN } from "@/lib/closed-snow";

export function proxy(request: NextRequest) {
  const pathname = normalizeAgentPathname(request.nextUrl.pathname);
  if (!pathname) {
    return NextResponse.next();
  }

  if (
    (request.method === "GET" || request.method === "HEAD") &&
    prefersMarkdown(request.headers.get("accept"))
  ) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = "/api/agent/markdown";
    rewriteUrl.search = `?path=${encodeURIComponent(pathname)}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  const response = NextResponse.next();
  response.headers.set("Link", linkHeaderValue(pathname));
  if (pathname.startsWith("/closed-snow")) {
    response.headers.append("Link", `<${CLOSED_SNOW_ORIGIN}>; rel=preconnect; crossorigin`);
  }
  response.headers.append("Vary", "Accept");
  return response;
}

export const config = {
  matcher: ["/", "/closed-snow", "/closed-snow/:resort"],
};
