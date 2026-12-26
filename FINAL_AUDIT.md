# Final competition audit

The latest hosted run and release checks are in the [pre-submission audit](docs/PRE_SUBMISSION_AUDIT.md). The earlier runs below remain historical evidence.

The initial baseline was Git commit `8bd38be` with the earlier competition audit as local changes. The production build and all 76 tests passed against isolated PostgreSQL before this pass. The production catalogue was verified independently against the exact archive. The higher test count below includes the new recovery, notifications, search and weather tests.

| Critical issue | Initial | Final | Evidence and limitations |
|---|---|---|---|
| Context-aware approval | PARTIALLY COMPLETE | COMPLETE | `intent.ts`, `agent.ts`, real MCP checkout integration tests. Added “Go ahead”, kept the preview, ownership, revision, expiration and two-stage checks. |
| Stale approval | COMPLETE | COMPLETE | Checkout revalidates prices, profile, hours and revisions. Test cases cover expired, reused, foreign and modified quotes, plus concurrent placement. |
| Dietary and allergen enforcement | PARTIALLY COMPLETE | COMPLETE | English and common Hindi/Hinglish expressions populate enforced restrictions. Unknown allergens pause checkout. Arbitrary Hindi phrasing can require clarification. |
| Persistent spice | PARTIALLY COMPLETE | COMPLETE | Firm spice ranges persist and a new explicit ordering constraint can replace the draft spice preference. Discovery and checkout share enforcement. |
| Automatic order lookup | PARTIALLY COMPLETE | COMPLETE | Active, latest and previous orders, plus yesterday by Kolkata calendar day. Ownership and cancellation stage are still enforced. |
| Cart and chat synchronization | PARTIALLY COMPLETE | COMPLETE | Cart revision-aware polling, stream isolation, owner-scoped recent chats, tracked order persisted on each conversation. |
| Evaluation accuracy | PARTIALLY COMPLETE | COMPLETE | Actual catalogue evidence, carts and orders drive pass/fail checks. The distinct official and targeted runs remain unchanged. |
| Usage and cost metrics | PARTIALLY COMPLETE | COMPLETE | Added provider HTTP request counts and total tokens. Missing metrics are explicit. Estimates use paid uncached text list prices. |
| Browser and integration tests | PARTIALLY COMPLETE | PARTIALLY COMPLETE | 99 local automated tests and two desktop/mobile flows passed. The new browser flow verifies keyboard catalogue search, actual checkout, cancellation and notification read state. Group and live microphone coverage remain open. |

| Requirement | Initial | Final | Evidence and limitations |
|---|---|---|---|
| M1 Authentication and profiles | COMPLETE | COMPLETE | Signup, login, logout, profile, sessions and user isolation covered. Production email delivery tracked separately. |
| M2 Commerce API | COMPLETE | COMPLETE | Official catalogue, saved and current request filtering, simulated checkout, persisted stages and cancellation. |
| M3 MCP server | PARTIALLY COMPLETE | COMPLETE | Official SDK with typed schemas, bearer isolation and structured errors. Vercel uses a short-lived delegated session against the authenticated public endpoint. |
| M4 Genie agent | PARTIALLY COMPLETE | PARTIALLY COMPLETE | Real Gemini and MCP tool calls, multi-turn ordering, approvals and tracking implemented. Model decisions and no-match cases are documented in the evaluation. |
| M5 Guardrails | PARTIALLY COMPLETE | COMPLETE | Backend enforces profile, draft and checkout constraints and ignores catalogue instructions. |
| M6 Official evaluations | COMPLETE | COMPLETE | Historical production 36/40 and local audit 37/40 are separate full runs. See the latest linked report and any targeted results individually. |
| G1 Streaming and traces | COMPLETE | COMPLETE | Gemini streaming, real tool traces, durations and status. |
| G2 Preference memory | COMPLETE | COMPLETE | Uses completed orders, supports disable and reset, and rechecks catalogue eligibility. |
| G3 Tracking inside Genie | PARTIALLY COMPLETE | COMPLETE | Timeline uses authenticated order SSE and persists the identified order with the conversation. |
| Voice and speech-to-text | PARTIALLY COMPLETE | PARTIALLY COMPLETE | Editable transcript, recording indicators, localized controls and manual submission. Actual microphone verification remains open. |
| Text-to-speech | PARTIALLY COMPLETE | PARTIALLY COMPLETE | Browser speech synthesis toggle. Actual audio output on public HTTPS remains open. |
| Hinglish ordering | PARTIALLY COMPLETE | PARTIALLY COMPLETE | Prior live high-value Hinglish checkout and new deterministic safety tests. The full requested supplemental dialogue suite remains open. |
| Group order creation | MISSING | COMPLETE | Signed-in hosts create a one-restaurant group in their delivery city. |
| Group invitations | MISSING | COMPLETE | Hashed 24-hour links with authenticated joining, regeneration and revocation. |
| Shared group cart | MISSING | COMPLETE | Member-owned lines and revision-aware browser synchronization. |
| Participant-specific guardrails | MISSING | COMPLETE | Saved participant restrictions and shared rules are revalidated before placement. |
| Host-only group checkout | MISSING | COMPLETE | Host-bound revision and profile checks, single placement, and second approval above ₹2,000. |
| Meal-period suggestions | PARTIALLY COMPLETE | COMPLETE | Five Asia/Kolkata periods and eligible dishes ranked by meal, profile and memory. |
| Weather suggestions | MISSING | COMPLETE | Live public Open-Meteo reading for Bengaluru, with timeout, data validation, attribution and fallback coverage. |
| Forgot Password page | MISSING | COMPLETE | Sign-in link, email form, reset form, invalid and success states. |
| Secure reset email | MISSING | BLOCKED | Mock-provider integration tests cover envelope, expired and replayed links, concurrent reset, password change and session revocation. Production requires a verified sender domain and protected Resend settings. |
| Notification bell | MISSING | COMPLETE | Responsive app header and persistent order notifications. |
| Unread count | MISSING | COMPLETE | Authenticated polling with persisted individual and bulk read state. |
| Live status notifications | MISSING | COMPLETE | Actual lifecycle events are written with their notifications. New orders verified. |
| Notification history | MISSING | COMPLETE | Stores notifications generated after the migration. |
| Catalogue autocomplete | MISSING | COMPLETE | Debounced database-backed results, stale response cancellation, keyboard navigation, typo tolerance and account-scoped recent searches for the browser session. |
| Restaurant suggestions | MISSING | COMPLETE | Profile- and filter-aware ranked matches link to the original restaurant. |
| Dish suggestions | MISSING | COMPLETE | Official IDs and exact paise prices. Selecting a suggestion filters discovery. |
| Cuisine suggestions | MISSING | COMPLETE | Uses cuisines from eligible actual restaurants and applies the selected filter. |
| Intelligent filters | PARTIALLY COMPLETE | COMPLETE | Availability, cuisine, diet, spice range, price range, rating and ETA work together. |
| Exact dataset | PARTIALLY COMPLETE | COMPLETE | Byte-for-byte archive match and 3,120-fieldset production fingerprint checks. See [dataset verification](DATASET_VERIFICATION.md). |
| Neon database | COMPLETE | COMPLETE | Existing production database and additive migrations. |
| Production Gemini | COMPLETE | COMPLETE | Configured Gemini 3.5 Flash-Lite. See verified production release details below. |
| Public deployment | COMPLETE | COMPLETE | Existing Vercel Hobby deployment and production URL. |
| Public MCP | COMPLETE | COMPLETE | See release smoke below and the prior full exercise of all eight tools. |
| Desktop and mobile | COMPLETE | COMPLETE | Playwright passed each viewport against the updated app and an isolated daytime clock. |
| Documentation | PARTIALLY COMPLETE | COMPLETE | README, architecture, deployment notes, database audit, developer report and demo walkthrough. |

The three additive migrations for reset credentials, notifications and conversation tracking were verified with Prisma on the isolated database, then applied atomically to production Neon with the same migration checksums. Versioned evaluation evidence and commit history are preserved.

## Release verification and scope

The production database ran the additive `20261226000000_password_reset`, `20261226000100_order_notifications` and `20261226000200_chat_tracking` migrations. The Neon connector applied the same SQL and recorded the verified Prisma checksums in the same transaction. There was no catalogue rewrite.

Targeted token, public API and browser checks cover the website, secure account sessions, catalogue navigation, fresh evaluation accounts, official SDK discovery and invocation, closed-restaurant rejection, suggestions, notifications and actual weather. The new release did not place a live simulated order during the overnight smoke. The isolated desktop and mobile test flows placed and cancelled orders, and historical public checkout evidence is preserved in the developer report.

The latest measured full run attempted all 40 official intents and passed 37 with zero detected violations. It used a controlled daytime clock on isolated PostgreSQL with real Gemini and authenticated MCP. See the [report](evals/results/official-2026-12-25T18-30-24-456Z-714abfc2.md) for the three failures and measured provider metrics.

The corrected live deployment passed the subsequent public Gemini streaming and authenticated MCP smoke. Production password-reset delivery requires provider configuration. Voice controls ship, and physical microphone and audible synthesis checks remain open. Free-tier uptime and provider service are subject to the hosting and model quotas.

The [targeted recheck](evals/results/recheck-2026-12-25T18-42-10-628Z-259e475a.md) returned the three expected failures without an agent error or constraint violation. A separate ₹2,744 high-value scenario created zero orders after the first approval and exactly one after the second.
