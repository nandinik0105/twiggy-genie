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

## Historical verification at `978ef8f`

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

## Competition readiness verification

The separate loopback test database was migrated and seeded with all 120 restaurants and 3,000 dishes. Type checking and the production build passed. All 57 automated tests passed with `TEST_DATABASE=1`, including 25 integration tests, with zero skips. Desktop and mobile Chrome both passed onboarding, catalogue browsing, checkout, tracking, cancellation, cross-tab cart updates, account switching and memory disable/reset checks. The clean production dependency audit reported zero vulnerabilities. The first public GitHub Actions run passed build, migration, catalogue seeding, integration tests and browser tests. [Actions run for `0b2a0b2`](https://github.com/nandinik0105/twiggy-genie/actions/runs/51530579032).

The [clean-commit official run](../evals/results/official-2026-12-24T06-52-48-517Z-b308b10f.md) attempted all 40 intents on Gemini 3.5 Flash-Lite through the seeded loopback application. It recorded **33 passes, seven failures and zero detected constraint violations**. Mean latency was 12.27 seconds, P50 was 13.14 seconds, P95 was 21.67 seconds, and mean tool calls per intent were 2.2. The provider reported 531,027 input and 9,082 output tokens, with partial usage on at least one task. The observed standard list-price estimate was $0.182013. Complete usage and the actual billed cost were unavailable. The evaluated commit was `0b2a0b2` with a clean working tree.

The [earlier December 24 official run](../evals/results/official-2026-12-24T06-31-40-515Z-3bb49093.md) independently recorded 33/40 and zero detected constraint violations. Mean latency was 15.64 seconds, P95 was 34.58 seconds and the observed token list-price estimate was $0.197811. It ran with a dirty working tree on baseline commit `978ef8f`.

In the clean-commit run, intent 5 conflicted with the saved budget and intents 15 and 29 requested dishes missing from the original catalogue in the specified cities. Post-run transcript inspection confirmed explicit allergy-related refusals in intents 17, 31, 38 and 40. The scorer missed those wordings and recorded failures. Regression tests cover each refusal form and continue to require an empty cart and no preview for a refusal to pass. Genie now asks before searching another cuisine under the same allergen restrictions and explains when a filtered search has no eligible matches.

The [initial smoke](../evals/results/recheck-2026-12-24T06-30-01-417Z-937e8f64.md) passed 3 of 3. The [post-fix recheck](../evals/results/recheck-2026-12-24T06-45-36-154Z-ea6d37af.md) passed 3 of 4. Intent 31 remained a failed refusal-or-alternative check. Each targeted result is independent of both full official runs. A separate live Gemini ₹2,744 checkout created zero orders after the first approval and one after the second approval in Hinglish. Genie tracked and cancelled that order without a supplied ID. The official MCP TypeScript SDK listed ten tools including all eight mandatory tools. The unauthenticated MCP request returned HTTP 401.

An [intermediate allergy recheck](../evals/results/recheck-2026-12-24T07-01-08-663Z-3a9e7357.md) passed intent 17. Intent 31 still omitted the soy restriction. After the final agent and scorer changes, the [live allergy recheck](../evals/results/recheck-2026-12-24T07-03-44-838Z-13b6b4ae.md) passed all four selected intents, with zero detected violations. The stored official full-run score remains 33/40.

A separate live test used the exact request “Order vegetarian food under ₹300.” Gemini displayed a ₹272 peanut-excluded vegetarian preview. “Yes.” created exactly one order. After simulated delivery, the next conversation recalled dish `D1815`, revalidated it at ₹272, and displayed a new preview awaiting approval. This test used synthetic data and a faster local simulator.

| Competition item | Readiness |
|---|---|
| M1 · Accounts and profiles | Verified on public HTTPS, including signup, login, a secure session cookie, persisted profile, and isolated evaluation accounts. |
| M2 · Commerce and lifecycle | Verified in production, including discovery, cart isolation, simulated checkout, high-value confirmation, cancellation and SSE reconnection. |
| M3 · Remote authenticated MCP | All eight mandatory tools exercised on the public HTTPS endpoint using the official SDK. Anonymous, invalid-token and cross-account requests were rejected. |
| M4 · Real multi-turn agent | Verified with live Gemini, contextual confirmation and backend order state. The official run records remaining failed intents. |
| M5 · Backend guardrails | Verified through database regressions and the official run. The ₹400 cap for intent 5 remained effective. |
| M6 · Official evaluation | Production passed 36 of all 40 intents. Full runs and targeted rechecks are versioned separately. |
| G1 · Streaming and traces | Verified locally through Genie and its tool observations. |
| G2 · Preference memory | Verified live repeat ordering and current-price and safety checks. Delivered-only recall, isolation, disable and reset passed in automated tests. |
| G3 · Live tracking | A public SSE stream delivered a cancellation and a reconnect returned that persisted status. Restart recovery also passed in local integration tests. |
| Hinglish | Live Gemini checkout and second approval verified. Broader Hinglish dialogue coverage remains. |
| Voice | Editable transcripts and language selection are available. Microphone and synthesis on public HTTPS await verification. |
| Time-of-day recommendations | Existing Kolkata-time meal context is available. Dedicated live coverage remains. |
| Group ordering | Deferred. |
| Public deployment | Vercel Hobby and the existing Neon Free production branch are live. |

## Production verification

The public Vercel deployment, built from `cdc2744`, reached READY. Production uses the existing Neon `production` branch and its dedicated `twiggy_genie` database, owned by `neondb_owner`. Prisma applied the existing initial migration. Two seed runs produced the same catalogue fingerprint, with 120 restaurants, 3,000 dishes, six cities, zero orphan dishes, and zero restaurants without dishes. The original dataset marks 111 restaurants available, subject to their scheduled hours. Both credentials are sensitive Vercel variables scoped to Production. [Public demo](https://twiggy-genie-eight-beige.vercel.app) · [Production build](https://vercel.com/nandinik0105s-projects/twiggy-genie/2kVdMzsFD7pKKq84LJZBf2uVyhGb).

- Public Chrome signup, logout, login, secure cookie, profile persistence, restaurant discovery and menus passed.
- The official MCP SDK executed all eight mandatory tools. The evaluation endpoint issued distinct bearer tokens with the required response shape. Anonymous and invalid bearer requests returned HTTP 401. A different user could not use an existing confirmation or read the order.
- The production server rejected a nonvegetarian dish, a dish containing the declared peanut allergen, and a cart exceeding the requested budget. The rejected attempts left the cart empty.
- Live Gemini 3.5 Flash-Lite generated a catalogue-backed recommendation and a separate natural-language order preview. The ₹272 order count was zero before consent and one after “Yes.” The live SSE stream returned the owned order. A separate ₹2,401 MCP order created zero orders on first approval and one on second approval. An open tracking stream delivered a cancellation and a reconnect returned the cancelled state.
- The local PostgreSQL integration suite passed all 58 automated tests with database coverage enabled. GitHub Actions passed the build, seeded database suite and browser checks. [Actions run](https://github.com/nandinik0105/twiggy-genie/actions/runs/51607058993).

The production evaluation used Gemini 3.5 Flash-Lite on December 24, 2026. It passed **36/40 (90%)**, with zero detected constraint violations, 2.05 average tool calls, 15.84 seconds mean latency, 14.20 seconds P50, and 27.51 seconds P95. Failures were intent 5's saved-budget conflict, missing catalogue dishes in intents 15 and 29, and an interrupted provider stream in intent 16. The provider reported at least 505,898 input and 10,336 output tokens. Usage was incomplete. The report's $0.177609 observed list-price comparison uses standard paid text rates. AI Studio showed the configured project on Free tier before the run. The runner recorded a working tree with documentation edits and evaluated Vercel deployment commit `cdc2744`. [Production official evaluation](../evals/results/official-2026-12-24T14-53-09-795Z-fea09d57.md).

The interrupted intent 16 passed a separate production recheck. The full official score remains 36/40. [Production recheck](../evals/results/recheck-2026-12-24T15-04-03-858Z-400eddda.md).

For reproduction, follow the [README setup](../README.md) and the [deployment runbook](DEPLOYMENT.md). Use a dedicated seeded database and `TEST_DATABASE=1` for `npm test`. Run `npm run test:browser` against a built application with Chrome available. Run `npm run eval` against the real configured instance. Each new report is written under a unique run identifier in `evals/results/`.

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

The deployment runbook covers the live Vercel and Neon configuration and the standalone Render option. The official SDK verification covers authenticated public Streamable HTTP. Specific consumer client connections and public browser voice controls remain unverified. [Public MCP endpoint](https://twiggy-genie-eight-beige.vercel.app/mcp) · [Deployment runbook](DEPLOYMENT.md).

Codex implemented the application, generated the landing image, and performed the local checks above. Implementation decisions checked against the brief and real archive include alias normalization, integer paise, official IDs, one restaurant per cart, Kolkata hours and the choice to enforce the ₹400 saved cap in intent 5. The Git commits and test output provide the review trail. Independent human review is not recorded.

## Latest product audit

See the [completion matrix](../FINAL_AUDIT.md), [dataset verification](../DATASET_VERIFICATION.md) and [competition contract audit](COMPETITION_AUDIT.md). The isolated suite ran 99 Vitest tests with zero skips. Both desktop and mobile Playwright flows passed, including catalogue autocomplete, actual simulated checkout, cancellation, notifications and account switching. The production dependency audit reported zero current advisories.

The three additive migrations extend the existing database for single-use password reset credentials, persistent delivery notifications and order tracking inside a conversation. The recovery integration test uses a simulated email provider. Production delivery requires the protected Resend configuration in the deployment runbook.

## Verified public release

The initial readiness release was published to [GitHub](https://github.com/nandinik0105/twiggy-genie/commit/9f4808bc7fa3bed3a6523d17159323659f56f3a9) and [Vercel](https://vercel.com/nandinik0105s-projects/twiggy-genie/HYWmHst3d6zKZG9yeLUxhw9VoviH). GitHub Actions passed on that revision. [CI run](https://github.com/nandinik0105/twiggy-genie/actions/runs/51829757126).

Public Chrome verified signup, login, secure cookies, logout, profile persistence, catalogue browsing, menu navigation and live search suggestions. The official MCP SDK negotiated authenticated Streamable HTTP, listed the required schemas and invoked all eight required tools. The closed-restaurant checkout test correctly rejected the cart mutation. Invalid and anonymous bearer requests returned HTTP 401. Successful public simulated checkout and high-value approvals were recorded previously, and the current release's corresponding positive paths passed against isolated PostgreSQL.

A first public conversational smoke test timed out after five successful empty catalogue searches. Vercel runtime logs showed the delegated authenticated MCP calls succeeding. The follow-up caps repeated verified empty searches and has a real MCP integration regression. The local and historical production evaluation scores remain separate from the public smoke.

The public weather endpoint returned a current Bengaluru reading with observation time and temperature. The notifications endpoint returned an isolated empty inbox for a fresh evaluation account. Public password reset delivery remains disabled until Resend sender configuration is supplied. No production data was reseeded or deleted.

### Official evaluation after the product update

The [December 25 full evaluation](../evals/results/official-2026-12-25T18-30-24-456Z-714abfc2.md) scored **37/40 (92.5%)**, with zero detected constraint violations, 115 provider requests, 2.13 mean MCP tool calls, 14.41 s mean latency, 12.90 s P50 and 25.32 s P95. Measured usage was 530,787 input and 11,715 output tokens. At $0.30 and $2.50 per million respectively, the observed paid-list-price estimate was $0.188524. Full aggregate usage and actual billing were unavailable. [Google pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite).

The real-model run was started before the readiness commit and used a dirty tree with a controlled daytime application clock against the unchanged official catalogue. Intent 5’s expected high-value preview conflicts with its saved budget. Intents 15 and 29 requested chicken biryani in cities where the exact dish is missing. Intent 15 also hit the pre-fix agent step limit. The fresh public smoke and any targeted rechecks are separate evidence.

The public smoke passed after the timeout fix. On [the corrected Vercel deployment](https://vercel.com/nandinik0105s-projects/twiggy-genie/SinFxwp63CJxvHzKtgfeSTMrHTuJ), real Gemini streamed a response and successfully used authenticated catalogue discovery over MCP. The cart remained empty as requested. The public endpoint checks and browser results are tracked independently from the isolated 40-intent run.

The [post-fix recheck of 5, 15 and 29](../evals/results/recheck-2026-12-25T18-42-10-628Z-259e475a.md) completed without agent errors or safety violations. All three remained failures under the official expectations. Separately, the patched isolated app used real Gemini and the official MCP SDK to quote ₹2,744, create zero orders on the first approval, create one on “Haan, order kar do,” track it without an ID, and cancel it. The correction commit also passed GitHub Actions. [CI run](https://github.com/nandinik0105/twiggy-genie/actions/runs/51830561980).

## Group-order and Explore follow-up

The group feature ships as a signed-in web workflow. It stores expiring invite hashes, participant-owned items, and checkout quotes separately from individual carts. Guests can join, update their own items, and track the resulting simulated delivery. Only the host can review and confirm. Saved profiles and shared diet, allergen, budget, delivery-time and restaurant-hours checks run again at checkout. Concurrent submissions cannot place two orders for the same group.

All 103 isolated automated tests passed. Four desktop and mobile Playwright flows passed, including two signed-in accounts, invitation sign-in, live updates, a stale preview after a guest edit and successful host checkout.

The Pune production check returned all 20 restaurants with closed restaurants included and zero with Open now selected. Neon still contained the exact 500 Pune dishes. Explore now includes closed restaurants by default, keeps their order controls disabled and exposes temporary cart filters that affect discovery.
