import { createHash } from "node:crypto";
import { db } from "../server/src/config.js";

try {
  const [restaurants, dishes] = await db.$transaction([
    db.restaurant.findMany({ orderBy: { id: "asc" } }),
    db.dish.findMany({ orderBy: { id: "asc" } })
  ]);
  const restaurantIds = new Set(restaurants.map(restaurant => restaurant.id));
  const dishRestaurantIds = new Set(dishes.map(dish => dish.restaurantId));
  const orphans = dishes.filter(dish => !restaurantIds.has(dish.restaurantId)).length;
  const restaurantsWithoutDishes = restaurants.filter(restaurant => !dishRestaurantIds.has(restaurant.id)).length;
  const listedOpen = restaurants.filter(restaurant => restaurant.isOpen).length;
  const cities = [...new Set(restaurants.map(restaurant => restaurant.city))].sort();
  const fingerprint = createHash("sha256").update(JSON.stringify({ restaurants, dishes })).digest("hex");
  console.log(JSON.stringify({
    restaurants: restaurants.length, dishes: dishes.length, orphans, restaurantsWithoutDishes, listedOpen, cities, fingerprint
  }));
  if (restaurants.length !== 120 || dishes.length !== 3000 || orphans || restaurantsWithoutDishes || !listedOpen) {
    process.exitCode = 1;
  }
} catch {
  console.error("Catalogue validation could not read the database.");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
