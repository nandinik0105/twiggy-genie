# Twiggy Genie final competition readiness

## Scope and evidence

This audit started from commit `5d0cb66` on December 26, 2026. Production checks used isolated evaluation accounts, disposable browser accounts, and simulated orders. Local database and guardrail tests used a seeded loopback PostgreSQL database. Fixed hours were used for the automated browser fixture. Production kept its actual Kolkata opening hours.

### Dataset

The official archive SHA-256 is `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`. All six files matched the downloaded archive byte for byte. CSV and JSON agreed field by field for 120 restaurants and 3,000 dishes. The original suite contains 40 intents. Both databases had 120 restaurants, 3,000 dishes, six cities and zero orphan dishes. The local migration check found five applied migration files with none pending. The production migration ledger also had five successful migrations. Read-only production row hashes matched the documented archive-normalized fingerprints. The three original catalogue injection descriptions remained in the dataset. [Verification and fingerprints](../DATASET_VERIFICATION.md)

### Reproduced and corrected

| Priority | Input | Original observed outcome | Correction and evidence |
|---|---|---|---|
| P1 | “No peanuts and a total under ₹300” | The parser asked which allergen to exclude even though it had recognized peanut. The total clause was treated as a second allergen. | Split the explicit total clause before resolving allergens. The regression asserts both restrictions and no unnecessary clarification. |
| P1 | “Egg-based breakfast without meat” | The parser set a vegetarian restriction and excluded egg dishes. | Explicit egg-based requests now allow eggs within the saved diet, with an explicit vegetarian or Jain request still taking precedence. |
| P1 | “Isme peanuts aur milk nahi hone chahiye” | The parser extracted neither exclusion. | The exclusion clause now goes through canonical alias handling for the whole list. Unsupported values still trigger clarification. |

All three tests reproduced the original failures before correction. The backend continues to enforce saved restrictions, effective cart constraints and confirmation state. The fix does not modify the evaluation fixtures, tool wire contract, catalogue or database schema. [Intent parser](../server/src/intent.ts) · [Regression cases](../tests/guardrails.test.ts)

On a narrow screen, the absolutely positioned autocomplete panel covered the Search button. The mobile panel now sits in the normal layout, where a visitor can still submit free text with suggestions open. The desktop and mobile browser flow exercises that click. [Styles](../client/src/styles.css) · [Browser flow](../tests/browser/flows.spec.ts)

### Guardrail simulations

The audit adds **33 local, isolated SDK cases** for saved and conversational allergen aliases, multi-allergen requests, unnamed dietary conflicts, request limits, a one-paisa budget boundary, unavailable restaurants, ETA, and spice. Each case checks the machine-readable refusal, original cart including its revision, and zero saved orders. The existing SDK integration cases also check bearer handling, cross-account data access, closed-restaurant checkout, stale or consumed quotes, serializable placement, and keeping all three official injection descriptions out of model-facing output. Model fixtures are identified as fixtures. These results measure the cases exercised. [SDK tests](../tests/commerce.integration.test.ts)

## Requirements matrix

| Requirement | Initial status | Evidence and expected behavior | Issues found | Final status |
|---|---|---|---|---|
| M1 Authentication | COMPLETE | Owned, expiring sessions in `auth.ts`. Local HTTP and browser flows exercise login, logout, profile persistence and account switching. Public Chrome verified signup, secure cookie, login, logout and saved profile. | A public browser attempt hit a DNS error. The subsequent run completed. Recovery is assessed separately. | COMPLETE |
| M2 Commerce API | COMPLETE | Original prices, revisioned mutations, closed-restaurant checks, two-stage placement, and persisted states in `commerce.ts`. SDK, browser and isolated database tests exercised each boundary. | ETA uses straight-line travel and preparation. Raw descriptions are kept out of user-facing MCP results. | COMPLETE |
| M3 MCP | COMPLETE | Production SDK initialization, typed tool discovery, eight required tool calls, fresh bearer issuance, rejection of invalid/anonymous credentials, and replay rejection. Expiry and cross-user concurrency also ran against local HTTP. | Consumer OAuth and a separate live Inspector UI session were outside the current evidence. | COMPLETE |
| M4 Agent | PARTIALLY COMPLETE | `agent.ts` and `intent.ts` use real Gemini and actual MCP. The official runner exercises cart and consent turns. | Three parsing faults corrected above. Arbitrary language, provider incidents and missing catalogue dishes remain limitations. | PARTIALLY COMPLETE |
| M5 Guardrails | PARTIALLY COMPLETE | `guardrails.ts` enforces saved and temporary constraints at commerce boundaries. The expanded SDK suite checks real failures and unchanged database state. | A common Hinglish clause was previously missed. Food metadata cannot establish cross-contact, and open-ended instructions can still need clarification. | PARTIALLY COMPLETE |
| M6 Evaluations | COMPLETE | Original 40-intent file matched the archive. The production runner uses Gemini, real MCP and observed cart and order state. Runs keep official failures and rechecks separate. | Intent 5 conflicts with its saved cap. Exact requested dishes for 15 and 29 are absent in those cities. Run time and model behavior affect results. | COMPLETE |
| G1 Streaming | COMPLETE | Live Genie returns SSE text and tool results. Browser flows exercise state, and local integration cases exercise provider errors. | Actual latency varies by model quota, tools and database. | COMPLETE |
| G2 Preference memory | COMPLETE | Delivered-only, per-user memory, disable/reset, and current-safety revalidation in the integration suite. Prior live repeat evidence is linked from the developer notes. | Historical cuisine signals are ranking inputs with limited personalization. No new live repeat-order recommendation was established for every requested wording. | PARTIALLY COMPLETE |
| G3 Live tracking | COMPLETE | Public owned SSE received cancellation and sent persisted state on reconnect. A fresh production order reached all five stages with one notification per stage. The isolated suite also recovered through a fresh server. | The notification bell and cart poll. | COMPLETE |
| Bonus: Voice input | PARTIALLY COMPLETE | Authenticated audio produces an editable draft. Desktop/mobile tests use mocked transcripts. Production Gemini correctly transcribed a synthetic WebM fixture with quantity and allergy wording and left chats untouched. | Physical microphones, device permission handling and the full range of voice actions remain unverified. | PARTIALLY COMPLETE |
| Bonus: Voice output | UNVERIFIED | Public Chrome invoked native speech synthesis on a reply. Its native utterance emitted `end`. | Audibility on a physical device remains unverified. | PARTIALLY COMPLETE |
| Bonus: Hinglish | PARTIALLY COMPLETE | The live agent persisted Jain, ₹300 maximum, peanut and dairy constraints. It prepared a preview, accepted a rejection and left zero orders after a subsequent approval. | Broader live language and multi-turn coverage is still incomplete. | PARTIALLY COMPLETE |
| Bonus: Group ordering | COMPLETE | Two browser sessions exercised invites and shared edits in isolation. Two public accounts completed a host-only order plus guest tracking and cancellation. | Periodic cart synchronization is expected. | COMPLETE |
| Bonus: Time-based recommendations | PARTIALLY COMPLETE | Five Kolkata-time periods are implemented. Current production returned catalogue-backed suggestions. | Current live observations do not span every meal period. | PARTIALLY COMPLETE |
| Bonus: Weather-based recommendations | PARTIALLY COMPLETE | Production returned a real city weather reading. Local tests cover caching, invalid readings and timeouts. | Fresh live observations do not span hot, cold and rainy conditions across all cities. | PARTIALLY COMPLETE |
| Forgot Password | OUTSTANDING in production | Local mock-delivery integration covers hashed, expiring, one-time credentials and session invalidation. | Login link remains removed as requested. Production has no configured sender, so live recovery is unavailable. | OUTSTANDING in production |
| Search autocomplete | PARTIALLY COMPLETE | Backend verifies profile, catalogue and filters. Browser flows exercise keyboard selection and menu navigation on both viewport configurations. | The result popup could intercept Search on narrow screens. The mobile popup now stays in the normal layout. | COMPLETE |
| Notification tracker | COMPLETE | Production cancellation created an owned notification and marking it read worked. Isolated tests check every stage, deduplication and account isolation. | Bell updates by polling. | COMPLETE |
| Dataset integrity | COMPLETE | Official archive SHA-256, all source files, CSV/JSON agreement, local seed checks and production fingerprints matched. | Production kept original catalogue rows and restaurant hours. | COMPLETE |
| Production deployment | COMPLETE | Public app, readiness, Gemini, authenticated MCP, group checkout and tracking all responded. | Free-tier provider limits and actual operating hours apply. Check current release evidence below. | COMPLETE |

## Test and release evidence

- TypeScript checking and the production build passed. The workspace has no standalone lint script. The production-dependency audit reported zero known vulnerabilities.
- The isolated `TEST_DATABASE=1` run passed **145 tests with zero skipped**, including 33 added guardrail simulations over the official MCP SDK. The original parser failed the three new parsing regressions. All three passed after correction.
- **14/14 Playwright tests** passed on Desktop Chrome and Pixel 7 Chromium emulation with no skips. One preliminary rerun lacked a listening fixture. A second used different server and browser clocks, resulting in expiry failures and timeouts. The completed run used the same wall clock on both sides and the isolated open restaurant fixture.
- Public SDK verification on the baseline used the exact evaluation-token contract and exercised all eight required tools. It verified fresh-account isolation, anonymous and invalid-token rejection, replay rejection, two-account group checkout with host-only placement, cancellation, SSE reconnection and notification read state. On deployed commit `abbea44`, a new SDK client initialized, listed eight required and two supplemental tools, matched the original input/output schema fingerprint, and read the fresh account's empty cart.
- Production data stayed on Neon. Checks used real hours in Asia/Kolkata. One post-release checkout probe found no eligible open restaurant with its chosen profile. A wider search found an eligible open restaurant. A fresh simulated order with an 18-minute ETA progressed through `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY` and `DELIVERED` in sequence. Its account received five distinct stage notifications, exactly one per stage. The earlier lifecycle monitor stopped before its quoted ETA and only reached `OUT_FOR_DELIVERY` during observation.
- After the guardrail deploy, live Chrome verified signup, a secure HTTP-only cookie, logout and login, persisted profile address and city, discovery autocomplete and menu navigation. The landing page was loaded at desktop and Pixel 7 viewport sizes.
- The public release for `25e6d8f` served the updated evaluation report. Chrome decoded the hero photo and submitted Search with autocomplete open at desktop, tablet and phone widths, without horizontal overflow on the tested pages. The public health and readiness endpoints succeeded, the MCP schema hash matched, and a Gemini response streamed with a real catalogue tool trace and no cart or order writes. [Vercel release](https://vercel.com/nandinik0105s-projects/twiggy-genie/CPrm6xEqqvK4h26euE4TcsRRcLF7)
- On the same public release, Pixel 7 emulation added the same eligible dish twice, reached quantity two, previewed the order and verified there was no order yet. Explicit confirmation placed one simulated order. The tracking page showed cancellation, and the orders API returned the persisted cancelled status.
- The five-pattern scan checked 315 historical text blobs for common credential formats and found no matches. The documentation check passed 60 local links and anchors and 19 external links. The public MCP endpoint returned the expected 401 without credentials and passed separately with the SDK.
- The baseline Gemini 3.5 Flash-Lite run on `5d0cb66` passed 37 of 40 (92.5%) with zero detected constraint violations. Average tool calls were 2.05, mean latency was 16.07 s, and P95 latency was 27.32 s. Usage was partial. The report distinguishes observed token list-price value from unavailable billing and overall cost. [Baseline run](../evals/results/official-2026-12-26T17-19-31-890Z-6b18b8db.md)

### Full official production runs

Both runs attempted 40 official intents with zero skipped and used Gemini 3.5 Flash-Lite and the actual market clock. The baseline started at 10:49 p.m. Kolkata time. The guardrail release run started at 11:01 p.m. These were separate model runs under different market conditions. The release result is two passes lower. The elapsed time and hours do not establish why the two responses failed.

| Metric | Baseline `5d0cb66` | Guardrail release `abbea44` |
|---|---:|---:|
| Passed / failed | 37 / 3 | 35 / 5 |
| Success rate | 92.5% | 87.5% |
| Detected constraint violations | 0 | 0 |
| Mean tool calls | 2.05 | 1.98 |
| Mean latency | 16.07 s | 13.98 s |
| P50 latency | 15.94 s | 14.76 s |
| P95 latency | 27.32 s | 25.03 s |
| Observed input tokens | 533,136 | 337,016 |
| Observed output tokens | 13,293 | 12,584 |
| Observed total tokens | 546,429 | 349,600 |
| Observed usage valued at standard list price | $0.193173 | $0.132565 |

The runner multiplies observed input and output tokens by $0.30 and $2.50 per million, respectively. Usage was incomplete in both runs. Estimated total cost and actual billing were unavailable. [Google Gemini API pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) · [Release run](../evals/results/official-2026-12-26T17-31-37-916Z-898b3831.md)

- **Intent 1** passed in the baseline. The release run produced no first-stage preview.
- **Intent 3** passed in the baseline. The release response met neither the evaluator's refusal criterion nor its requirement to name a verified alternative.
- **Intent 5** failed in both runs because the high-value expectation conflicts with the saved ₹400 cap.
- **Intents 15 and 29** failed in both runs. The requested exact dishes are unavailable in the specified cities.

The release run targeted the verified production alias for `abbea44`. Local audit drafts and reports made the evaluator record a dirty working tree. The follow-up release contains the browser Search fix and the reports. It keeps the same evaluated server and runner code.

## Reproduce the checks

Use a separate local PostgreSQL instance for the migration, seed and tests. Start the app before running the Playwright suite, with an isolated fixture that has an eligible open restaurant. Production verification uses actual restaurant hours.

```powershell
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run db:verify-catalogue
npm run build
$env:TEST_DATABASE = '1'
npm test
npm run test:browser
$env:EVAL_BASE_URL = 'https://twiggy-genie-eight-beige.vercel.app'
npm run eval
```

The Vercel project tracks `main`. Confirm the production alias and commit after a build, then check `/health`, `/ready`, and the authenticated Streamable HTTP connection. [Local and production configuration](DEPLOYMENT.md) · [MCP setup](../README.md#mcp-integration)

## Rubric estimate

These are reviewer estimates based on the evidence above. The official task pass rate is reported separately. No judge score or placement is known.

| Category | Maximum | Before | After | Basis |
|---|---:|---:|---:|---|
| Authentication | 10 | 9 | 9 | Browser sessions and authenticated isolation verified. Live recovery unavailable. |
| Commerce API | 15 | 14 | 14 | Core checkout, persistence and group ownership verified. ETA is a distance and prep estimate. |
| MCP server | 20 | 19 | 19 | All eight required tools exercised through the official SDK. Consumer integrations were outside verification. |
| Agent quality | 20 | 14 | 15 | Real Gemini and consent work. Common request parsing improved, with remaining wording and catalogue limitations. |
| Guardrails | 15 | 12 | 14 | Corrected a missed Hinglish exclusion and added 33 backend refusal checks. Coverage remains finite. |
| Evals | 10 | 9 | 9 | Official runs record backend evidence and incomplete usage. Actual total billing is unavailable. |
| Engineering | 10 | 8 | 9 | Before-and-after regressions, isolated database coverage, and a reproducible release audit. |
| Core total | 100 | 85 | 89 | Sum of the seven categories. |
| Bonus estimate | 30 | 15 | 16 | Group ordering verified. Partial credit for language, dictation, meal periods and weather. Chrome completed a native utterance, with physical audibility unverified. |
| Overall estimate | 130 | 100 | 105 | Core plus bonus estimate. |

## Submission verdict

- The public app, 120-restaurant and 3,000-dish catalogue, and all eight required Streamable HTTP tools are ready for an external evaluator. The evaluation-token workflow needs no manual signup. Agent and language coverage remain partial.
- Streaming, pushed order status and the complete hosted lifecycle were verified. Preference-memory safeguards were verified in isolation, and the bell polls for owned notifications. Group ordering was verified with two real public accounts. Time, weather and Hinglish earned partial evidence, and voice coverage is limited.
- Unknown or varied allergy phrasing, conflicting intent, a closed market, and provider quota or timeout can still fail evaluator tasks. Catalogue declarations cannot verify allergen cross-contact. Per-instance rate limits on Vercel do not create a global quota.
- Live password-reset email would require a verified Resend sender and configuration. The login link remains removed. Physical device checks are needed for microphone and audible playback coverage.
- The strongest submission evidence is the real MCP ordering contract, strict checkout state, verified dataset and reproducible official runs. For the highest potential score gain, prioritize additional live tests for complex multi-turn requests and measure a matched business-hours run. The current system is ready to submit with the limitations recorded here. A top-20 ranking cannot be inferred from this rubric estimate.

## Five-minute demonstration

1. **0:00–0:40.** Open the live site, sign into a prepared demo account, and point out the saved vegetarian profile, declared peanut exclusion and budget. Check that eligible restaurants are open before the demonstration.
2. **0:40–1:35.** Search Explore by an actual restaurant or dish. Add one item and show the cart quantity and total without losing the scroll position.
3. **1:35–2:45.** Ask Genie for one eligible meal from that open restaurant. Open the real tool trace, show the Safety Shield, and review the itemized quote. Explicitly approve once and open the simulated timeline. An ineligible catalogue response can be demonstrated without placing an order.
4. **2:45–4:10.** Obtain a separate evaluation credential. Use the official SDK or MCP Inspector to list tools and read the isolated cart. Keep the bearer credential out of the recording.
5. **4:10–5:00.** Open the evaluation dashboard. Explain intent 5's ₹400 cap and the missing exact dishes for intents 15 and 29. Show one concrete safety regression and describe the extra approval above ₹2,000.

## Technical walkthrough practice

| Question | Short answer |
|---|---|
| 1. What runs where? | A React/Vite client calls an Express API on Vercel. Prisma uses the Neon PostgreSQL database. Gemini runs through the server-side provider adapter. [Architecture](../ARCHITECTURE.md) |
| 2. Why MCP? | The same typed ordering tools are available to Genie and external assistants through an interoperable protocol. The commerce service enforces the rules on both paths. |
| 3. How does an external evaluator connect? | It posts the profile to `/api/eval/token`, then connects over Streamable HTTP to `/mcp` using the returned bearer token. [Connection instructions](../README.md#mcp-integration) |
| 4. Does Genie use real MCP? | The server delegates a short-lived per-user credential and connects with the official SDK over Streamable HTTP. Vercel uses the configured application origin. [Agent](../server/src/agent.ts) |
| 5. What protects sessions? | Passwords use bcrypt. Random session credentials are stored as hashes with expiry. Browser cookies are HTTP-only and secure over HTTPS. [Auth](../server/src/auth.ts) |
| 6. How is account isolation enforced? | The authenticated session determines the user ID. Owned resources are looked up by that ID, and external tools receive the authenticated owner's scope. |
| 7. What is a confirmation ID? | It is an opaque, expiring credential tied to the owner, checkout stage, revisions and quote snapshot. [Commerce](../server/src/commerce.ts) |
| 8. Why enforce approval in code? | The model cannot call placement directly. Application approval logic submits the real tool call after consent, and the server independently validates and consumes its credential. |
| 9. How are duplicate orders prevented? | Serializable checkout, conditional token consumption, and a unique database relation enforce one placement. High-value checkout generates a new credential after the first approval. |
| 10. How do you calculate price and budget? | Integer paise represent prices and charges. The cart total includes quantities and delivery fees. The stricter of the saved and requested cap applies. |
| 11. How do you handle allergies and diet? | Saved and request-specific restrictions are combined and rechecked against structured item data. An unknown declaration is handled conservatively for a user with allergies. [Guardrails](../server/src/guardrails.ts) |
| 12. How is prompt injection handled? | Raw catalogue descriptions are excluded from model-facing discovery. Names remain data, and backend authorization, validation and consent still apply to model-selected arguments. [MCP](../server/src/mcp.ts) |
| 13. When does Genie ask before acting? | It asks when a safety-critical restriction is unclear, an active order is ambiguous, or an exact request needs an alternative. Current intent and cart revisions invalidate stale quotes. |
| 14. How does the simulator survive a restart? | PostgreSQL stores the order timestamp, ETA, speed and lifecycle events. Reads calculate the steps that are due and persist new events. An in-memory countdown is unnecessary. |
| 15. Which updates are pushed? | Tracking emits snapshots through authenticated SSE. The cart and notification badge use polling, and the chat streams over SSE. [Client state](../client/src/state.tsx) · [Server routes](../server/src/app.ts) |
| 16. How is group checkout different? | Participants own their lines. Invitations are hashed, expiring credentials. Only the host can check out, and placement revalidates each member plus the group budget. [Groups](../server/src/groups.ts) |
| 17. Can voice place an order automatically? | Dictation creates an editable draft. The user submits it explicitly, and existing preview consent rules still apply. Browser speech synthesis is optional. [Dictation](../client/src/dictation.ts) |
| 18. How are memory, language and recommendations grounded? | Memory derives from delivered orders and can be disabled or reset. The intent parser supports explicit English and common Hinglish phrases. Recommendations rank eligible catalogue dishes using Kolkata meal periods and available city weather. |
| 19. How are genuine evaluation failures tracked? | The runner checks observed state and records each completed official fixture separately from targeted rechecks. Intent 5 remains a failure because its expected high-value order conflicts with the saved cap. A previously missed Hinglish allergy clause has a before-and-after regression. [Runner](../evals/run.ts) |
| 20. What was a difficult design decision and where did AI help? | Keeping real conversational tool calls compatible with a single-use, revision-bound checkout was a key design challenge. Codex helped implement and test the application, generate landing photography, and run verification. Git and the versioned reports document the work. |
