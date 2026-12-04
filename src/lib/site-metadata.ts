import { AGENT_PATHS, SITE_ORIGIN } from "./agent-ready";

export const agentMetadata = {
  "agent:instructions":
    "Use this search API to find live Colorado ski conditions, 7-day snow forecasts, drive times, road alerts, and Tunnel Trash details with keywords or natural-language queries. Results are returned in Markdown.",
  "agent:endpoint": `${SITE_ORIGIN}${AGENT_PATHS.search}?q={query}`,
  "agent:method": "GET",
  "agent:documentation":
    "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/",
};
