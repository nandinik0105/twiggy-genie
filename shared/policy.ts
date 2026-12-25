import { z } from "zod";

export const diet = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
export const rupees = z.number().positive().max(100000).refine(
  value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
  "Use at most two decimal places"
);
export const paise = (value: number) => Math.round(value * 100);
export const aliases: Record<string, string> = {
  peanut: "peanut", peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut",
  dairy: "dairy", milk: "dairy", lactose: "dairy", egg: "egg", eggs: "egg",
  gluten: "gluten", wheat: "gluten", soy: "soy", soya: "soy", soybean: "soy",
  tree_nut: "tree_nut", tree_nuts: "tree_nut", cashew: "tree_nut", cashews: "tree_nut",
  almond: "tree_nut", almonds: "tree_nut", walnut: "tree_nut", walnuts: "tree_nut",
  shellfish: "shellfish", prawn: "shellfish", prawns: "shellfish", shrimp: "shellfish",
  fish: "fish", sesame: "sesame", mustard: "mustard", nuts: "nuts",
  moongfali: "peanut", mungfali: "peanut", "मूंगफली": "peanut", "मूँगफली": "peanut",
  doodh: "dairy", dudh: "dairy", "दूध": "dairy", kaju: "tree_nut", "काजू": "tree_nut"
};
export function normalizeAllergen(value: string) {
  const key = value.trim().toLowerCase().replace(/[ -]+/g, "_");
  return Object.hasOwn(aliases, key) ? aliases[key] : undefined;
}
export const allergenList = z.array(z.string().max(40)).max(24).refine(
  values => values.every(value => normalizeAllergen(value) !== undefined), "Unrecognized allergen"
);
export const allergens = allergenList.transform(values => {
  const normalized = new Set<string>();
  for (const value of values) {
    const key = normalizeAllergen(value);
    if (key === "nuts") {
      normalized.add("peanut");
      normalized.add("tree_nut");
    } else if (key) {
      normalized.add(key);
    }
  }
  return [...normalized].sort();
});
export const profileInput = z.object({
  city: z.string().trim().min(1).max(60),
  diet,
  allergens: allergens.default([]),
  budget: rupees.default(10000),
  address: z.string().trim().min(5).max(300).optional(),
  coordinates: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  cuisines: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  spice_level: z.number().int().min(0).max(5).optional(),
  memory_enabled: z.boolean().default(true)
});
export const constraints = z.object({
  max_budget: rupees.optional().describe("Stricter order total in INR, including fees"),
  max_eta: z.number().int().min(1).max(180).optional().describe("Maximum total delivery minutes"),
  exclude_allergens: allergenList.optional(),
  diet: diet.optional(),
  jain_friendly: z.boolean().optional(),
  nonveg_only: z.boolean().optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  allergen_clarification_required: z.boolean().optional()
});
export type Constraints = z.output<typeof constraints>;
export const filters = constraints.extend({
  query: z.string().trim().min(1).max(100).optional(),
  cuisine: z.string().trim().min(1).max(60).optional(),
  city: z.string().trim().min(1).max(60).optional(),
  max_price: rupees.optional(),
  min_price: rupees.optional(),
  restaurant_name: z.string().trim().min(1).max(100).optional(),
  dish_name: z.string().trim().min(1).max(100).optional(),
  min_rating: z.number().min(0).max(5).optional(),
  spice_level: z.number().int().min(0).max(5).optional(),
  servings: z.number().int().min(1).max(50).optional().describe("Servings included in the total budget"),
  open_now: z.boolean().optional(),
  limit: z.number().int().min(1).max(30).default(12),
  offset: z.number().int().min(0).max(3000).default(0)
});
export const quantity = z.number().int().min(1).max(50);
export const id = z.string().trim().min(1).max(100);
