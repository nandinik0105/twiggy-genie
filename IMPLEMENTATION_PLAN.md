# Twiggy Genie implementation plan

1. Inspect the official archive, initialize the TypeScript workspace, import the verified catalogue, and implement persistent authentication and profiles.
2. Implement database-backed discovery, cart rules, immutable orders, expiring confirmations, and durable simulated delivery.
3. Register typed tools on the official MCP SDK and test authentication and commerce through an SDK client.
4. Connect Genie to MCP through an authenticated client, persist conversations, stream text and tool traces, and gate checkout on explicit user actions.
5. Build responsive public, account, chat, discovery, cart, tracking, integration and evaluation routes.
6. Run deterministic tests and evaluate the complete official suite when model credentials are available.
7. Add grounded memory, Hinglish and voice controls after core verification.
8. Document deployment and capture the running application. Public deployment and publication require authorization.

## Architecture and records

One Express service hosts Vite assets, REST, SSE and stateless Streamable HTTP. Prisma stores accounts, profiles, sessions, catalogue, carts, confirmation hashes, orders, lifecycle events, conversations and tool telemetry in PostgreSQL. Catalogue IDs follow the archive. Money is integer paise. Order rows retain immutable price and item snapshots. Preference memory aggregates completed orders and can be disabled or reset.

## API

- `GET /health`, `GET /api/cities`, `POST /api/eval/token`
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`
- `GET/PATCH /api/profile`, `DELETE /api/memory`
- `GET /api/restaurants`, `GET /api/restaurants/:id/menu`, `GET /api/dishes`
- `GET/PATCH /api/cart`, `POST /api/cart/preview`, `POST /api/orders`
- `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`, `GET /api/tracking`
- `GET/POST /api/chats`, `GET /api/chats/:id`, `POST /api/chats/:id/stream`
- `POST /mcp` for protocol initialization, discovery and tool calls

## MCP contracts

`search_restaurants` and `get_menu` return constrained catalogue matches. `add_to_cart`, `view_cart` and `update_cart` enforce ownership and current rules. `preview_order` returns a short-lived confirmation scoped to a validated snapshot. `place_order` consumes that confirmation and returns either an order or the next high-value confirmation. `track_order` and `cancel_order` operate on owned orders.

## Risks and acceptance

Authenticate all write boundaries and derive account ownership from the session. Use structured catalogue fields with descriptions excluded from MCP. Revalidate allergy, diet, budget, ETA, address and availability before checkout. Lock concurrent checkout with serializable transactions and a unique confirmation-to-order relation. A budget violation takes precedence over the extra confirmation rule, including official intent 5. Verify seed counts, mutation atomicity, rejection cases, SDK interoperability, delivery progression, mobile flows and ≥25 official evaluations or a documented provider blocker.

## Deployment

Run migrations and the official seed against managed PostgreSQL. Build static assets and run the long-lived Node service behind HTTPS with streaming enabled. Configure the public origin and model credentials, then verify health, token issuance and MCP tool execution on the actual host.
