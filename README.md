# Twiggy Genie

Twiggy Genie is an India AI Open competition demo for finding food, checking it against a delivery profile, and placing a simulated order from chat or an external MCP client. The service uses the official competition catalogue. No payments are collected and no food is delivered.

- **Genie** streams real model responses, catalogue cards and sanitized tool activity. Checkout uses an explicit approval turn or button.
- **Commerce** provides restaurant discovery, menus, a versioned cart, preview, checkout, cancellation, history and live simulated tracking.
- **Genie Safety Shield** shows deterministic diet, declared allergen, budget, estimated delivery and availability checks.
- **MCP** exposes the same commerce services over authenticated Streamable HTTP with typed input and output.
- **Preferences** use prior completed orders when enabled and can be reset. Type in English, Hindi, or Hinglish, or use the microphone to create an editable draft. When multilingual dictation is available, Gemini processes the audio clip. Review the transcript before sending.

## Screenshots

![Twiggy Genie landing page running locally](docs/screenshots/landing.png)

![Signed-in Genie dashboard running locally](docs/screenshots/genie.png)

[Mobile landing page](docs/screenshots/mobile.png)

## Local setup

Use Node.js 22.12+ or 24, npm, and PostgreSQL. The compose file starts a local-only development database. An existing PostgreSQL instance works with an appropriate `DATABASE_URL`.

1. Download the [official competition archive](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) and extract it into `data/`. Verify `data/twiggy_genie_v1/README.md`, `restaurants.json`, `dishes.json` and `intents.json` are present.
2. Copy `.env.example` to `.env`. Set `APP_BASE_URL=http://localhost:3000` when serving the built application from Express.
3. Run the following commands from the repository root.

```sh
docker compose up -d --wait
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run build
npm start
```

Open [the local application](http://localhost:3000). For frontend hot reload, set `APP_BASE_URL=http://localhost:5173` and run `npm run dev` and `npm run dev:client` in separate terminals. Vite proxies API and streaming requests to port 3000.

Set `LLM_PROVIDER` to `gemini`, `groq` or `openrouter`. Set `LLM_API_KEY` and `LLM_MODEL` to a tool-calling model available on that account. Browse, manual checkout and external MCP work independently of the built-in model configuration.

On Windows, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/gemini-local.ps1 -StoreKey` to enter a Gemini key at a masked prompt. If terminal paste fails, copy the raw key in Google AI Studio and add `-FromClipboard` to the store command. The script validates the raw key's format and saves it under the current Windows user's local application data directory using DPAPI. To start Twiggy Genie with that key, run the command without a store flag. The default model is `gemini-3.5-flash-lite`. Use `-Model` to select another Gemini model. Run `npm run eval` against the started service to evaluate all official intents.

Set `GEMINI_REQUEST_INTERVAL_MS` in the environment that starts the service to pace native Gemini requests. The example uses 4,250 ms. For a five-request-per-minute project, use 12,250 ms. The 40-intent run can take several minutes because some intents make multiple provider requests.

### Existing Windows workspace PostgreSQL

For the portable PostgreSQL cluster in `.local/pgdata`, run the following once while PostgreSQL is stopped. It keeps the existing database and writes separate runtime and administration credentials to the current account's DPAPI-protected local application data directory.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/postgres-local.ps1 -SecureExistingCluster
```

Start PostgreSQL and Twiggy Genie in separate terminals.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/postgres-local.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/gemini-local.ps1
```

The PostgreSQL launcher listens on `127.0.0.1:55439` and requires SCRAM authentication. The Gemini launcher loads the saved runtime database URL and API key into the app process. Keep those values out of `.env` for this setup. Use `scripts/postgres-local.ps1 -Migrate` for migrations with the separate administration credential. Deployments and other database hosts can continue to supply their own `DATABASE_URL`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `APP_BASE_URL`, `PORT` | Public origin and local HTTP listening port |
| `HOST` | Listener binding, loopback in development and all interfaces in production |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` | Chat Completions-compatible model settings |
| `DATASET_DIR` | Directory containing the exact official JSON files |
| `CONFIRMATION_TTL_SECONDS` | Approval lifetime, 300 seconds by default |
| `ORDER_SIMULATION_SPEED` | Time acceleration factor, use 90 for a demo |
| `TRAVEL_SPEED_KMH` | Straight-line ETA speed, 22 km/h by default |
| `DELIVERY_FEE_PAISE` | Fee included in budget checks, zero by default |
| `TRUST_PROXY_HOPS` | Exact trusted reverse proxy hops, zero by default |

Sessions use opaque cryptographically random credentials with only hashes in the session table. The service does not require a JWT signing or shared authentication secret.

## MCP integration

The endpoint is `/mcp` on the same origin. Send `Authorization: Bearer TOKEN` on every request. Sign into the integration page to create a one-hour connector token or use the public isolated evaluation endpoint.

```sh
curl -X POST http://localhost:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

The response is `{"token":"…"}`. The four diets are `veg`, `jain`, `eggetarian` and `nonveg`. Each call creates a fresh profile and cart. The evaluation token lasts 24 hours. When no coordinates are provided, the city’s catalogue coordinate average is used for estimates. A missing evaluation address uses a labeled demo address for that city.

Run `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, enter `http://localhost:3000/mcp`, and set the Authorization header to `Bearer TOKEN`. Connect, list tools and call `view_cart`. The SDK integration test exercises initialization, tool discovery and all eight required tools. Consumer OAuth integrations are outside the implemented contract.

MCP results have `ok` and either typed `data` or an `error` with `code` and `message`. The response also includes standard text content containing the structured result.

| Tool | Arguments and outcome |
|---|---|
| `search_restaurants` | Optional `query`, `city`, `cuisine`, `diet`, `jain_friendly`, `max_price`, `max_budget`, `max_eta`, `min_rating`, `spice_level`, `exclude_allergens`, `open_now`, `limit`, `offset`. Returns matching dishes, restaurant rating, availability and ETA. |
| `get_menu` | `restaurant_id` and the same optional filters. Returns structured menu entries with original dish IDs, prices, allergens, diet and ETA. |
| `add_to_cart` | `dish_id`, optional `quantity` defaulting to 1 and optional `constraints`. Returns the updated quote. |
| `view_cart` | No arguments. Returns current items, totals, constraints, remaining budget, ETA and safety checks. |
| `update_cart` | `operation` of add, set, remove, swap or clear. Uses `dish_id`, `replacement_dish_id`, `quantity` and `constraints` as applicable. Returns cart state. |
| `preview_order` | Optional `constraints`. Returns `confirmation_id`, expiry, cart, total, ETA and the high-value indicator. |
| `place_order` | Required `confirmation_id`. Returns the saved order or `HIGH_VALUE_CONFIRMATION_REQUIRED` with a new confirmation ID. |
| `track_order` | `order_id`. Returns the simulated status and event timeline. |
| `cancel_order` | `order_id` and optional `reason`. Available before preparation. |
| `get_recent_orders` | Optional `scope` of `active` or `recent`. Returns eligible orders owned by the authenticated account. |

Order constraints accept `max_budget` (INR), `max_eta` (minutes), `diet`, `jain_friendly`, `exclude_allergens`, and a `min_spice` or `max_spice` rating between 0 and 5. Temporary restrictions attach to the current order draft. An explicit “start over” or clearing the cart removes temporary limits. Saved dietary and allergen preferences still apply. An unclear allergen blocks checkout until the user clarifies it. Every subsequent conversational request revokes an earlier quote through the versioned cart.

To order through an external MCP assistant, display the full preview and obtain explicit human consent before using its ID. For totals above ₹2,000, display the total again and use the second ID only after a distinct approval. External MCP clients are responsible for collecting human approval in their own interface.

## Testing and evaluation

```sh
npm test
```

For full integration coverage, point `DATABASE_URL` at an **isolated, seeded test database** and set `TEST_DATABASE=1` before running `npm test`. Integration tests temporarily modify a few catalogue fields and restore them. Run `npm run test:browser` against the built application with Chrome available. Set `E2E_BASE_URL` for a different test origin.

Start an instance with a real model before running `npm run eval`. The runner submits all 40 official requests through the chat endpoint and checks catalogue evidence, cart, approvals and orders. It records outcome categories, P50/P95 latency, provider usage and estimated standard text list price when available. Set `EVAL_BASE_URL` to target a separate instance. Run while catalogue restaurants are open in Asia/Kolkata. The [historical 34/40 report](evals/results/official.md) is preserved. Intent 5 has a ₹400 saved cap and expects high-value confirmation above ₹2,000. The cap remains authoritative.

To reproduce a targeted recheck, run `npm run eval -- --intents=2` or supply a comma-separated list. Every run writes its own timestamped JSON and Markdown reports in `evals/results/`.

The **production run passed 36/40 (90%)**, with zero detected constraint violations on Gemini 3.5 Flash-Lite and a P95 latency of 27.51 seconds. The earlier clean-commit local run passed 33/40. [Production run](evals/results/official-2026-12-24T14-53-09-795Z-fea09d57.md) · [Earlier local run](evals/results/official-2026-12-24T06-52-48-517Z-b308b10f.md).

The complete isolated automated suite passed 58 tests with zero skips. Desktop and mobile Chrome passed onboarding, checkout, tracking, cancellation, memory controls and account switching in CI. Public Chrome, live Gemini, and the official MCP SDK were verified separately. [Developer report](docs/DEVELOPER_REPORT.md).

## Deployment

The public production application uses Vercel Hobby and the dedicated `twiggy_genie` database on Neon. Use `GET /ready` to check catalogue readiness. [Public demo](https://twiggy-genie-eight-beige.vercel.app) · [Public MCP endpoint](https://twiggy-genie-eight-beige.vercel.app/mcp) · [Readiness](https://twiggy-genie-eight-beige.vercel.app/ready).

The deployment runbook covers the protected environment, direct migration, seed verification, and public endpoint checks. The Render Blueprint is also available for long-running Node hosting. [Deployment runbook](docs/DEPLOYMENT.md) · [Competition demo script](docs/DEMO.md).

## Architecture and limitations

See [ARCHITECTURE.md](ARCHITECTURE.md) for service boundaries, transaction guarantees and diagrams, and the [developer report](docs/DEVELOPER_REPORT.md) for local verification and the walkthrough. The catalogue check uses declared allergen metadata. Cross-contact remains possible. Travel is a straight-line estimate from catalogue and profile coordinates with a fixed fallback. Group invitations and actual fulfillment are outside the demo.

Codex assisted with archive inspection, planning, implementation, generated landing photography, test authoring and local checks. Review the code and Git history before competition submission. The design decisions recorded in the plan and architecture were checked against the supplied brief and observed dataset. No independent human review is recorded.

## Product and safety update

The catalogue is matched against the competition archive and production Neon field by field using normalized digests. See [dataset verification](DATASET_VERIFICATION.md) and [competition completion audit](FINAL_AUDIT.md).

Explore has keyboard-accessible autocomplete for actual restaurants, dishes and cuisines. Genie preserves firm request-specific spice constraints and recognizes additional approval and Hinglish allergy phrases. The delivery timeline appears in the relevant conversation, and the notification bell shows persisted simulated order activity.

Genie ranks eligible dishes for five Asia/Kolkata meal periods. Optional Open-Meteo weather uses the delivery city and falls back when the feed is unavailable. Password recovery uses Resend and requires a verified sender domain with Production variables. See [deployment setup](docs/DEPLOYMENT.md).

[Explore autocomplete screenshot](docs/screenshots/explore.png) · [Genie workspace screenshot](docs/screenshots/genie.png) · [Mobile homepage screenshot](docs/screenshots/mobile.png).

## Latest measured official run

Gemini 3.5 Flash-Lite passed **37 of 40 official intents (92.5%)** with zero detected constraint violations. The run made 115 provider requests and averaged 2.13 MCP tool calls per intent. Mean latency was 14.41 seconds, P50 was 12.90 seconds and P95 was 25.32 seconds. The provider reported 530,787 input tokens and 11,715 output tokens. Those observed tokens correspond to a $0.188524 standard paid list-price estimate. Complete usage and actual charges were unavailable. [Full report](evals/results/official-2026-12-25T18-30-24-456Z-714abfc2.md) · [Gemini pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite).

This full run used real Gemini, real authenticated MCP, untouched official fixtures and isolated PostgreSQL with an Asia/Kolkata daytime test clock. It started before the release commit with code changes in the working tree. The previous 36/40 public result remains the measured production benchmark. Intent 5 conflicted with the saved budget. Intents 15 and 29 requested an exact dish absent in their selected cities.

## Group orders

Open **Group orders**, choose a restaurant, and set a combined budget. Generate a 24-hour invitation link and send it to the people you want to join. Each guest signs in with a delivery profile in the same city, joins the group, and manages their own dishes in the live shared cart. The host sees the combined total and approves checkout. An order above ₹2,000 requires a second approval.

Explore includes closed restaurants by default with ordering disabled. Use **Open now** for immediate ordering. Both individual and group checkout use the official opening hours in Asia/Kolkata. [Group-order walkthrough](docs/DEMO.md).
