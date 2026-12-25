import type { Cart, CartItem, Dish, Prisma, Profile, Restaurant } from "@prisma/client";
import { z } from "zod";
import { constraints, filters, id, paise, quantity, type Constraints } from "../../shared/policy.js";
import { config, db, transaction } from "./config.js";
import { digest, secret } from "./auth.js";
import { AppError, requireValue } from "./errors.js";
import { recordOrderEvents } from "./notifications.js";
import { budget, cartChecks, combineLimits, dishChecks, enforce, eta, isOpen } from "./guardrails.js";

export const orderStatuses = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] as const;
export const checkSchema = z.object({ key: z.string(), ok: z.boolean(), code: z.string(), message: z.string() });
export const dishSchema = z.object({
  dish_id: id, name: z.string(), diet: z.enum(["veg", "egg", "nonveg"]), jain_friendly: z.boolean(),
  allergens: z.array(z.string()), allergens_known: z.boolean(), spice_level: z.number(),
  price: z.number(), price_paise: z.number().int(), prep_minutes: z.number(), rating: z.number(), estimated_delivery_minutes: z.number()
});
export const restaurantSchema = z.object({
  restaurant_id: id, name: z.string(), city: z.string(), cuisine: z.string(), rating: z.number(),
  open_now: z.boolean(), estimated_delivery_minutes: z.number().nullable(), matching_dishes: z.array(dishSchema)
});
export const cartSchema = z.object({
  cart_id: id, revision: z.number(), restaurant: z.object({ restaurant_id: id, name: z.string() }).nullable(),
  items: z.array(dishSchema.extend({ quantity: z.number().int() })), subtotal: z.number(), fees: z.number(),
  total: z.number(), total_paise: z.number().int(), budget: z.number(), remaining_budget: z.number(),
  estimated_delivery_minutes: z.number().nullable(), safety_checks: z.array(checkSchema), constraints
});
export const previewSchema = z.object({
  confirmation_id: id, expires_at: z.string(), cart: cartSchema, total: z.number(),
  estimated_delivery_minutes: z.number(), requires_additional_confirmation: z.boolean()
});
export const orderSchema = z.object({
  order_id: id, restaurant_id: id, restaurant: z.string(), cuisine: z.string(),
  status: z.enum(orderStatuses), total: z.number(), fees: z.number(), estimated_delivery_minutes: z.number(),
  placed_at: z.string(), simulated: z.literal(true), events: z.array(z.object({ status: z.enum(orderStatuses), at: z.string() })),
  items: z.array(z.object({ dish_id: id, name: z.string(), quantity: z.number(), price: z.number(),
    diet: z.enum(["veg", "egg", "nonveg"]), jain_friendly: z.boolean(), allergens: z.array(z.string()), allergens_known: z.boolean() })),
  cancel_reason: z.string().nullable()
});
export const stageSchema = z.object({
  code: z.literal("HIGH_VALUE_CONFIRMATION_REQUIRED"), confirmation_id: id, expires_at: z.string(),
  total: z.number(), instructions: z.string()
});
export const placeSchema = z.union([orderSchema, stageSchema]);
const expectedRevision = z.number().int().nonnegative().optional();
export const editInput = z.object({
  operation: z.enum(["add", "set", "remove", "swap", "clear"]),
  dish_id: id.optional(), replacement_dish_id: id.optional(), quantity: quantity.optional(), constraints: constraints.optional(),
  expected_revision: expectedRevision, expected_restaurant_id: id.optional()
});
export const addInput = z.object({ dish_id: id, quantity: quantity.default(1), constraints: constraints.optional(),
  expected_revision: expectedRevision, expected_restaurant_id: id.optional() });
export const previewInput = z.object({ constraints: constraints.optional(), expected_revision: expectedRevision, expected_restaurant_id: id.optional() });
export const menuInput = filters.extend({ restaurant_id: id });
export const confirmationInput = z.object({ confirmation_id: id, expected_stage: z.union([z.literal(1), z.literal(2)]).optional() });
export const orderInput = z.object({ order_id: id });
export const cancelInput = orderInput.extend({ reason: z.string().trim().max(200).optional() });
export type CartView = z.output<typeof cartSchema>;
export type OrderView = z.output<typeof orderSchema>;
type CartRow = Cart & { restaurant: Restaurant | null; items: (CartItem & { dish: Dish })[] };

export async function profileFor(tx: Prisma.TransactionClient, userId: string) {
  const profile = await tx.profile.findUnique({ where: { userId } });
  if (!profile) throw new AppError("PROFILE_REQUIRED", "Set your delivery profile first.", 409);
  return profile;
}
export function showDish(dish: Dish, delivery: number) {
  return {
    dish_id: dish.id, name: dish.name, diet: dish.diet, jain_friendly: dish.jainFriendly, allergens: dish.allergens,
    allergens_known: dish.allergensKnown, spice_level: dish.spiceLevel, price: dish.pricePaise / 100,
    price_paise: dish.pricePaise, prep_minutes: dish.prepMinutes, rating: dish.rating, estimated_delivery_minutes: delivery
  };
}
export async function discover(userId: string, input: z.output<typeof filters>, restaurantId?: string, takePerRestaurant = 5) {
  const [profile, draft] = await Promise.all([profileFor(db, userId),
    db.cart.findUnique({ where: { userId }, select: { constraints: true } })]);
  const limits = combineLimits(constraints.parse(draft?.constraints ?? {}), input);
  if (input.city && input.city.toLowerCase() !== profile.city.toLowerCase()) throw new AppError("CITY_MISMATCH", "Update your delivery profile to search another city.");
  const restaurants = await db.restaurant.findMany({
    where: { city: profile.city, id: restaurantId,
      name: input.restaurant_name ? { contains: input.restaurant_name, mode: "insensitive" } : undefined,
      cuisine: input.cuisine ? { contains: input.cuisine, mode: "insensitive" } : undefined },
    include: { dishes: { orderBy: [{ rating: "desc" }, { id: "asc" }] } },
    orderBy: [{ rating: "desc" }, { id: "asc" }]
  });
  if (restaurantId && !restaurants.length) throw new AppError("NOT_FOUND", "Restaurant was not found in your city.", 404);
  const query = input.query?.toLowerCase();
  const now = new Date();
  const results = restaurants.flatMap(restaurant => {
    const open = isOpen(restaurant, now);
    if ((input.open_now ?? !restaurantId) && !open) return [];
    if (input.min_rating !== undefined && restaurant.rating < input.min_rating) return [];
    const byRestaurant = query && (restaurant.name.toLowerCase().includes(query) || restaurant.cuisine.toLowerCase().includes(query));
    const matches = restaurant.dishes.flatMap(dish => {
      if (query && !byRestaurant && !dish.name.toLowerCase().includes(query)) return [];
      if (input.dish_name && !dish.name.toLowerCase().includes(input.dish_name.toLowerCase())) return [];
      if (input.spice_level !== undefined && dish.spiceLevel !== input.spice_level) return [];
      if (input.max_price !== undefined && dish.pricePaise > paise(input.max_price)) return [];
      if (input.min_price !== undefined && dish.pricePaise < paise(input.min_price)) return [];
      if (dish.pricePaise * (input.servings ?? 1) + config.DELIVERY_FEE_PAISE > budget(profile, limits)) return [];
      if (dishChecks(profile, dish, limits).some(result => !result.ok)) return [];
      const delivery = eta(profile, restaurant, dish.prepMinutes);
      if (limits.max_eta !== undefined && delivery > limits.max_eta) return [];
      return [showDish(dish, delivery)];
    });
    if (!restaurantId && !matches.length) return [];
    return [{
      restaurant_id: restaurant.id, name: restaurant.name, city: restaurant.city, cuisine: restaurant.cuisine,
      rating: restaurant.rating, open_now: open, estimated_delivery_minutes: matches.length ?
        Math.min(...matches.map(dish => dish.estimated_delivery_minutes)) : null,
      matching_dishes: restaurantId ? matches.slice(input.offset, input.offset + input.limit) : matches.slice(0, takePerRestaurant)
    }];
  });
  return restaurantId ? results : results.sort((a, b) => Number(b.open_now) - Number(a.open_now)).slice(input.offset, input.offset + input.limit);
}

async function cartFor(tx: Prisma.TransactionClient, userId: string) {
  return requireValue(await tx.cart.findUnique({
    where: { userId }, include: { items: { include: { dish: true }, orderBy: { dishId: "asc" } }, restaurant: true }
  }), "Cart");
}
function view(profile: Profile, cart: CartRow, limits: Constraints = constraints.parse(cart.constraints)): CartView {
  const restaurant = cart.restaurant;
  const subtotal = cart.items.reduce((sum, item) => sum + item.quantity * item.dish.pricePaise, 0);
  const fee = cart.items.length ? config.DELIVERY_FEE_PAISE : 0;
  const total = subtotal + fee;
  const delivery = restaurant && cart.items.length ? eta(profile, restaurant, Math.max(...cart.items.map(item => item.dish.prepMinutes))) : null;
  return {
    cart_id: cart.id, revision: cart.revision, restaurant: restaurant ? { restaurant_id: restaurant.id, name: restaurant.name } : null,
    items: restaurant ? cart.items.map(item => ({ ...showDish(item.dish, eta(profile, restaurant, item.dish.prepMinutes)), quantity: item.quantity })) : [],
    subtotal: subtotal / 100, fees: fee / 100, total: total / 100, total_paise: total,
    budget: budget(profile, limits) / 100, remaining_budget: (budget(profile, limits) - total) / 100,
    estimated_delivery_minutes: delivery, constraints: limits,
    safety_checks: restaurant && delivery !== null ? cartChecks(profile, restaurant, cart.items.map(item => item.dish), limits, total, delivery) : []
  };
}
export async function readCart(userId: string) {
  return transaction(async tx => view(await profileFor(tx, userId), await cartFor(tx, userId)));
}

// The cart revision also versions the account-wide ordering intent.
export async function beginOrderIntent(userId: string, requested: Constraints, clarify = false, browsing = false) {
  return transaction(async tx => {
    const profile = await profileFor(tx, userId);
    const row = await cartFor(tx, userId);
    const previous = constraints.parse(row.constraints);
    const prior = { ...previous };
    if (clarify) delete prior.allergen_clarification_required;
    // A new request can change the draft's spice preference. Tool calls only tighten it.
    if (!browsing && (requested.min_spice !== undefined || requested.max_spice !== undefined)) {
      delete prior.min_spice;
      delete prior.max_spice;
    }
    // Discovery on an empty cart is temporary. An existing draft keeps stricter requests.
    const limits = combineLimits(prior, browsing && !row.items.length ? {} : requested);
    await tx.cart.update({ where: { id: row.id }, data: { constraints: limits, revision: { increment: 1 } } });
    return view(profile, { ...row, revision: row.revision + 1 }, limits);
  });
}

function enforceRevision(cart: CartRow, wanted?: number) {
  if (wanted !== undefined && wanted !== cart.revision) {
    throw new AppError("CART_STALE", "Your cart or order request changed. Refresh it before continuing.", 409);
  }
}

export async function editCart(userId: string, input: z.output<typeof editInput>) {
  return transaction(async tx => {
    const profile = await profileFor(tx, userId);
    const cart = await cartFor(tx, userId);
    enforceRevision(cart, input.expected_revision);
    const items = new Map(cart.items.map(item => [item.dishId, item]));
    const limits = combineLimits(constraints.parse(cart.constraints), input.constraints ?? {});
    if (input.operation === "clear") items.clear();
    else {
      if (!input.dish_id) throw new AppError("DISH_REQUIRED", "Select a dish.");
      const existing = items.get(input.dish_id);
      if (input.operation !== "add" && !existing) throw new AppError("DISH_NOT_IN_CART", "The selected dish is not in your cart.", 404);
      if (input.operation === "remove") items.delete(input.dish_id);
      else {
        const target = input.operation === "swap" ? input.replacement_dish_id : input.dish_id;
        if (!target) throw new AppError("DISH_REQUIRED", "Select a replacement dish.");
        const dish = requireValue(await tx.dish.findUnique({ where: { id: target } }), "Dish");
        if (input.expected_restaurant_id && dish.restaurantId !== input.expected_restaurant_id) {
          throw new AppError("RESTAURANT_MISMATCH", "That dish belongs to a different restaurant.", 409);
        }
        if (input.operation === "swap") items.delete(input.dish_id);
        const amount = input.quantity ?? (input.operation === "swap" ? existing!.quantity : 1);
        const nextQuantity = input.operation === "set" ? amount : (items.get(target)?.quantity ?? 0) + amount;
        if (nextQuantity > 50) throw new AppError("QUANTITY_LIMIT", "Each dish is limited to 50 portions.");
        items.set(target, { dishId: target, cartId: cart.id, quantity: nextQuantity, dish });
      }
    }
    if (items.size > 30) throw new AppError("CART_LIMIT", "The cart is limited to 30 distinct dishes.");
    const nextItems = [...items.values()].sort((a, b) => a.dishId.localeCompare(b.dishId));
    const restaurantId = nextItems[0]?.dish.restaurantId ?? null;
    if (nextItems.some(item => item.dish.restaurantId !== restaurantId)) {
      throw new AppError("RESTAURANT_CONFLICT", "Finish or clear the existing restaurant cart before switching restaurants.", 409);
    }
    const restaurant = restaurantId ? requireValue(await tx.restaurant.findUnique({ where: { id: restaurantId } }), "Restaurant") : null;
    const nextLimits = input.operation === "clear" ? {} : limits;
    const next = view(profile, { ...cart, restaurant, items: nextItems, revision: cart.revision + 1 }, nextLimits);
    if (input.operation !== "remove" && input.operation !== "clear") enforce(next.safety_checks);
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    if (nextItems.length) await tx.cartItem.createMany({ data: nextItems.map(({ dish: _dish, ...item }) => item) });
    await tx.cart.update({ where: { id: cart.id }, data: { restaurantId, constraints: nextLimits, revision: { increment: 1 } } });
    return next;
  });
}
function snapshot(profile: Profile, cart: CartView) {
  return digest(JSON.stringify([cart.cart_id, cart.revision, cart.total_paise, cart.estimated_delivery_minutes, combineLimits({}, cart.constraints),
    cart.items.map(item => [item.dish_id, item.quantity, item.price_paise]), profile.revision, profile.address,
    profile.city, profile.lat, profile.lng, profile.diet, profile.allergens, profile.budgetPaise]));
}
async function createConfirmation(tx: Prisma.TransactionClient, profile: Profile, cart: CartView, stage: number) {
  const confirmation_id = secret();
  const expiresAt = new Date(Date.now() + config.CONFIRMATION_TTL_SECONDS * 1000);
  await tx.confirmation.create({ data: {
    hash: digest(confirmation_id), userId: profile.userId, cartId: cart.cart_id, revision: cart.revision,
    snapshot: snapshot(profile, cart), totalPaise: cart.total_paise, stage, expiresAt
  } });
  return { confirmation_id, expires_at: expiresAt.toISOString() };
}
function ensureReady(cart: CartView) {
  if (!cart.items.length || cart.estimated_delivery_minutes === null) throw new AppError("EMPTY_CART", "Add a dish to preview an order.", 409);
  enforce(cart.safety_checks);
  return cart.estimated_delivery_minutes;
}
export async function previewOrder(userId: string, stricter: Constraints = {}, wantedRevision?: number, wantedRestaurant?: string) {
  return transaction(async tx => {
    const profile = await profileFor(tx, userId);
    const row = await cartFor(tx, userId);
    enforceRevision(row, wantedRevision);
    if (wantedRestaurant && row.restaurantId !== wantedRestaurant) {
      throw new AppError("RESTAURANT_MISMATCH", "Your cart belongs to a different restaurant.", 409);
    }
    const previous = constraints.parse(row.constraints);
    const limits = combineLimits(previous, stricter);
    const changed = JSON.stringify(combineLimits({}, previous)) !== JSON.stringify(limits);
    const cart = view(profile, { ...row, revision: row.revision + Number(changed) }, limits);
    const delivery = ensureReady(cart);
    if (changed) await tx.cart.update({ where: { id: row.id }, data: { constraints: limits, revision: { increment: 1 } } });
    return { ...await createConfirmation(tx, profile, cart, 1), cart, total: cart.total,
      estimated_delivery_minutes: delivery, requires_additional_confirmation: cart.total_paise > 200000 };
  });
}
const orderDetails = { items: { orderBy: { dishId: "asc" } }, events: { orderBy: { at: "asc" } } } as const;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderDetails }>;
function showOrder(order: OrderRow): OrderView {
  return {
    order_id: order.id, restaurant_id: order.restaurantId, restaurant: order.restaurantName, cuisine: order.cuisine,
    status: order.status, total: order.totalPaise / 100, fees: order.feePaise / 100, estimated_delivery_minutes: order.etaMinutes,
    placed_at: order.placedAt.toISOString(), simulated: true, cancel_reason: order.cancelReason,
    events: order.events.map(event => ({ status: event.status, at: event.at.toISOString() })),
    items: order.items.map(item => ({ dish_id: item.dishId, name: item.name, quantity: item.quantity, price: item.pricePaise / 100,
      diet: item.diet, jain_friendly: item.jainFriendly, allergens: item.allergens, allergens_known: item.allergensKnown }))
  };
}
export async function writeOrder(tx: Prisma.TransactionClient, input: {
  userId: string; restaurant: Restaurant; profile: Profile; items: { dish: Dish; quantity: number }[];
  subtotalPaise: number; feePaise: number; delivery: number; now: Date;
  source: { confirmationHash: string } | { groupId: string };
}) {
  const { userId, restaurant, profile, items, subtotalPaise, feePaise, delivery, now, source } = input;
  const order = await tx.order.create({ data: {
    ...source, userId, restaurantId: restaurant.id, restaurantName: restaurant.name, cuisine: restaurant.cuisine,
    subtotalPaise, feePaise, totalPaise: subtotalPaise + feePaise,
    address: profile.address, city: profile.city, etaMinutes: delivery, simulationSpeed: config.ORDER_SIMULATION_SPEED, placedAt: now,
    items: { create: items.map(({ dish, quantity }) => ({ dishId: dish.id, name: dish.name, pricePaise: dish.pricePaise,
      quantity, diet: dish.diet, jainFriendly: dish.jainFriendly, allergens: dish.allergens,
      allergensKnown: dish.allergensKnown, spiceLevel: dish.spiceLevel })) },
    events: { create: { status: "PLACED", at: now } }
  }, include: orderDetails });
  await recordOrderEvents(tx, order, [{ status: "PLACED", at: now }]);
  return showOrder(order);
}
export async function placeOrder(userId: string, confirmation: string, expectedAgentStage?: number) {
  return transaction(async tx => {
    const hash = digest(confirmation);
    const quote = await tx.confirmation.findFirst({ where: { hash, userId } });
    if (!quote) throw new AppError("INVALID_CONFIRMATION", "Preview your current cart to get a confirmation.", 409);
    if (expectedAgentStage !== undefined && quote.stage !== expectedAgentStage) throw new AppError("INVALID_CONFIRMATION_STAGE", "Use the latest approval step.", 409);
    if (quote.usedAt) throw new AppError("CONFIRMATION_USED", "This confirmation was already used.", 409);
    const now = new Date();
    if (quote.expiresAt <= now) throw new AppError("CONFIRMATION_EXPIRED", "Preview your cart again. The confirmation expired.", 409);
    const profile = await profileFor(tx, userId);
    const row = await cartFor(tx, userId);
    const cart = view(profile, row);
    if (quote.revision !== cart.revision || quote.snapshot !== snapshot(profile, cart)) {
      throw new AppError("CONFIRMATION_STALE", "Your cart, delivery profile or prices changed. Preview again.", 409);
    }
    const delivery = ensureReady(cart);
    if (!row.restaurant) throw new AppError("EMPTY_CART", "Add a dish before ordering.", 409);
    await tx.confirmation.update({ where: { hash }, data: { usedAt: now } });
    if (cart.total_paise > 200000 && quote.stage === 1) {
      return { code: "HIGH_VALUE_CONFIRMATION_REQUIRED" as const, ...await createConfirmation(tx, profile, cart, 2),
        total: cart.total, instructions: "Show the full total and obtain a second explicit approval before calling place_order with this new ID." };
    }
    const order = await writeOrder(tx, { userId, restaurant: row.restaurant, profile, items: row.items,
      subtotalPaise: paise(cart.subtotal), feePaise: paise(cart.fees), delivery, now, source: { confirmationHash: hash } });
    await tx.cartItem.deleteMany({ where: { cartId: cart.cart_id } });
    await tx.cart.update({ where: { id: cart.cart_id }, data: { restaurantId: null, constraints: {}, revision: { increment: 1 } } });
    return order;
  });
}
const stages = [["ACCEPTED", 0.06], ["PREPARING", 0.18], ["OUT_FOR_DELIVERY", 0.65], ["DELIVERED", 1]] as const;
async function advance(tx: Prisma.TransactionClient, order: OrderRow, now = new Date()) {
  if (order.status === "DELIVERED" || order.status === "CANCELLED") return order;
  const elapsed = now.getTime() - order.placedAt.getTime();
  const due = stages.map(([status, fraction], index) => ({
    status, delay: Math.max((index + 1) * 1000, Math.ceil(order.etaMinutes * 60000 * fraction / order.simulationSpeed))
  })).filter(({ status, delay }) => elapsed >= delay && !order.events.some(event => event.status === status));
  const latest = due.at(-1);
  if (!latest) return order;
  const events = due.map(({ status, delay }) => ({ orderId: order.id, status, at: new Date(order.placedAt.getTime() + delay) }));
  await tx.orderEvent.createMany({ skipDuplicates: true, data: events });
  await recordOrderEvents(tx, order, events);
  return tx.order.update({ where: { id: order.id }, data: { status: latest.status }, include: orderDetails });
}
export async function readOrder(userId: string, orderId: string) {
  return transaction(async tx => showOrder(await advance(tx, requireValue(await tx.order.findFirst({
    where: { id: orderId, userId }, include: orderDetails
  }), "Order"))));
}
export async function readGroupDelivery(tx: Prisma.TransactionClient, groupId: string) {
  const order = await tx.order.findUnique({ where: { groupId }, include: orderDetails });
  return order ? showOrder(await advance(tx, order)) : null;
}
export async function listOrders(userId: string, offset = 0, activeOnly = false, yesterday = false) {
  return transaction(async tx => {
    const day = 86_400_000;
    const indiaOffset = 330 * 60_000;
    const midnight = Math.floor((Date.now() + indiaOffset) / day) * day - indiaOffset;
    const entries = await tx.order.findMany({ where: { userId, status: activeOnly ? { notIn: ["DELIVERED", "CANCELLED"] } : undefined,
      placedAt: yesterday ? { gte: new Date(midnight - day), lt: new Date(midnight) } : undefined },
      orderBy: [{ placedAt: "desc" }, { id: "desc" }], skip: offset, take: 30, include: orderDetails });
    const result = [];
    for (const order of entries) {
      const fresh = await advance(tx, order);
      if (!activeOnly || !["DELIVERED", "CANCELLED"].includes(fresh.status)) result.push(showOrder(fresh));
    }
    return result;
  });
}
export async function cancelOrder(userId: string, orderId: string, reason?: string) {
  return transaction(async tx => {
    const order = await advance(tx, requireValue(await tx.order.findFirst({
      where: { id: orderId, userId }, include: orderDetails
    }), "Order"));
    if (order.status === "CANCELLED") return showOrder(order);
    if (order.status !== "PLACED" && order.status !== "ACCEPTED") throw new AppError("CANCELLATION_UNAVAILABLE", "Cancellation is available until preparation starts.", 409);
    const now = new Date();
    const cancelled = await tx.order.update({ where: { id: orderId }, data: {
      status: "CANCELLED", cancelledAt: now, cancelReason: reason, events: { create: { status: "CANCELLED", at: now } }
    }, include: orderDetails });
    await recordOrderEvents(tx, cancelled, [{ status: "CANCELLED", at: now }]);
    return showOrder(cancelled);
  });
}
export async function advanceActiveOrders() {
  const active = await db.order.findMany({ where: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
    select: { id: true, userId: true }, orderBy: [{ updatedAt: "asc" }, { id: "asc" }], take: 100 });
  for (const order of active) await readOrder(order.userId, order.id);
}

export async function orderPreferences(userId: string) {
  const profile = await profileFor(db, userId);
  if (!profile.memoryEnabled) return { enabled: false, dishes: [], cuisines: [], restaurants: [], spice: null, meal_period: null };
  const recent = await db.order.findMany({ where: { userId, status: "DELIVERED",
    placedAt: profile.memorySince ? { gt: profile.memorySince } : undefined }, orderBy: { placedAt: "desc" }, take: 30, include: { items: true } });
  function favorites<T extends string | number>(values: T[]) {
    const counts = new Map<T, number>();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([value]) => value);
  }
  return { enabled: true, dishes: favorites(recent.flatMap(order => order.items.map(item => item.dishId))),
    cuisines: favorites(recent.map(order => order.cuisine)), restaurants: favorites(recent.map(order => order.restaurantId)),
    spice: favorites(recent.flatMap(order => order.items.map(item => item.spiceLevel)))[0] ?? null,
    meal_period: favorites(recent.map(order => mealPeriod(order.placedAt)))[0] ?? null };
}
export function mealPeriod(at = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(at));
  return hour < 6 || hour >= 22 ? "late_night" : hour < 11 ? "breakfast" : hour < 16 ? "lunch" : hour < 19 ? "snack" : "dinner";
}
