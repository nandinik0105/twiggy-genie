import type { NextFunction, Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
import { filters } from "../../shared/policy.js";
import { authenticate } from "./auth.js";
import { db } from "./config.js";
import { AppError, failure } from "./errors.js";
import {
  addInput, cancelInput, cancelOrder, cartSchema, confirmationInput, discover, editCart, editInput, listOrders,
  menuInput, orderInput, orderSchema, placeOrder, placeSchema, previewInput, previewOrder, previewSchema,
  readCart, readOrder, restaurantSchema
} from "./commerce.js";

const errorSchema = z.object({ code: z.string(), message: z.string() });
const empty = z.object({});
function tool<I extends z.ZodObject, O extends z.ZodType>(
  name: string, description: string, input: I, output: O, readOnly: boolean,
  run: (userId: string, args: z.output<I>) => Promise<z.input<O>>
) {
  const shape = z.object({ ok: z.boolean(), data: output.optional(), error: errorSchema.optional() });
  return {
    name, description, input, readOnly,
    register(server: McpServer, userId: string) {
      const inputSchema: z.ZodObject = input;
      const outputSchema: z.ZodObject = shape;
      server.registerTool(name, { description, inputSchema, outputSchema, annotations: {
        readOnlyHint: readOnly, destructiveHint: !readOnly, openWorldHint: false
      } }, async raw => {
        const start = performance.now();
        let outcome = "OK";
        let result;
        try {
          const data = output.parse(await run(userId, input.parse(raw)));
          result = { ok: true, data };
        } catch (error) {
          const detail = failure(error);
          outcome = detail.code;
          result = { ok: false, error: { code: detail.code, message: detail.message } };
        }
        const durationMs = Math.round(performance.now() - start);
        console.info(JSON.stringify({ event: "mcp.tool", name, outcome, durationMs }));
        await db.toolRun.create({ data: { userId, name, outcome, durationMs } }).catch(() =>
          console.warn(JSON.stringify({ event: "mcp.telemetry_unavailable", name })));
        return { structuredContent: result, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
      });
    }
  };
}
export const tools = [
  tool("search_restaurants", "Find restaurants and matching dishes within the saved profile and all supplied constraints. Prices and budgets are in INR. Most calls should search accepting restaurants.", filters,
    z.object({ restaurants: z.array(restaurantSchema) }), true, async (userId, input) => ({ restaurants: await discover(userId, input) })),
  tool("get_menu", "Read a restaurant's eligible dishes, current availability and delivery estimates. Use an original restaurant ID.", menuInput,
    z.object({ restaurant: restaurantSchema }), true, async (userId, input) => {
      const [restaurant] = await discover(userId, input, input.restaurant_id);
      if (!restaurant) throw new AppError("NO_MATCH", "Restaurant does not match the supplied filters.", 404);
      return { restaurant };
    }),
  tool("add_to_cart", "Add a dish by original dish ID and quantity. Pass stricter order constraints when requested.", addInput,
    cartSchema, false, (userId, input) => editCart(userId, { ...input, operation: "add" })),
  tool("view_cart", "Read the signed-in user's cart and actual safety checks.", empty, cartSchema, true, readCart),
  tool("preview_order", "Validate the entire cart and issue a short-lived checkout confirmation. Never places an order.",
    previewInput, previewSchema, false, (userId, input) => previewOrder(userId, input.constraints, input.expected_revision, input.expected_restaurant_id)),
  tool("place_order", "Call only after explicit human approval for this preview. On HIGH_VALUE_CONFIRMATION_REQUIRED, show the total, obtain a second approval, then call with the new ID.", confirmationInput,
    placeSchema, false, (userId, input) => placeOrder(userId, input.confirmation_id, input.expected_stage)),
  tool("track_order", "Read the current simulated status and timeline of an owned order.", orderInput,
    orderSchema, true, (userId, input) => readOrder(userId, input.order_id)),
  tool("cancel_order", "Cancel an owned order before preparation starts. Obtain explicit permission first.", cancelInput,
    orderSchema, false, (userId, input) => cancelOrder(userId, input.order_id, input.reason)),
  tool("get_recent_orders", "Find the current user's active or recent orders when an order ID is missing. If multiple active orders match, ask which one.", z.object({
    scope: z.enum(["active", "recent"]).default("active")
  }), z.object({ orders: z.array(orderSchema) }), true, async (userId, input) => ({ orders: await listOrders(userId, 0, input.scope === "active") })),
  tool("update_cart", "Set quantity, remove, swap within an eligible cart, or clear on the user's request. For swap supply dish_id and replacement_dish_id.", editInput,
    cartSchema, false, editCart)
];

function serverFor(userId: string) {
  const server = new McpServer({ name: "twiggy-genie", version: "1.0.0" });
  for (const tool of tools) tool.register(server, userId);
  return server;
}

export async function connectMcpInProcess(userId: string) {
  const server = serverFor(userId);
  const client = new Client({ name: "twiggy-genie-client", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    return client;
  } catch (error) {
    await server.close();
    throw error;
  }
}

export async function authorizeMcp(req: Request, res: Response, next: NextFunction) {
  try {
    res.locals.mcpUserId = (await authenticate(req, true)).id;
  } catch (error) {
    const detail = failure(error);
    if (detail.status === 401) res.set("WWW-Authenticate", 'Bearer realm="Twiggy Genie"');
    res.status(detail.status).json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: detail.message } });
    return;
  }
  next();
}
export async function handleMcp(req: Request, res: Response) {
  if (req.method !== "POST") {
    res.set("Allow", "POST").status(405).end();
    return;
  }
  const server = serverFor(res.locals.mcpUserId);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { void server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
export async function connectMcp(endpoint: URL, token: string) {
  const client = new Client({ name: "twiggy-genie-client", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: {
    headers: { Authorization: `Bearer ${token}` }
  } }));
  return client;
}
export async function invoke(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 12000 });
  const parsed = z.object({ ok: z.boolean(), data: z.unknown().optional(), error: errorSchema.optional() }).safeParse(result.structuredContent);
  return parsed.success ? parsed.data : { ok: false as const, error: { code: "MCP_INVALID_RESULT", message: "Tool returned an invalid or rejected response." } };
}
