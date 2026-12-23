# Twiggy Genie developer report

The built service was verified locally at `http://localhost:3000`. The local evaluation token endpoint is `/api/eval/token` and the verified MCP endpoint is `/mcp`. This is a simulated food-ordering platform with no transactions or actual deliveries.

## Scope delivered

| Competition requirement | Result |
|---|---|
| M1 · Accounts and profiles | Registration, bcrypt password verification, fresh sessions on sign-in, logout and persistent delivery preferences. The public evaluation endpoint creates isolated users with hashed expiring bearer credentials. |
| M2 · Commerce and simulated lifecycle | Original-ID discovery and menus, revisioned carts, budget-aware edits, preview, placement, cancellation, order history, and durable events. |
| M3 · Authenticated remote MCP | All eight required tools and the additional `update_cart` tool verified through the official TypeScript SDK over Streamable HTTP. |
| M4 · Multi-turn agent | Configurable provider integration, streamed text, conversation state and genuine SDK tool routing. Gemini Flash-Lite was verified live using native streaming and MCP tool calls. |
| M5 · Deterministic guardrails | Shared REST/MCP rules for diet, allergen metadata, budget, ETA, hours, concurrent placement and both approval stages. |
| M6 · Official evaluations | All 40 official scenarios ran against Gemini Flash-Lite. The report records 34 passes, six failures and zero detected constraint violations. |

Additional functionality includes readable streamed tool traces, preference memory derived from delivered orders, authenticated tracking SSE, editable browser voice input, optional spoken replies, time-of-day meal context and explicit English/Hinglish approvals. The live suite exercised English prompts and returned some Hinglish responses. Browser microphone behavior was outside that suite. Group orders were deferred.

## Repository map

| Directory | Contents |
|---|---|
| `client/src/` | React pages, chat UI, Safety Shield, cart, tracking and styling |
| `server/src/` | Express routes, auth, deterministic commerce, MCP, model provider and simulator |
| `shared/` | Shared validation, dietary values, allergens and currency conversions |
| `prisma/` | PostgreSQL schema, migration and idempotent official dataset importer |
| `evals/` | Official-intent runner, JSON output and Markdown summary |
| `tests/` | Vitest unit and integration tests, and Playwright browser verification |
| `docs/screenshots/` | Captured desktop landing, authenticated Genie and mobile landing |
| `data/` | Archive layout instructions. The local official data is ignored by Git. |

## Startup and developer commands

Use the steps in [README.md](../README.md). Copy `.env.example` to `.env`, configure PostgreSQL and extract the official archive. Docker Compose starts a fully local development database when Docker is available.

```sh
docker compose up -d --wait
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run build
npm start
```

The verification workspace used an isolated portable PostgreSQL server on loopback because Docker Desktop was not running. The ignored local `.env` points to that instance. For live chat, configure `LLM_PROVIDER`, `LLM_API_KEY` and `LLM_MODEL` in the environment and restart. For a separate supported Postgres host, set `DATABASE_URL`, apply the migration and run the seed.

Use the integration page or `POST /api/eval/token` to obtain a bearer token. In MCP Inspector, choose Streamable HTTP and enter `http://localhost:3000/mcp` with `Authorization: Bearer TOKEN`. List tools and run `view_cart`.

## Actual verification

| Check | Recorded result |
|---|---|
| Build and type checking | Passed. The generated Vite bundle served from Express. |
| Database migration and seed | Passed. Seed reported 120 restaurants and 3,000 dishes with zero invalid rows on both imports. |
| `npm test` with `TEST_DATABASE=1` | 27 passed. The integration tests covered the exact token contract, account sessions, guardrails, simultaneous checkout, expiry, staleness, foreign confirmation rejection, the high-value stage and persisted delivery events. |
| `npm run test:browser` | 2 passed, desktop and mobile in Chrome. |
| Running server smoke check | Health was healthy, evaluation token issuance returned 200, the SDK listed nine tools and read the isolated cart, tracking emitted authenticated SSE, and anonymous tracking returned 401. |
| `npm run eval` | Gemini Flash-Lite attempted all 40 official scenarios. 34 passed (85%) and six failed. Mean latency was 14.59 s and P95 was 25.11 s. Aggregate provider usage was incomplete and no cost was estimated. |

The first SDK integration run failed on tool listing because Zod's normalization transform could not be serialized into JSON Schema. The tool-facing schemas now use plain wire shapes, and the guardrail code normalizes and compares allergen names. The rerun passed.

The [40-intent Flash-Lite report](../evals/results/official.md) is preserved as measured. Gemini 3.8 Flash timed out before its preflight completed. The [Helium baseline](../evals/results/helium-baseline.json) then attempted all 40 and recorded two passes and 36 rate-limit failures. Native streaming, request pacing and bounded provider retries were enabled for the Flash-Lite run.

Intent 5 requests high-value confirmation above ₹2,000 while its profile caps spending at ₹400. The budget guardrail refused the high-value cart. The official catalogue has no chicken biryani for Delhi or Pune, so intents 15 and 29 cannot submit that exact dish. The agent asks for consent before switching dishes. Intents 2 and 23 passed the [first targeted recheck](../evals/results/rechecks-first.md). Intent 34 passed the [dessert recheck](../evals/results/official-rechecks.md) after the evaluator recognized the supported Hinglish no-match outcome. These results are separate from the measured 40-intent score.

To reproduce testing, point `DATABASE_URL` at a separate seeded database, set `TEST_DATABASE=1`, and run `npm test`. Run `npm run test:browser` with a running build and Chrome installed. Run `npm run eval` once a real provider is configured. It writes `evals/results/official.json` and `evals/results/official.md`.

## Walkthrough

1. Register, choose the city, set a delivery address and declare diet, budget and allergens.
2. Discover a dish in the catalogue and add it. Point to the actual results shown by Genie Safety Shield.
3. Preview the full cart. Change a quantity and show that the earlier confirmation is stale. For orders above ₹2,000 within the profile cap, the first explicit approval yields a new confirmation ID and creates zero orders.
4. Confirm the valid preview and follow the simulated delivery events. The simulator computes catch-up events from persisted time and the saved acceleration factor.
5. Obtain a separate evaluation token and connect a real MCP client. Inspect the same cart/checkout contracts using the token's isolated account.
6. With a configured model, show a Genie ordering turn and its real MCP trace. Point out that the model has no placement tool or confirmation credential. The application dispatches placement through MCP after an explicit user action.

## Security review and handoff

- [Auth and account isolation](../server/src/auth.ts) covers credential hashing, token kinds, expiry and authenticated identity.
- [Guardrails](../server/src/guardrails.ts) covers explicit dietary compatibility, allergen normalization, budgets, Kolkata hours and Haversine ETA.
- [Commerce and checkout](../server/src/commerce.ts) covers rejection atomicity, canonical snapshots, approval consumption, order transactions and durable lifecycle updates.
- [MCP tool schemas](../server/src/mcp.ts) keep original descriptions out of untrusted tool data and expose typed results.
- [Genie consent](../server/src/agent.ts) binds approval to the pending stage in the owned conversation and prevents model-controlled checkout.
- [Application boundaries](../server/src/app.ts) cover exact browser origins, per-process limits, SSE ownership, and safe errors.

The deployment plan in [README.md](../README.md) targets a long-running HTTPS Node service with managed PostgreSQL. No public host or repository was published. The current evidence covers an official SDK client on loopback. Other clients and a public origin still require verification.

Codex implemented the application, generated the landing image, and performed the local checks above. Implementation decisions checked against the brief and real archive include alias normalization, integer paise, official IDs, one restaurant per cart, Kolkata hours and the choice to enforce the ₹400 saved cap in intent 5. The Git commits and test output provide the review trail. Independent human review is not recorded.
