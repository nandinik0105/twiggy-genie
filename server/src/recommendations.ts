import { z } from "zod";
import { filters } from "../../shared/policy.js";
import { discover, mealPeriod, orderPreferences, profileFor } from "./commerce.js";
import { config, db } from "./config.js";

const centers: Record<string, readonly [number, number]> = {
  Bengaluru: [12.9716, 77.5946], Chennai: [13.0827, 80.2707], Delhi: [28.6139, 77.2090],
  Hyderabad: [17.3850, 78.4867], Mumbai: [19.0760, 72.8777], Pune: [18.5204, 73.8567]
};
const weather = z.object({ current: z.object({
  time: z.number().int(), temperature_2m: z.number().finite().min(-80).max(65),
  precipitation: z.number().finite().nonnegative(), weather_code: z.number().int().min(0).max(99)
}) });
export function weatherKind(temperature: number, code: number, precipitation: number) {
  if (precipitation > 0 || code >= 51) return "rain";
  if (temperature >= 30) return "hot";
  if (temperature <= 20) return "cool";
  return "temperate";
}
export type Reading = { temperature_c: number; code: number; precipitation_mm: number; at: string; kind: ReturnType<typeof weatherKind> };
const cache = new Map<string, { expires: number; pending: Promise<Reading | null> }>();
export function currentWeather(city: string) {
  const center = Object.hasOwn(centers, city) ? centers[city] : undefined;
  if (!config.WEATHER_ENABLED || !center) return Promise.resolve(null);
  const now = Date.now();
  const cached = cache.get(city);
  if (cached && cached.expires > now) return cached.pending;
  const [latitude, longitude] = center;
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude),
    current: "temperature_2m,precipitation,weather_code", timeformat: "unixtime" }).toString();
  const pending = (async (): Promise<Reading | null> => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (!response.ok) return null;
      const { current } = weather.parse(await response.json());
      if (Math.abs(Date.now() - current.time * 1000) > 2 * 3600000) return null;
      return { temperature_c: current.temperature_2m, code: current.weather_code, precipitation_mm: current.precipitation,
        at: new Date(current.time * 1000).toISOString(), kind: weatherKind(current.temperature_2m, current.weather_code, current.precipitation) };
    } catch { return null; }
  })();
  const entry = { expires: now + 10 * 60_000, pending };
  cache.set(city, entry);
  void pending.then(value => { if (!value) entry.expires = now + 60_000; });
  return pending;
}

const mealPatterns = {
  breakfast: /dosa|idli|upma|poha|uttapam|paratha|sandwich/i,
  lunch: /thali|rice|biryani|bowl|roti|dal|wrap/i,
  snack: /chaat|samosa|pakor|tikki|sandwich|roll|momo/i,
  dinner: /curry|thali|rice|roti|paneer|biryani|dal/i,
  late_night: /soup|roll|rice|wrap|sandwich|momo/i
};
const weatherPatterns = {
  rain: /chai|tea|soup|samosa|pakor|momo|coffee/i,
  hot: /lassi|juice|salad|lemonade|shake|chaas/i,
  cool: /soup|chai|curry|dal|momo|coffee|biryani/i,
  temperate: /(?!)/
};
export async function recommendations(userId: string, includeWeather = true) {
  const profile = await profileFor(db, userId);
  const period = mealPeriod();
  const [restaurants, memory, reading] = await Promise.all([
    discover(userId, filters.parse({ open_now: true, limit: 30 }), undefined, 30),
    orderPreferences(userId), includeWeather ? currentWeather(profile.city) : null
  ]);
  const favorites = new Set<string>(memory.dishes);
  const eligible = restaurants.flatMap(restaurant => restaurant.matching_dishes.map(dish => ({
    dish, restaurant_id: restaurant.restaurant_id, restaurant: restaurant.name, rating: restaurant.rating,
    score: Number(mealPatterns[period].test(dish.name)) * 3 +
      Number(reading !== null && weatherPatterns[reading.kind].test(dish.name)) * 5 +
      Number(profile.cuisines.some(cuisine => restaurant.cuisine.toLowerCase().includes(cuisine.toLowerCase()))) * 2 +
      Number(favorites.has(dish.dish_id)) * 3 +
      Number(profile.spiceLevel !== null && profile.spiceLevel === dish.spice_level)
  })));
  eligible.sort((a, b) => b.score - a.score || b.dish.rating - a.dish.rating ||
    a.dish.estimated_delivery_minutes - b.dish.estimated_delivery_minutes || a.dish.dish_id.localeCompare(b.dish.dish_id));
  const names = new Set<string>();
  const dishes = eligible.filter(({ dish }) => {
    if (names.has(dish.name)) return false;
    names.add(dish.name);
    return true;
  }).slice(0, 3).map(({ score: _score, ...item }) => item);
  return { city: profile.city, period, weather: reading, dishes };
}
