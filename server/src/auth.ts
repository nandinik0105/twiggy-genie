import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { paise, profileInput } from "../../shared/policy.js";
import { config, db, transaction } from "./config.js";
import { AppError, requireValue } from "./errors.js";

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const secret = () => randomBytes(32).toString("base64url");
const cookie = "twiggy_session";
const credentials = z.object({
  email: z.email().max(254).transform(value => value.toLowerCase()),
  password: z.string().min(10).refine(value => Buffer.byteLength(value) <= 72, "Password must be at most 72 bytes")
});
const registerInput = credentials.extend({ name: z.string().trim().min(2).max(80) });
const userSelect = { id: true, name: true, email: true, evaluation: true, profile: true } as const;

export async function issueSession(userId: string, kind: "web" | "eval" | "connector" | "agent", seconds: number) {
  const token = secret();
  await db.session.create({ data: { hash: digest(token), userId, kind, expiresAt: new Date(Date.now() + seconds * 1000) } });
  return token;
}
export function requestToken(req: Request, bearerOnly = false) {
  const auth = req.get("authorization");
  if (auth) return /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(auth)?.[1];
  if (bearerOnly) return undefined;
  return req.get("cookie")?.split(/;\s*/).find(part => part.startsWith(cookie + "="))?.slice(cookie.length + 1);
}
export async function authenticate(req: Request, bearerOnly = false) {
  const token = requestToken(req, bearerOnly);
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new AppError("UNAUTHORIZED", "Sign in or provide a valid bearer token.", 401);
  const session = await db.session.findUnique({ where: { hash: digest(token) }, select: {
    kind: true, expiresAt: true, user: { select: userSelect }
  } });
  if (!session || session.expiresAt <= new Date() || (bearerOnly && session.kind === "web") ||
      (!bearerOnly && (session.kind === "agent" || session.kind === "connector"))) {
    throw new AppError("UNAUTHORIZED", "The session is missing or expired.", 401);
  }
  return session.user;
}

function setCookie(res: Response, token: string, maxAge: number) {
  res.cookie(cookie, token, { httpOnly: true, secure: new URL(config.APP_BASE_URL).protocol === "https:",
    sameSite: "strict", path: "/", maxAge });
}
export async function register(input: unknown, res: Response) {
  const data = registerInput.parse(input);
  try {
    const user = await db.user.create({ data: { name: data.name, email: data.email,
      passwordHash: await bcrypt.hash(data.password, 12), cart: { create: {} } }, select: userSelect });
    const seconds = 7 * 86400;
    setCookie(res, await issueSession(user.id, "web", seconds), seconds * 1000);
    return user;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("ACCOUNT_EXISTS", "An account already uses this email.", 409);
    }
    throw error;
  }
}
const placeholderHash = bcrypt.hash("unused-account-password", 12);
export async function login(input: unknown, res: Response) {
  const { email, password } = credentials.parse(input);
  const account = await db.user.findUnique({ where: { email } });
  const valid = await bcrypt.compare(password, account?.passwordHash ?? await placeholderHash);
  if (!account?.passwordHash || !valid) throw new AppError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  const seconds = 7 * 86400;
  setCookie(res, await issueSession(account.id, "web", seconds), seconds * 1000);
  return requireValue(await db.user.findUnique({ where: { id: account.id }, select: userSelect }), "Account");
}
export async function logout(req: Request, res: Response) {
  const token = requestToken(req);
  if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) await db.session.deleteMany({ where: { hash: digest(token) } });
  setCookie(res, "", 0);
}

export async function pruneExpiredCredentials(now = new Date()) {
  const expired = await db.session.findMany({ where: { expiresAt: { lte: now } }, select: { hash: true }, take: 500 });
  if (expired.length) await db.session.deleteMany({
    where: { hash: { in: expired.map(session => session.hash) }, expiresAt: { lte: now } }
  });
  const eligible = {
    evaluation: true, email: { endsWith: "@evaluation.invalid" }, passwordHash: null,
    createdAt: { lt: new Date(now.getTime() - 7 * 86400000) },
    sessions: { none: { expiresAt: { gt: now } } },
    chats: { none: { busyUntil: { gt: now } } },
    orders: { none: { status: { notIn: ["DELIVERED", "CANCELLED"] as ("DELIVERED" | "CANCELLED")[] } } }
  };
  const accounts = await db.user.findMany({ where: eligible, select: { id: true }, take: 100 });
  if (accounts.length) await db.user.deleteMany({ where: { ...eligible, id: { in: accounts.map(account => account.id) } } });
}
export async function cities() {
  const rows = await db.restaurant.findMany({ distinct: ["city"], orderBy: { city: "asc" }, select: { city: true } });
  return rows.map(row => row.city);
}
export async function normalizedProfile(input: unknown, evaluation = false) {
  const fields = profileInput.parse(input);
  const coords = await db.restaurant.aggregate({
    where: { city: { equals: fields.city, mode: "insensitive" } },
    _avg: { lat: true, lng: true }, _count: true
  });
  const restaurant = await db.restaurant.findFirst({ where: { city: { equals: fields.city, mode: "insensitive" } }, select: { city: true } });
  if (!restaurant || !coords._count) throw new AppError("CITY_UNAVAILABLE", "Select a city from the official catalogue.");
  if (!evaluation && !fields.address) throw new AppError("ADDRESS_REQUIRED", "Enter a delivery address.");
  return {
    city: restaurant.city, address: fields.address ?? `Competition demo location, ${restaurant.city}`,
    lat: fields.coordinates?.lat ?? coords._avg.lat, lng: fields.coordinates?.lng ?? coords._avg.lng,
    diet: fields.diet, allergens: fields.allergens, budgetPaise: paise(fields.budget),
    cuisines: fields.cuisines, spiceLevel: fields.spice_level ?? null, memoryEnabled: fields.memory_enabled
  };
}
export async function editProfile(userId: string, input: unknown) {
  const fields = await normalizedProfile(input);
  return transaction(async tx => {
    const profile = await tx.profile.upsert({
      where: { userId }, create: { ...fields, userId }, update: { ...fields, revision: { increment: 1 } }
    });
    await tx.cart.update({ where: { userId }, data: { revision: { increment: 1 } } });
    return profile;
  });
}
export async function evaluationToken(input: unknown) {
  const fields = await normalizedProfile(input, true);
  const token = secret();
  await db.user.create({ data: {
    name: "Evaluation user", email: `${randomUUID()}@evaluation.invalid`, evaluation: true,
    cart: { create: {} }, profile: { create: fields }, sessions: { create: {
      hash: digest(token), kind: "eval", expiresAt: new Date(Date.now() + 86400 * 1000)
    } }
  } });
  return { token };
}
