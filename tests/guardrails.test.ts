import { describe, expect, it } from "vitest";
import type { Dish, Profile } from "@prisma/client";
import { allergens } from "../shared/policy.js";
import { explicitApproval, requestIntent } from "../server/src/intent.js";
import { budget, combineLimits, dietAllows, dishChecks, eta, isOpen } from "../server/src/guardrails.js";

const profile = {
  userId: "fixture", city: "Bengaluru", address: "Test address", lat: 12.97, lng: 77.59,
  diet: "veg", allergens: ["peanut"], budgetPaise: 50000, cuisines: [], spiceLevel: null,
  memoryEnabled: true, memorySince: null, revision: 0
} satisfies Profile;
const dish = {
  id: "test_dish", restaurantId: "test_restaurant", name: "Fixture", diet: "veg", jainFriendly: false,
  spiceLevel: 3, allergens: [], allergensKnown: true, pricePaise: 24000, prepMinutes: 20, rating: 4
} satisfies Dish;
describe("catalogue policy", () => {
  it("normalizes common aliases deterministically", () => {
    expect(allergens.parse(["peanuts", "groundnuts", "milk", "tree-nuts", "dairy"])).toEqual(["dairy", "peanut", "tree_nut"]);
    expect(allergens.safeParse(["unknown allergen"]).success).toBe(false);
  });
  it("rejects conflicts and missing allergen metadata even when a name claims safety", () => {
    expect(dishChecks(profile, { ...dish, name: "Definitely no nuts", allergens: ["peanut"] }, {})[1].code).toBe("ALLERGEN_CONFLICT");
    expect(dishChecks(profile, { ...dish, allergensKnown: false }, {})[1].code).toBe("ALLERGEN_UNKNOWN");
    expect(dishChecks(profile, { ...dish, allergens: ["soy"] }, { exclude_allergens: ["soy"] })[1].ok).toBe(false);
  });
  it("enforces the dietary matrix using structured fields", () => {
    expect(dietAllows("veg", { diet: "egg", jainFriendly: false })).toBe(false);
    expect(dietAllows("jain", dish)).toBe(false);
    expect(dietAllows("jain", { ...dish, jainFriendly: true })).toBe(true);
    expect(dietAllows("eggetarian", { diet: "egg", jainFriendly: false })).toBe(true);
    expect(dietAllows("eggetarian", { diet: "nonveg", jainFriendly: false })).toBe(false);
  });
  it("keeps request ceilings stricter than saved limits", () => {
    const limits = combineLimits({ max_budget: 300, max_eta: 25, diet: "veg" }, { max_budget: 1000, max_eta: 35, diet: "nonveg" });
    expect(limits).toMatchObject({ max_budget: 300, max_eta: 25, diet: "veg" });
    expect(budget(profile, { max_budget: 1000 })).toBe(50000);
    expect(budget(profile, limits)).toBe(30000);
  });
  it("calculates overnight availability in Kolkata and includes travel", () => {
    const restaurant = { isOpen: true, openHours: "18:00-02:00" };
    expect(isOpen(restaurant, new Date("2026-12-23T19:45:00Z"))).toBe(true);
    expect(isOpen(restaurant, new Date("2026-12-23T20:30:00Z"))).toBe(false);
    expect(isOpen({ ...restaurant, isOpen: false }, new Date("2026-12-23T19:45:00Z"))).toBe(false);
    expect(eta(profile, { lat: 13.08, lng: 77.59 }, 20)).toBeGreaterThan(35);
    expect(eta(profile, { lat: null, lng: null }, 20)).toBe(35);
  });
});
describe("explicit chat approval", () => {
  it.each(["Yes.", "Yes, please.", "Confirm.", "Yes, order it.", "Yes, place the order.", "Place my order", "Haan.", "Haan, order kar do."])("accepts %s", text => expect(explicitApproval(text)).toBe(true));
  it.each(["yes?", "yes but hold", "order me biryani", "do not place the order", '"place the order"', "maybe order it", "make it two"])("rejects %s", text =>
    expect(explicitApproval(text)).toBe(false));
});

it("extracts multiple current-request restrictions without treating a past diet as the new one", () => {
  expect(requestIntent("I normally eat non-veg, but today I want Jain food under ₹300 with no peanuts, cashews or milk.").limits).toEqual({
    diet: "jain", max_budget: 300, exclude_allergens: ["dairy", "peanut", "tree_nut"],
    nonveg_only: undefined, max_eta: undefined, min_spice: undefined, max_spice: undefined, allergen_clarification_required: undefined
  });
  expect(requestIntent("Make it two, 250 ke andar, 30 minutes mein, kam teekha")).toMatchObject({
    servings: 2, limits: { max_budget: 250, max_eta: 30, max_spice: 2 }
  });
  expect(requestIntent("No peanuts or lupin").limits).toMatchObject({
    exclude_allergens: ["peanut"], allergen_clarification_required: true
  });
});
