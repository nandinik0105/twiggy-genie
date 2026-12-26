import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import express, { type ErrorRequestHandler, type Request, type Response } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { filters } from "../../shared/policy.js";
import { authenticate, cities, editProfile, evaluationToken, issueSession, login, logout, passwordRecoveryConfigured,
  register, requestPasswordReset, resetPassword } from "./auth.js";
import { chatInput, chatTurn, getChat } from "./agent.js";
import {
  cancelInput, cancelOrder, confirmationInput, discover, editCart, editInput, listOrders,
  orderPreferences, placeOrder, previewInput, previewOrder, readCart, readOrder
} from "./commerce.js";
import { config, db } from "./config.js";
import { AppError, failure } from "./errors.js";
import { modelConfigured, modelStatus, multilingualDictationConfigured, transcribeDictation } from "./llm.js";
import { authorizeMcp, handleMcp, tools } from "./mcp.js";
import { listNotifications, markNotificationsRead } from "./notifications.js";
import { recommendations } from "./recommendations.js";
import {
  createGroup, editGroup, getGroup, groupApprove, groupCreate, groupEdit, groupInvitation, groupJoin, groupMenu, groupPreview,
  groupSettings, joinGroup, listGroups, placeGroup, previewGroup, refreshGuestDeliveries, removeGroupMember, updateGroup
} from "./groups.js";
import { searchSuggestions } from "./suggestions.js";

function limiter(limit: number, windowMs = 15 * 60000) {
  return rateLimit({ limit, windowMs, standardHeaders: "draft-8", legacyHeaders: false,
    message: { code: "RATE_LIMITED", message: "Too many requests. Try again shortly." } });
}
function query(input: Request["query"]) {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (typeof value !== "string") throw new AppError("INVALID_QUERY", "Each filter must have one value.");
    if (["max_eta", "max_budget", "min_price", "max_price", "min_rating", "spice_level", "min_spice", "max_spice", "servings", "limit", "offset"].includes(key)) data[key] = Number(value);
    else if (key === "jain_friendly" || key === "open_now" || key === "nonveg_only") {
      if (value !== "true" && value !== "false") throw new AppError("INVALID_QUERY", "Boolean filters must be true or false.");
      data[key] = value === "true";
    } else if (key === "exclude_allergens") data[key] = value.split(",");
    else data[key] = value;
  }
  return filters.parse(data);
}
function sse(res: Response) {
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no"
  });
  res.flushHeaders();
  return (event: { type: string; [key: string]: unknown }) => {
    if (!res.destroyed && !res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
}
function requireJson(req: Request) {
  if (!req.is("application/json")) throw new AppError("JSON_REQUIRED", "Use application/json.", 415);
}
function signed(handler: (req: Request, res: Response, user: Awaited<ReturnType<typeof authenticate>>) => Promise<unknown>) {
  return async (req: Request, res: Response) => handler(req, res, await authenticate(req));
}
export function createApp({ mcpEndpoint }: { mcpEndpoint?: URL } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY_HOPS);
  const allowedOrigin = new URL(config.APP_BASE_URL).origin;
  const isMcpPath = (path: string) => /^\/mcp\/?$/i.test(path);
  const requireHttps = allowedOrigin.startsWith("https:");
  if (process.env.NODE_ENV === "production" && !requireHttps) throw new Error("Production APP_BASE_URL must use HTTPS.");
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: requireHttps ? [] : null } },
    strictTransportSecurity: requireHttps ? undefined : false }));
  app.use((req, res, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    res.set("X-Request-Id", requestId);
    if (req.path.startsWith("/api/") || isMcpPath(req.path)) res.set("Cache-Control", "no-store");
    res.on("finish", () => {
      if (process.env.NODE_ENV !== "test") console.info(JSON.stringify({ event: "http.request", requestId,
        method: req.method, status: res.statusCode, durationMs: Math.round(performance.now() - start) }));
    });
    const origin = req.get("origin");
    if (origin && origin !== allowedOrigin && (isMcpPath(req.path) || !["GET", "HEAD", "OPTIONS"].includes(req.method))) {
      res.status(403).json({ code: "ORIGIN_DENIED", message: "Request origin is not allowed." });
      return;
    }
    next();
  });
  const parseJson = express.json({ limit: "64kb" });
  const parseDictation = express.raw({ type: ["audio/webm", "audio/ogg", "audio/mp4"], limit: "512kb", inflate: false });
  app.post("/api/dictation", limiter(60), signed(async (req, res) => {
    const mimeType = req.is(["audio/webm", "audio/ogg", "audio/mp4"]);
    if (!mimeType) throw new AppError("INVALID_AUDIO_TYPE", "Use a supported audio recording.", 415);
    await new Promise<void>((resolve, reject) => parseDictation(req, res, error => error ? reject(error) : resolve()));
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new AppError("AUDIO_REQUIRED", "No audio was received.", 400);
    const controller = new AbortController();
    const disconnect = () => controller.abort();
    res.once("close", disconnect);
    try {
      const transcript = await transcribeDictation(req.body, mimeType === "audio/mp4" ? "audio/m4a" : mimeType,
        AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]));
      res.json({ transcript });
    } finally { res.off("close", disconnect); }
  }));
  app.all("/mcp", rateLimit({ windowMs: 15 * 60000, limit: 1500, standardHeaders: "draft-8", legacyHeaders: false,
    skip: req => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.ip ?? "") }),
    authorizeMcp,
    rateLimit({ windowMs: 15 * 60000, limit: 180, standardHeaders: "draft-8", legacyHeaders: false,
      keyGenerator: (_req, res) => res.locals.mcpUserId }),
    parseJson,
    handleMcp);
  app.use(parseJson);
  app.get("/live", (_req, res) => res.json({ status: "ok" }));
  app.get("/health", async (_req, res) => {
    try {
      await db.$queryRaw`SELECT 1`;
      res.json({ status: "ok", database: "reachable" });
    } catch {
      res.status(503).json({ status: "unavailable", database: "unreachable" });
    }
  });
  app.get("/ready", async (_req, res) => {
    try {
      const [restaurants, dishes] = await Promise.all([db.restaurant.count(), db.dish.count()]);
      const ready = restaurants >= 120 && dishes >= 3000;
      res.status(ready ? 200 : 503).json({ status: ready ? "ok" : "catalogue_not_ready",
        database: "reachable", catalogue: { restaurants, dishes }, ai: modelStatus(),
        password_recovery: passwordRecoveryConfigured() ? "configured" : "unconfigured",
        weather: config.WEATHER_ENABLED ? "configured" : "disabled" });
    } catch {
      res.status(503).json({ status: "unavailable", database: "unreachable", ai: modelStatus() });
    }
  });
  app.get("/api/cities", async (_req, res) => res.json({ cities: await cities() }));
  app.get("/api/integration", (_req, res) => res.json({
    endpoint: new URL("/mcp", config.APP_BASE_URL).href, tools: tools.map(({ name, description }) => ({ name, description })),
    model_configured: modelConfigured(),
    multilingual_dictation: multilingualDictationConfigured(),
    model_status: modelStatus(),
    provider: config.LLM_PROVIDER,
    gemini_request_interval_ms: config.LLM_PROVIDER === "gemini" ? config.GEMINI_REQUEST_INTERVAL_MS : null,
    model: modelConfigured() ? config.LLM_MODEL : null
  }));
  app.get("/api/evaluations", async (_req, res) => {
    try {
      const directory = resolve("evals/results");
      const names = (await readdir(directory)).filter(name =>
        /^(?:official(?:-[a-z0-9-]+)?|helium-baseline|rechecks?(?:-[a-z0-9-]+)?)\.json$/i.test(name));
      const reports = (await Promise.all(names.map(async name => {
        try {
          const value = JSON.parse(await readFile(resolve(directory, name), "utf8"));
          return value.status === "completed" ? { ...value, report_id: name.replace(/\.json$/, "") } : null;
        } catch { return null; }
      }))).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
      const latest = reports.find(report => !report.selected_intents && report.tested === report.official_intents);
      if (!latest) throw new Error("No completed official run");
      res.json({ ...latest, runs: reports.slice(0, 12).map(({ tasks: _tasks, ...report }) => report) });
    } catch {
      res.json({ status: "unavailable", message: "A live official evaluation report is not available." });
    }
  });
  const authLimiter = limiter(30);
  app.post("/api/auth/register", authLimiter, async (req, res) => { requireJson(req); res.status(201).json(await register(req.body, res)); });
  app.post("/api/auth/login", authLimiter, async (req, res) => { requireJson(req); res.json(await login(req.body, res)); });
  app.post("/api/auth/forgot-password", limiter(5), async (req, res) => {
    requireJson(req);
    await requestPasswordReset(req.body);
    res.json({ message: "If an account exists for this email address, a password-reset link will be sent." });
  });
  app.post("/api/auth/reset-password", limiter(15), async (req, res) => {
    requireJson(req);
    await resetPassword(req.body);
    res.status(204).end();
  });
  app.post("/api/auth/logout", async (req, res) => { requireJson(req); await logout(req, res); res.status(204).end(); });
  app.post("/api/eval/token", limiter(120), async (req, res) => { requireJson(req); res.json(await evaluationToken(req.body)); });

  app.get("/api/profile", signed(async (_req, res, user) => res.json(user)));
  app.patch("/api/profile", signed(async (req, res, user) => { requireJson(req); res.json(await editProfile(user.id, req.body)); }));
  app.get("/api/memory", signed(async (_req, res, user) => res.json(await orderPreferences(user.id))));
  app.get("/api/recommendations", signed(async (_req, res, user) => res.json(await recommendations(user.id))));
  app.delete("/api/memory", signed(async (_req, res, user) => {
    await db.profile.updateMany({ where: { userId: user.id }, data: { memorySince: new Date() } });
    res.status(204).end();
  }));
  app.post("/api/integration/token", authLimiter, signed(async (req, res, user) => {
    requireJson(req);
    res.json({ token: await issueSession(user.id, "connector", 3600), expires_in: 3600 });
  }));
  app.delete("/api/integration/tokens", signed(async (_req, res, user) => {
    await db.session.deleteMany({ where: { userId: user.id, kind: "connector" } });
    res.status(204).end();
  }));
  app.get("/api/restaurants", signed(async (req, res, user) => res.json({ restaurants: await discover(user.id, query(req.query)) })));
  app.get("/api/search/suggestions", signed(async (req, res, user) => {
    const { q: raw, ...filter } = req.query;
    const q = z.string().trim().min(2).max(100).parse(raw);
    res.json({ suggestions: await searchSuggestions(user.id, q, query(filter)) });
  }));
  app.get("/api/restaurants/:id/menu", signed(async (req, res, user) => {
    const [restaurant] = await discover(user.id, query(req.query), String(req.params.id));
    if (!restaurant) throw new AppError("NO_MATCH", "Restaurant does not match the filters.", 404);
    res.json({ restaurant });
  }));
  app.get("/api/dishes", signed(async (req, res, user) => {
    const search = query(req.query);
    const rows = await discover(user.id, { ...search, offset: 0, limit: 30 }, undefined, 25);
    res.json({ dishes: rows.flatMap(restaurant => restaurant.matching_dishes.map(dish => ({
      ...dish, restaurant_id: restaurant.restaurant_id, restaurant: restaurant.name
    }))).slice(search.offset, search.offset + search.limit) });
  }));
  app.get("/api/cart", signed(async (_req, res, user) => res.json({ ...await readCart(user.id), account_id: user.id })));
  app.get("/api/groups", signed(async (_req, res, user) => res.json({ groups: await listGroups(user.id) })));
  app.post("/api/groups", limiter(60), signed(async (req, res, user) => {
    requireJson(req);
    res.status(201).json(await createGroup(user.id, groupCreate.parse(req.body)));
  }));
  app.post("/api/groups/join", limiter(60), signed(async (req, res, user) => {
    requireJson(req);
    res.json(await joinGroup(user.id, groupJoin.parse(req.body).token));
  }));
  app.get("/api/groups/:groupId", signed(async (req, res, user) => res.json(await getGroup(user.id, String(req.params.groupId)))));
  app.get("/api/groups/:groupId/menu", signed(async (req, res, user) => res.json({ dishes: await groupMenu(user.id, String(req.params.groupId)) })));
  app.patch("/api/groups/:groupId", signed(async (req, res, user) => {
    requireJson(req);
    await updateGroup(user.id, String(req.params.groupId), groupSettings.parse(req.body).budget);
    res.status(204).end();
  }));
  app.post("/api/groups/:groupId/close", signed(async (req, res, user) => {
    requireJson(req);
    await updateGroup(user.id, String(req.params.groupId));
    res.status(204).end();
  }));
  app.post("/api/groups/:groupId/invitation", signed(async (req, res, user) => {
    requireJson(req);
    res.json(await groupInvitation(user.id, String(req.params.groupId)));
  }));
  app.delete("/api/groups/:groupId/invitation", signed(async (req, res, user) => {
    await groupInvitation(user.id, String(req.params.groupId), true);
    res.status(204).end();
  }));
  app.delete("/api/groups/:groupId/members/:memberId", signed(async (req, res, user) => {
    await removeGroupMember(user.id, String(req.params.groupId), String(req.params.memberId));
    res.status(204).end();
  }));
  app.patch("/api/groups/:groupId/items", signed(async (req, res, user) => {
    requireJson(req);
    res.json(await editGroup(user.id, String(req.params.groupId), groupEdit.parse(req.body)));
  }));
  app.post("/api/groups/:groupId/preview", signed(async (req, res, user) => {
    requireJson(req);
    res.json(await previewGroup(user.id, String(req.params.groupId), groupPreview.parse(req.body).revision));
  }));
  app.post("/api/groups/:groupId/checkout", signed(async (req, res, user) => {
    requireJson(req);
    const result = await placeGroup(user.id, String(req.params.groupId), groupApprove.parse(req.body));
    res.status("order" in result ? 201 : 200).json(result);
  }));
  app.patch("/api/cart", signed(async (req, res, user) => { requireJson(req); res.json(await editCart(user.id, editInput.parse(req.body))); }));
  app.post("/api/cart/preview", signed(async (req, res, user) => {
    requireJson(req);
    const input = previewInput.parse(req.body ?? {});
    res.json(await previewOrder(user.id, input.constraints, input.expected_revision, input.expected_restaurant_id));
  }));
  app.post("/api/orders", signed(async (req, res, user) => {
    requireJson(req);
    const result = await placeOrder(user.id, confirmationInput.parse(req.body).confirmation_id);
    res.status("order_id" in result ? 201 : 200).json(result);
  }));
  app.get("/api/orders", signed(async (req, res, user) => {
    const offset = z.coerce.number().int().min(0).max(3000).default(0).parse(req.query.offset);
    res.json({ orders: await listOrders(user.id, offset) });
  }));
  app.get("/api/orders/:id", signed(async (req, res, user) => res.json(await readOrder(user.id, String(req.params.id)))));
  app.get("/api/notifications", signed(async (_req, res, user) => {
    await Promise.all([listOrders(user.id, 0, true), refreshGuestDeliveries(user.id)]);
    res.json(await listNotifications(user.id));
  }));
  app.patch("/api/notifications", signed(async (req, res, user) => {
    requireJson(req);
    const input = z.union([z.strictObject({ id: z.string().min(1).max(100) }), z.strictObject({ all: z.literal(true) })]).parse(req.body);
    await markNotificationsRead(user.id, "id" in input ? input.id : undefined);
    res.status(204).end();
  }));
  app.post("/api/orders/:id/cancel", signed(async (req, res, user) => {
    requireJson(req);
    const input = cancelInput.parse({ ...req.body, order_id: req.params.id });
    res.json(await cancelOrder(user.id, input.order_id, input.reason));
  }));
  app.get("/api/tracking", limiter(120), signed(async (req, res, user) => {
    const orderId = z.string().max(100).optional().parse(req.query.order_id);
    const read = async () => orderId ? [await readOrder(user.id, orderId)] : await listOrders(user.id);
    const orders = await read();
    const send = sse(res);
    let previous = JSON.stringify(orders);
    let active = false;
    send({ type: "orders", orders });
    const timer = setInterval(async () => {
      if (active || res.destroyed) return;
      active = true;
      try {
        await authenticate(req);
        const next = await read();
        const data = JSON.stringify(next);
        if (data !== previous) { previous = data; send({ type: "orders", orders: next }); }
        else res.write(": heartbeat\n\n");
      } catch (error) {
        send({ type: "error", code: failure(error).code });
        res.end();
      } finally { active = false; }
    }, 3000);
    const rollover = setTimeout(() => res.end(), 60000);
    res.once("close", () => { clearInterval(timer); clearTimeout(rollover); });
  }));
  app.get("/api/chats", signed(async (_req, res, user) => res.json({ chats: await db.chat.findMany({
    where: { userId: user.id }, select: { id: true, title: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 30
  }) })));
  app.post("/api/chats", limiter(120), signed(async (req, res, user) => {
    requireJson(req);
    res.status(201).json(await db.chat.create({ data: { userId: user.id }, select: { id: true, title: true } }));
  }));
  app.get("/api/chats/:id", signed(async (req, res, user) => res.json(await getChat(user.id, String(req.params.id)))));
  app.delete("/api/chats/:id", signed(async (req, res, user) => {
    const where = { id: String(req.params.id), userId: user.id };
    const removed = await db.chat.deleteMany({
      where: { ...where, OR: [{ busyUntil: null }, { busyUntil: { lt: new Date() } }] }
    });
    if (!removed.count) {
      const chat = await db.chat.findFirst({ where, select: { id: true } });
      if (chat) throw new AppError("CHAT_UNAVAILABLE", "Wait for Genie to finish responding, then try deleting again.", 409);
      throw new AppError("NOT_FOUND", "Conversation was not found.", 404);
    }
    res.status(204).end();
  }));
  app.post("/api/chats/:id/stream", limiter(150), signed(async (req, res, user) => {
    requireJson(req);
    const input = chatInput.parse(req.body);
    const chatId = String(req.params.id);
    if (!await db.chat.findFirst({ where: { id: chatId, userId: user.id }, select: { id: true } })) {
      throw new AppError("NOT_FOUND", "Conversation was not found.", 404);
    }
    const port = req.socket.localPort;
    const endpoint = mcpEndpoint ?? (port ? new URL(`http://127.0.0.1:${port}/mcp`) : undefined);
    if (!endpoint) throw new AppError("INTERNAL_ERROR", "The MCP endpoint is unavailable.", 500);
    const send = sse(res);
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const timer = setInterval(() => { if (!res.destroyed) res.write(": heartbeat\n\n"); }, 10000);
    try {
      await chatTurn(user.id, chatId, input, endpoint, send, controller.signal);
    } catch (error) {
      const detail = failure(error);
      send({ type: "error", code: detail.code, message: detail.message });
    } finally {
      clearInterval(timer);
      res.end();
    }
  }));
  app.use(["/api", "/mcp"], (_req, res) => res.status(404).json({ code: "NOT_FOUND", message: "Endpoint not found." }));
  const dist = resolve("dist");
  if (existsSync(resolve(dist, "index.html"))) {
    app.use(express.static(dist, { index: false }));
    app.get("/{*path}", (req, res, next) => {
      if (req.accepts("html")) res.sendFile("index.html", { root: dist });
      else next();
    });
  }
  const errors: ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) { next(error); return; }
    if (error instanceof SyntaxError && "body" in error) {
      const message = "Request body must be valid JSON.";
      res.status(400).json(isMcpPath(req.path)
        ? { jsonrpc: "2.0", id: null, error: { code: -32700, message } }
        : { code: "INVALID_JSON", message });
      return;
    }
    if (error?.type === "entity.too.large") {
      const message = req.path === "/api/dictation" ? "This recording is too large. Try a shorter request." : "Request body exceeds 64 KB.";
      res.status(413).json({ code: "REQUEST_TOO_LARGE", message });
      return;
    }
    const { status, ...detail } = failure(error);
    if (status === 500) console.error(JSON.stringify({ event: "http.failed", code: detail.code, requestId: res.get("X-Request-Id") }));
    res.status(status).json(detail);
  };
  app.use(errors);
  return app;
}
