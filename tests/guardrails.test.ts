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
  it.each(["Yes.", "Yes, please.", "Confirm.", "Order it.", "Go ahead.", "Yes, order it.", "Yes, place the order.", "Place my order", "Haan.", "Haan, order kar do.", "हाँ।", "हां, ऑर्डर कर दो।"])("accepts %s", text => expect(explicitApproval(text)).toBe(true));
  it.each(["yes?", "yes but hold", "order me biryani", "do not place the order", '"place the order"', "maybe order it", "make it two", "हाँ लेकिन अभी नहीं", "ऑर्डर मत करो।"])("rejects %s", text =>
    expect(explicitApproval(text)).toBe(false));
});

it("extracts known and unsupported allergens from Hindi and Hinglish requests", () => {
  expect(requestIntent("Mujhe peanuts aur milk se allergy hai. Kuch Jain mangwa do.")).toMatchObject({
    clarification: undefined, limits: { diet: "jain", exclude_allergens: ["dairy", "peanut"] }
  });
  expect(requestIntent("मुझे मूंगफली और दूध और काजू से एलर्जी है।").limits.exclude_allergens).toEqual(["dairy", "peanut", "tree_nut"]);
  expect(requestIntent("Mujhe doodh aur lupin se allergy hai.").limits).toMatchObject({
    exclude_allergens: ["dairy"], allergen_clarification_required: true
  });
});

it.each([
  ["Kuch spicy veg mangwa do", 3, undefined], ["Very spicy noodles", 4, undefined],
  ["Medium spice noodles", 3, 3], ["Kuch kam spicy batao", undefined, 2],
  ["Not too spicy please", undefined, 2], ["Noodles at most 2/5 spice", undefined, 2]
])("parses firm spice limits in %s", (message, min, max) => {
  expect(requestIntent(message).limits).toMatchObject({ min_spice: min, max_spice: max });
});

it("preserves allergy, budget and ETA limits across ordering clauses", () => {
  const parsed = requestIntent("No peanuts and no non-veg, but order something spicy under ₹300 and no more than ₹250, arriving within 30 minutes and at most 20 minutes.");
  expect(parsed.clarification).toBeUndefined();
  expect(parsed.limits).toMatchObject({ diet: "veg", exclude_allergens: ["peanut"], max_budget: 250, max_eta: 20 });
  expect(requestIntent("I normally avoid peanuts, but order something under ₹300.").limits.exclude_allergens).toEqual(["peanut"]);
  expect(requestIntent("Order food under 20 minutes.").limits).toMatchObject({ max_eta: 20, max_budget: undefined });
  expect(requestIntent("No meat and no milk, no more than ₹250.")).toMatchObject({
    clarification: undefined, limits: { diet: "veg", exclude_allergens: ["dairy"], max_budget: 250 }
  });
  expect(requestIntent("No more than ₹250 and no peanuts.").limits).toMatchObject({
    exclude_allergens: ["peanut"], max_budget: 250
  });
  expect(requestIntent("No " + Array(30).fill("peanuts").join(", ")).limits.exclude_allergens).toEqual(["peanut"]);
});

it.each(["Order food under ₹0.", "Order food under ₹-20.", "Order food under ₹200.123.",
  "Order food within 0 minutes.", "Order food within -5 minutes.", "Order food within 2.5 minutes."
])("asks for clarification before preparing %s", prompt => {
  expect(requestIntent(prompt).clarification).toBeTruthy();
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
it("keeps known allergens and a following total-budget clause distinct", () => {
  const result = requestIntent("I want vegetarian food with no peanuts and a total under ₹300.");
  expect(result.clarification).toBeUndefined();
  expect(result.limits).toMatchObject({ diet: "veg", exclude_allergens: ["peanut"], max_budget: 300 });
});

it("allows eggs when the user asks for an egg-based breakfast without meat", () => {
  expect(requestIntent("I want an egg-based breakfast without meat.").limits.diet).toBe("eggetarian");
});

it("keeps all explicit exclusions in a Hinglish allergy list", () => {
  expect(requestIntent("Isme peanuts aur milk nahi hone chahiye.").limits.exclude_allergens).toEqual(["dairy", "peanut"]);
});
