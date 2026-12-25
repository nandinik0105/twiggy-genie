import type { Dish, Prisma, Profile } from "@prisma/client";
import { z } from "zod";
import { constraints, id, paise, quantity, rupees } from "../../shared/policy.js";
import { digest, secret } from "./auth.js";
import { profileFor, readGroupDelivery, showDish, writeOrder } from "./commerce.js";
import { config, db, transaction } from "./config.js";
import { AppError, requireValue } from "./errors.js";
import { dishChecks, enforce, eta, isOpen } from "./guardrails.js";

const shared = constraints.pick({ diet: true, exclude_allergens: true, max_eta: true, min_spice: true, max_spice: true }).strict()
  .refine(value => (value.min_spice ?? 0) <= (value.max_spice ?? 5), "Minimum spice must be at most maximum spice");
export const groupCreate = z.strictObject({
  name: z.string().trim().min(2).max(60), restaurant_id: id, budget: rupees, restrictions: shared.optional()
});
export const groupSettings = z.strictObject({ budget: rupees });
export const groupEdit = z.strictObject({ dish_id: id, quantity: quantity.or(z.literal(0)), revision: z.number().int().nonnegative() });
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const groupJoin = z.strictObject({ token: tokenSchema });
export const groupPreview = z.strictObject({ revision: z.number().int().nonnegative() });
export const groupApprove = z.strictObject({ confirmation_id: tokenSchema, stage: z.union([z.literal(1), z.literal(2)]) });
const details = {
  restaurant: true, order: { select: { id: true } },
  members: { orderBy: [{ joinedAt: "asc" }, { userId: "asc" }], include: {
    user: { select: { name: true, profile: true } },
    items: { orderBy: { dishId: "asc" }, include: { dish: true } }
  } }
} satisfies Prisma.GroupOrderInclude;
type Group = Prisma.GroupOrderGetPayload<{ include: typeof details }>;

async function ownedGroup(tx: Prisma.TransactionClient, userId: string, groupId: string) {
  return requireValue(await tx.groupOrder.findFirst({
    where: { id: groupId, members: { some: { userId } } }, include: details
  }), "Group order");
}
function hostOnly(group: Group, userId: string) {
  if (group.hostId !== userId) throw new AppError("HOST_ONLY", "Only the host can do this.", 403);
}
function editable(group: Group) {
  if (group.closedAt || group.order) throw new AppError("GROUP_CLOSED", "This group cart is closed.", 409);
}
function currentRevision(group: Group, revision: number) {
  if (group.revision !== revision) throw new AppError("GROUP_STALE", "The shared cart changed. Review the updated cart.", 409);
}
function hostProfile(group: Group) {
  const profile = group.members.find(member => member.userId === group.hostId)?.user.profile;
  if (!profile) throw new AppError("PROFILE_REQUIRED", "The host needs a delivery profile.", 409);
  return profile;
}
function checkDish(group: Group, profile: Profile | null, dish: Dish) {
  return profile?.city === group.city && dish.restaurantId === group.restaurantId &&
    dishChecks(profile, dish, shared.parse(group.restrictions)).every(check => check.ok);
}
function accountTotals(group: Group) {
  return group.members.map(member => ({
    member, subtotal: member.items.reduce((sum, item) => sum + item.quantity * item.dish.pricePaise, 0)
  }));
}
function progress(group: Group) {
  const profile = hostProfile(group);
  const members = accountTotals(group);
  const items = members.flatMap(({ member }) => member.items);
  const subtotal = members.reduce((sum, entry) => sum + entry.subtotal, 0);
  const fee = items.length ? config.DELIVERY_FEE_PAISE : 0;
  const delivery = items.length ? eta(profile, group.restaurant, Math.max(...items.map(item => item.dish.prepMinutes))) : null;
  const maxEta = shared.parse(group.restrictions).max_eta;
  const checks = [
    { key: "availability", ok: isOpen(group.restaurant) && profile.city === group.city, code: "RESTAURANT_UNAVAILABLE",
      message: "The restaurant is closed or outside the host’s delivery city." },
    { key: "restrictions", ok: members.every(({ member }) => member.items.every(item => checkDish(group, member.user.profile, item.dish))),
      code: "GROUP_ITEM_RESTRICTED", message: "One or more items conflict with group or participant safety settings." },
    { key: "budget", ok: subtotal + fee <= Math.min(group.budgetPaise, profile.budgetPaise) &&
      members.every(({ member, subtotal: personal }) => !personal || personal <= (member.user.profile?.budgetPaise ?? 0)),
      code: "BUDGET_EXCEEDED", message: "The group total or a participant subtotal exceeds its budget." },
    { key: "eta", ok: maxEta === undefined || delivery === null || delivery <= maxEta,
      code: "ETA_EXCEEDED", message: "The estimated delivery time exceeds the group limit." }
  ];
  return { profile, members, items, subtotal, fee, delivery, checks };
}
function groupView(group: Group, userId: string) {
  const { members, subtotal, fee, delivery, checks, profile } = progress(group);
  return {
    id: group.id, name: group.name, restaurant_id: group.restaurantId, restaurant: group.restaurant.name,
    city: group.city, host: group.hostId === userId, revision: group.revision, closed: Boolean(group.closedAt || group.order),
    invite_expires_at: group.hostId === userId ? group.inviteExpiresAt?.toISOString() ?? null : null,
    members: members.map(({ member, subtotal: personal }) => ({ id: member.userId, name: member.user.name,
      host: member.userId === group.hostId, own: member.userId === userId, subtotal: personal / 100,
      items: member.items.map(({ dish, quantity }) => ({ id: dish.id, name: dish.name, quantity, price: dish.pricePaise / 100,
        eligible: Boolean(checkDish(group, member.user.profile, dish)) })) })),
    budget: Math.min(group.budgetPaise, profile.budgetPaise) / 100, subtotal: subtotal / 100, fees: fee / 100,
    total: (subtotal + fee) / 100, eta: delivery, checks
  };
}
function restrictBudget(profile: Profile, limit: number) {
  if (paise(limit) > profile.budgetPaise) throw new AppError("BUDGET_EXCEEDED", "The group budget cannot exceed the host’s saved budget.", 409);
}

export async function listGroups(userId: string) {
  const groups = await db.groupOrder.findMany({ where: { members: { some: { userId } } }, orderBy: { updatedAt: "desc" }, take: 30,
    select: { id: true, name: true, hostId: true, order: { select: { id: true } }, closedAt: true, restaurant: { select: { name: true } } } });
  return groups.map(group => ({ id: group.id, name: group.name, host: group.hostId === userId, restaurant: group.restaurant.name,
    status: group.order ? "placed" : group.closedAt ? "closed" : "open" }));
}
export async function createGroup(userId: string, input: z.output<typeof groupCreate>) {
  return transaction(async tx => {
    const profile = await profileFor(tx, userId);
    restrictBudget(profile, input.budget);
    const restaurant = requireValue(await tx.restaurant.findFirst({
      where: { id: input.restaurant_id, city: profile.city }
    }), "Restaurant");
    if (await tx.groupOrder.count({ where: { hostId: userId, closedAt: null } }) >= 10) {
      throw new AppError("GROUP_LIMIT", "Close an existing group before starting another.", 409);
    }
    const group = await tx.groupOrder.create({ data: { name: input.name, hostId: userId, restaurantId: restaurant.id,
      city: profile.city, budgetPaise: paise(input.budget), restrictions: input.restrictions ?? {}, members: { create: { userId } } },
      include: details });
    return groupView(group, userId);
  });
}
export async function getGroup(userId: string, groupId: string) {
  return transaction(async tx => {
    const group = await ownedGroup(tx, userId, groupId);
    return { ...groupView(group, userId), order: group.order ? await readGroupDelivery(tx, groupId) : null };
  });
}
export async function refreshGuestDeliveries(userId: string) {
  const groups = await db.groupOrder.findMany({
    where: { hostId: { not: userId }, members: { some: { userId } },
      order: { is: { status: { notIn: ["DELIVERED", "CANCELLED"] } } } },
    orderBy: { updatedAt: "desc" }, take: 10, select: { id: true }
  });
  for (const group of groups) await transaction(tx => readGroupDelivery(tx, group.id));
}
export async function groupMenu(userId: string, groupId: string) {
  return transaction(async tx => {
    const group = await ownedGroup(tx, userId, groupId);
    const profile = await profileFor(tx, userId);
    const delivery = hostProfile(group);
    const menu = await tx.dish.findMany({ where: { restaurantId: group.restaurantId }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 100 });
    const restrictions = shared.parse(group.restrictions);
    return menu.flatMap(dish => {
      const minutes = eta(delivery, group.restaurant, dish.prepMinutes);
      return checkDish(group, profile, dish) && dish.pricePaise <= profile.budgetPaise &&
        dish.pricePaise + config.DELIVERY_FEE_PAISE <= Math.min(group.budgetPaise, delivery.budgetPaise) &&
        minutes <= (restrictions.max_eta ?? Infinity) ? [showDish(dish, minutes)] : [];
    });
  });
}
export async function groupInvitation(userId: string, groupId: string, revoke = false) {
  return transaction(async tx => {
    const group = await ownedGroup(tx, userId, groupId);
    hostOnly(group, userId); editable(group);
    const token = revoke ? null : secret();
    const expiresAt = token ? new Date(Date.now() + 24 * 3600_000) : null;
    await tx.groupOrder.update({ where: { id: groupId }, data: { inviteHash: token ? digest(token) : null, inviteExpiresAt: expiresAt } });
    const url = new URL("/group-invite", config.APP_BASE_URL);
    if (token) url.hash = token;
    return { url: token ? url.href : null, expires_at: expiresAt?.toISOString() ?? null };
  });
}
export async function joinGroup(userId: string, token: string) {
  return transaction(async tx => {
    const group = requireValue(await tx.groupOrder.findFirst({
      where: { inviteHash: digest(token), inviteExpiresAt: { gt: new Date() }, closedAt: null, order: { is: null } },
      include: details
    }), "Active group invitation");
    const profile = await profileFor(tx, userId);
    if (profile.city !== group.city) throw new AppError("CITY_MISMATCH", "Set your delivery profile to the group’s city before joining.", 409);
    if (!group.members.some(member => member.userId === userId)) {
      if (group.members.length >= 12) throw new AppError("GROUP_FULL", "This group is full.", 409);
      await tx.groupMember.create({ data: { groupId: group.id, userId } });
      await tx.groupOrder.update({ where: { id: group.id }, data: { revision: { increment: 1 } } });
    }
    return { id: group.id };
  });
}
export async function removeGroupMember(userId: string, groupId: string, targetId: string) {
  await transaction(async tx => {
    const group = await ownedGroup(tx, userId, groupId);
    editable(group);
    if (targetId !== userId) hostOnly(group, userId);
    if (targetId === group.hostId) throw new AppError("HOST_REQUIRED", "The host can close the group instead.", 409);
    const removed = await tx.groupMember.deleteMany({ where: { groupId, userId: targetId } });
    if (removed.count) await tx.groupOrder.update({ where: { id: groupId }, data: { revision: { increment: 1 } } });
  });
}
export async function updateGroup(userId: string, groupId: string, budget?: number) {
  await transaction(async tx => {
    const group = await ownedGroup(tx, userId, groupId);
    hostOnly(group, userId); editable(group);
    if (budget !== undefined) restrictBudget(hostProfile(group), budget);
    await tx.groupOrder.update({ where: { id: groupId }, data: { revision: { increment: 1 },
      ...(budget !== undefined ? { budgetPaise: paise(budget) } : { closedAt: new Date(), inviteHash: null, inviteExpiresAt: null }) } });
  });
}
export async function editGroup(userId: string, groupId: string, input: z.output<typeof groupEdit>) {
  return transaction(async tx => {
    const group = await ownedGroup(tx, userId, groupId);
    editable(group); currentRevision(group, input.revision);
    const member = group.members.find(entry => entry.userId === userId)!;
    const existing = member.items.find(item => item.dishId === input.dish_id);
    if ((existing?.quantity ?? 0) === input.quantity) return groupView(group, userId);
    const key = { groupId, userId, dishId: input.dish_id };
    if (input.quantity) {
      const dish = requireValue(await tx.dish.findFirst({ where: { id: input.dish_id, restaurantId: group.restaurantId } }), "Group menu dish");
      const profile = await profileFor(tx, userId);
      if (!checkDish(group, profile, dish)) throw new AppError("GROUP_ITEM_RESTRICTED", "This item conflicts with your profile or group safety settings.", 409);
      if (input.quantity > (existing?.quantity ?? 0)) {
        const delta = (input.quantity - (existing?.quantity ?? 0)) * dish.pricePaise;
        const totals = progress(group);
        if (totals.subtotal + delta + config.DELIVERY_FEE_PAISE > Math.min(group.budgetPaise, totals.profile.budgetPaise) ||
            (totals.members.find(entry => entry.member.userId === userId)?.subtotal ?? 0) + delta > profile.budgetPaise) {
          throw new AppError("BUDGET_EXCEEDED", "This change would exceed the group or personal budget.", 409);
        }
        if (eta(totals.profile, group.restaurant, dish.prepMinutes) > (shared.parse(group.restrictions).max_eta ?? Infinity)) {
          throw new AppError("ETA_EXCEEDED", "This item exceeds the group’s delivery time limit.", 409);
        }
      }
      await tx.groupItem.upsert({ where: { groupId_userId_dishId: key }, create: { ...key, quantity: input.quantity },
        update: { quantity: input.quantity } });
    } else await tx.groupItem.delete({ where: { groupId_userId_dishId: key } });
    const next = await tx.groupOrder.update({ where: { id: groupId }, data: { revision: { increment: 1 } }, include: details });
    return groupView(next, userId);
  });
}
function snapshot(group: Group, totals: ReturnType<typeof progress>) {
  return digest(JSON.stringify([group.id, group.revision, group.restaurantId, totals.subtotal, totals.fee, totals.delivery,
    totals.members.map(({ member }) => [member.userId, member.user.profile?.revision,
      member.items.map(item => [item.dishId, item.quantity, item.dish.pricePaise])])]));
}
async function issueGroupQuote(tx: Prisma.TransactionClient, group: Group, totals: ReturnType<typeof progress>, stage: 1 | 2) {
  const raw = secret();
  const expiresAt = new Date(Date.now() + config.CONFIRMATION_TTL_SECONDS * 1000);
  await tx.groupConfirmation.create({ data: { hash: digest(raw), groupId: group.id, snapshot: snapshot(group, totals), stage, expiresAt } });
  return { confirmation_id: raw, stage, expires_at: expiresAt.toISOString(), revision: group.revision,
    total: (totals.subtotal + totals.fee) / 100, eta: totals.delivery };
}
function eligibleGroup(group: Group) {
  const totals = progress(group);
  if (totals.delivery === null) throw new AppError("EMPTY_CART", "Add a dish to the shared cart first.", 409);
  enforce(totals.checks);
  return { ...totals, delivery: totals.delivery };
}
export async function previewGroup(userId: string, groupId: string, revision: number) {
  return transaction(async tx => {
    const group = await ownedGroup(tx, userId, groupId);
    hostOnly(group, userId); editable(group); currentRevision(group, revision);
    return issueGroupQuote(tx, group, eligibleGroup(group), 1);
  });
}
export async function placeGroup(userId: string, groupId: string, input: z.output<typeof groupApprove>) {
  return transaction(async tx => {
    const group = await ownedGroup(tx, userId, groupId);
    hostOnly(group, userId); editable(group);
    const quote = await tx.groupConfirmation.findFirst({ where: { groupId, hash: digest(input.confirmation_id) } });
    const now = new Date();
    if (!quote || quote.stage !== input.stage || quote.usedAt || quote.expiresAt <= now) {
      throw new AppError("INVALID_CONFIRMATION", "Review the shared cart and request a new preview.", 409);
    }
    const totals = eligibleGroup(group);
    if (snapshot(group, totals) !== quote.snapshot) throw new AppError("GROUP_STALE", "The cart, profile or quote changed. Request a new preview.", 409);
    await tx.groupConfirmation.update({ where: { hash: quote.hash }, data: { usedAt: now } });
    if (totals.subtotal + totals.fee > 200_000 && input.stage === 1) {
      return await issueGroupQuote(tx, group, totals, 2);
    }
    const items = new Map<string, { dish: Dish; quantity: number }>();
    for (const item of totals.items) {
      items.set(item.dishId, { dish: item.dish, quantity: (items.get(item.dishId)?.quantity ?? 0) + item.quantity });
    }
    await tx.groupOrder.update({ where: { id: groupId }, data: { closedAt: now, inviteHash: null,
      inviteExpiresAt: null, revision: { increment: 1 } } });
    return { order: await writeOrder(tx, { userId, restaurant: group.restaurant, profile: totals.profile, items: [...items.values()],
      subtotalPaise: totals.subtotal, feePaise: totals.fee, delivery: totals.delivery, now, source: { groupId } }) };
  });
}
