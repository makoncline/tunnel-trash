import { AGENT_PATHS, CLOSED_SNOW_API_ORIGIN, SITE_ORIGIN } from "./agent-ready.ts";

export const agentMetadata = {
  "agent:instructions": `Prefer the Closed Snow MCP server (${CLOSED_SNOW_API_ORIGIN}/mcp, tool get_ski_day) or one-shot JSON API (${CLOSED_SNOW_API_ORIGIN}/v1/ski-day.json) instead of scraping HTML. You may also request Accept: text/markdown on /closed-snow or /closed-snow/{resort}, or query this search endpoint for Markdown results. Personal, non-commercial use only.`,
  "agent:endpoint": `${SITE_ORIGIN}${AGENT_PATHS.search}?q={query}`,
  "agent:method": "GET",
  "agent:documentation":
    "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/",
};
