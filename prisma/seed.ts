import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { config, db } from "../server/src/config.js";
import { allergens, paise, rupees } from "../shared/policy.js";

const restaurantSchema = z.object({
  id: z.string().regex(/^R\d+$/), name: z.string().min(1), city: z.string().min(1),
  cuisine: z.string().min(1), description: z.string(), lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(), rating: z.number().min(0).max(5),
  open_hours: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d-(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/),
  is_open: z.boolean(), price_band: z.number().int().min(1).max(4)
});
const dishSchema = z.object({
  id: z.string().regex(/^D\d+$/), restaurant_id: z.string(), name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]), jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5), allergens: z.unknown().optional(),
  price: rupees, prep_minutes: z.number().int().positive().max(180), rating: z.number().min(0).max(5)
});

async function records(name: string) {
  return z.array(z.unknown()).parse(JSON.parse(await readFile(join(config.DATASET_DIR, name + ".json"), "utf8")));
}

async function upsertBatches<T>(rows: T[], save: (row: T) => Promise<unknown>) {
  const batchSize = 8;
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    await Promise.all(rows.slice(offset, offset + batchSize).map(save));
  }
}

async function seed() {
  const restaurantIds = new Set<string>();
  const dishIds = new Set<string>();
  const restaurants: Prisma.RestaurantCreateInput[] = [];
  const dishes: Prisma.DishUncheckedCreateInput[] = [];
  let invalid = 0;
  for (const [index, raw] of (await records("restaurants")).entries()) {
    const result = restaurantSchema.safeParse(raw);
    if (!result.success || restaurantIds.has(result.data.id)) {
      console.warn("Invalid or duplicate restaurant row", index + 1);
      invalid++;
      continue;
    }
    const { open_hours, is_open, price_band, ...base } = result.data;
    const data = { ...base, openHours: open_hours, isOpen: is_open, priceBand: price_band };
    restaurants.push(data);
    restaurantIds.add(data.id);
  }
  await upsertBatches(restaurants, data => db.restaurant.upsert({ where: { id: data.id }, update: data, create: data }));
  for (const [index, raw] of (await records("dishes")).entries()) {
    const result = dishSchema.safeParse(raw);
    if (!result.success || !restaurantIds.has(result.data.restaurant_id) || dishIds.has(result.data.id)) {
      console.warn("Invalid, duplicate or orphan dish row", index + 1);
      invalid++;
      continue;
    }
    const row = result.data;
    const metadata = allergens.safeParse(row.allergens);
    if (!metadata.success) console.warn("Unknown allergen metadata", row.id);
    const data = {
      id: row.id, restaurantId: row.restaurant_id, name: row.name, diet: row.veg_type,
      jainFriendly: row.jain_friendly, spiceLevel: row.spice_level, allergens: metadata.data ?? [],
      allergensKnown: metadata.success, pricePaise: paise(row.price), prepMinutes: row.prep_minutes, rating: row.rating
    };
    dishes.push(data);
    dishIds.add(data.id);
  }
  await upsertBatches(dishes, data => db.dish.upsert({ where: { id: data.id }, create: data, update: data }));
  console.log(JSON.stringify({ restaurants: restaurantIds.size, dishes: dishIds.size, invalid }));
  if (invalid || restaurantIds.size !== 120 || dishIds.size !== 3000) process.exitCode = 1;
}
seed().catch(error => { console.error(error instanceof Error ? error.message : "Seed failed"); process.exitCode = 1; })
  .finally(() => db.$disconnect());
