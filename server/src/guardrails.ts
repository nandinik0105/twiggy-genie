import type { Dish, Profile, Restaurant } from "@prisma/client";
import { allergens, paise, type Constraints } from "../../shared/policy.js";
import { config } from "./config.js";
import { AppError } from "./errors.js";

const ist = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const minutes = (time: string) => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};
export function isOpen(restaurant: Pick<Restaurant, "isOpen" | "openHours">, now = new Date()) {
  if (!restaurant.isOpen) return false;
  const [from, to] = restaurant.openHours.split("-").map(minutes);
  const current = minutes(ist.format(now));
  return from < to ? current >= from && current < to : from > to && (current >= from || current < to);
}
export function eta(profile: Pick<Profile, "lat" | "lng">, restaurant: Pick<Restaurant, "lat" | "lng">, prep: number) {
  const radians = (value: number) => value * Math.PI / 180;
  const { lat, lng } = profile;
  if (lat === null || lng === null || restaurant.lat === null || restaurant.lng === null) return prep + 15;
  const a = Math.sin(radians(restaurant.lat - lat) / 2) ** 2 +
    Math.cos(radians(lat)) * Math.cos(radians(restaurant.lat)) * Math.sin(radians(restaurant.lng - lng) / 2) ** 2;
  return prep + Math.ceil(6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a))) * 60 / config.TRAVEL_SPEED_KMH);
}

export type Check = { key: string; ok: boolean; code: string; message: string };
function check(key: string, ok: boolean, code: string, message: string): Check {
  return { key, ok, code, message };
}
export function dietAllows(diet: Profile["diet"], dish: Pick<Dish, "diet" | "jainFriendly">) {
  switch (diet) {
    case "jain": return dish.diet === "veg" && dish.jainFriendly;
    case "veg": return dish.diet === "veg";
    case "eggetarian": return dish.diet !== "nonveg";
    case "nonveg": return true;
  }
}
export function dishChecks(profile: Profile, dish: Dish, limits: Constraints) {
  const excluded = new Set([...profile.allergens, ...allergens.parse(limits.exclude_allergens ?? [])]);
  const unknown = excluded.size > 0 && !dish.allergensKnown;
  const conflict = dish.allergens.find(allergen => excluded.has(allergen)) ??
    (dish.diet === "egg" && excluded.has("egg") ? "egg" : undefined);
  const compatible = dietAllows(profile.diet, dish) && (!limits.diet || dietAllows(limits.diet, dish)) &&
    (!limits.jain_friendly || dietAllows("jain", dish)) && (!limits.nonveg_only || dish.diet === "nonveg");
  const spice = dish.spiceLevel >= (limits.min_spice ?? 0) && dish.spiceLevel <= (limits.max_spice ?? 5);
  return [
    check("diet", compatible, "DIET_RESTRICTION", compatible ? "Matches dietary settings" : "Dish conflicts with dietary settings"),
    check("allergens", !unknown && !conflict && !limits.allergen_clarification_required,
      limits.allergen_clarification_required ? "ALLERGEN_CLARIFICATION_REQUIRED" : unknown ? "ALLERGEN_UNKNOWN" : "ALLERGEN_CONFLICT",
      limits.allergen_clarification_required ? "Clarify the requested allergens before checkout" :
        unknown ? "Catalogue allergen data is missing or ambiguous" : conflict ? `Catalogue lists ${conflict}` : "No declared allergen match in catalogue data"),
    check("spice", spice, "SPICE_RESTRICTION", spice ? "Matches the requested spice range" : "Dish conflicts with the requested spice range")
  ];
}
export function combineLimits(current: Constraints, next: Constraints): Constraints {
  const stricter = (a?: number, b?: number) => a === undefined ? b : b === undefined ? a : Math.min(a, b);
  const diets = ["jain", "veg", "eggetarian", "nonveg"] as const;
  const diet = diets.find(value => current.diet === value || next.diet === value);
  const excludes = [...new Set([...allergens.parse(current.exclude_allergens ?? []), ...allergens.parse(next.exclude_allergens ?? [])])].sort();
  return Object.fromEntries(Object.entries({
    max_budget: stricter(current.max_budget, next.max_budget), max_eta: stricter(current.max_eta, next.max_eta),
    exclude_allergens: excludes.length ? excludes : undefined, diet, jain_friendly: current.jain_friendly || next.jain_friendly || undefined,
    nonveg_only: current.nonveg_only || next.nonveg_only || undefined,
    min_spice: current.min_spice === undefined && next.min_spice === undefined ? undefined : Math.max(current.min_spice ?? 0, next.min_spice ?? 0),
    max_spice: stricter(current.max_spice, next.max_spice),
    allergen_clarification_required: current.allergen_clarification_required || next.allergen_clarification_required || undefined
  }).filter(([, value]) => value !== undefined));
}
export function budget(profile: Profile, limits: Constraints) {
  return Math.min(profile.budgetPaise, limits.max_budget === undefined ? Infinity : paise(limits.max_budget));
}
export function cartChecks(profile: Profile, restaurant: Restaurant, dishes: Dish[], limits: Constraints, total: number, delivery: number) {
  const available = restaurant.city === profile.city && isOpen(restaurant);
  const withinBudget = total <= budget(profile, limits);
  const withinEta = limits.max_eta === undefined || delivery <= limits.max_eta;
  const itemChecks = dishes.flatMap(dish => dishChecks(profile, dish, limits));
  return [
    ...["diet", "allergens", "spice"].map(key => itemChecks.find(item => item.key === key && !item.ok) ??
      itemChecks.find(item => item.key === key)!),
    check("budget", withinBudget, "BUDGET_EXCEEDED", withinBudget ? "Fits the order budget" : "Order exceeds the effective budget"),
    check("eta", withinEta, "ETA_EXCEEDED", withinEta ? "Delivery estimate fits the request" : "Delivery estimate exceeds the requested maximum"),
    check("availability", available, "RESTAURANT_UNAVAILABLE", available ? "Restaurant is accepting orders" : "Restaurant is closed or outside your delivery city")
  ];
}
export function enforce(checks: Check[]) {
  const denied = checks.find(item => !item.ok);
  if (denied) throw new AppError(denied.code, denied.message, 409);
}
