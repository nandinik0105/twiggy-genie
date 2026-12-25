import { z } from "zod";
import { filters } from "../../shared/policy.js";
import { discover } from "./commerce.js";

export type SearchSuggestion = {
  type: "restaurant" | "dish" | "cuisine";
  id: string;
  name: string;
  cuisine: string;
  restaurant_id: string;
  restaurant_name: string;
  open_now: boolean;
  rating: number;
  price?: number;
};

// Allow one edit or adjacent transposition in a word prefix.
function near(a: string, b: string) {
  if (a.length > b.length) return near(b, a);
  if (b.length - a.length > 1) return false;
  const mismatch = [...a].findIndex((letter, index) => letter !== b[index]);
  if (a.length === b.length && mismatch >= 0 && a[mismatch] === b[mismatch + 1] &&
      a[mismatch + 1] === b[mismatch] && a.slice(mismatch + 2) === b.slice(mismatch + 2)) return true;
  return mismatch === -1 || a.slice(mismatch + Number(a.length === b.length)) === b.slice(mismatch + 1);
}

function rank(name: string, query: string) {
  const lower = name.toLowerCase();
  if (lower === query) return 4;
  if (lower.startsWith(query)) return 3;
  if (lower.includes(query)) return 2;
  if (query.length >= 4 && lower.split(/\s+/).some(word => [-1, 0, 1].some(delta => near(query, word.slice(0, query.length + delta))))) return 1;
  return 0;
}

export async function searchSuggestions(userId: string, q: string, input: z.output<typeof filters>) {
  const query = q.toLowerCase();
  const restaurants = await discover(userId, { ...input, query: undefined, offset: 0, limit: 30 }, undefined, 30);
  const pool: SearchSuggestion[] = [];
  const cuisines = new Set<string>();
  for (const restaurant of restaurants) {
    const common = { cuisine: restaurant.cuisine, restaurant_id: restaurant.restaurant_id, restaurant_name: restaurant.name,
      open_now: restaurant.open_now };
    pool.push({ ...common, type: "restaurant", id: restaurant.restaurant_id, name: restaurant.name, rating: restaurant.rating });
    if (!cuisines.has(restaurant.cuisine)) {
      cuisines.add(restaurant.cuisine);
      pool.push({ ...common, type: "cuisine", id: restaurant.cuisine, name: restaurant.cuisine, rating: restaurant.rating });
    }
    for (const dish of restaurant.matching_dishes) {
      pool.push({ ...common, type: "dish", id: dish.dish_id, name: dish.name, rating: dish.rating, price: dish.price });
    }
  }
  return (["restaurant", "dish", "cuisine"] as const).flatMap(type => pool
    .filter(item => item.type === type)
    .map(item => ({ item, score: rank(item.name, query) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || Number(b.item.open_now) - Number(a.item.open_now) || b.item.rating - a.item.rating)
    .slice(0, 4).map(({ item }) => item));
}
