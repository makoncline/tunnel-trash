import { loadSkiDayWeather } from "@/lib/closed-snow-weather";

export async function GET() {
  const weather = await loadSkiDayWeather();
  return Response.json(weather, {
    headers: {
      "Cache-Control": weather
        ? "public, max-age=60, s-maxage=900, stale-while-revalidate=300"
        : "no-store",
    },
  });
}
