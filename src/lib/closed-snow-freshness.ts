import type { Brief } from "./closed-snow-brief.ts";
import { denverDateString, offsetDate } from "./closed-snow-display.ts";
import type { ForecastFeed } from "./closed-snow-forecast.ts";

export function currentBrief(brief: Brief | null, at: number): boolean {
  if (!brief) return false;
  const generated = Date.parse(brief.generatedAt);
  if (!Number.isFinite(generated) || generated > at) return false;
  const today = denverDateString(at);
  if (brief.date === today) return denverDateString(generated) === today;

  return (
    brief.edition === "evening" &&
    brief.date === offsetDate(today, -1) &&
    at - generated <= 14 * 3_600_000
  );
}

export function currentForecast(
  forecast: ForecastFeed | null,
  at: number,
): boolean {
  if (!forecast) return false;
  const generated = Date.parse(forecast.generatedAt);
  if (!Number.isFinite(generated) || generated > at) return false;
  const today = denverDateString(at);
  const yesterday = offsetDate(today, -1);
  return forecast.date >= yesterday && forecast.date <= today;
}
