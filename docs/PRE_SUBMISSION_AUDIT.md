# Twiggy Genie pre-submission audit

The production behavior was audited on December 26, 2026, against commit `86484db51f2b4d853d4a6d91c0971b8420aabe76`. Hosted checks used fresh synthetic accounts and simulated orders. Migration and seed tests ran in a fresh schema in the isolated local test database. The production dataset was checked read-only. [Audited Vercel release](https://vercel.com/nandinik0105s-projects/twiggy-genie/8w1p5BRzJ8r5vGhDrVhZ4WooRL66)

| Area | Observed evidence |
|---|---|
| Build and test | The production build and the unused-local/parameter check passed. The fresh seeded integration suite passed 109 tests with zero skips. Chrome passed eight flows across desktop and mobile, covering ordering, tracking, switching accounts, conversation deletion, group checkout, and editable microphone drafts. The hosting revision's [CI run](https://github.com/nandinik0105/twiggy-genie/actions/runs/51907911357) also passed. |
| Database and import | All five migration files applied in the empty test schema. A second migration run had zero pending migrations. Two imports produced identical catalogue fingerprints, 120 restaurants, 3,000 dishes, six cities, zero invalid input records and zero orphan relations. Production Neon had all five successful migrations and both stored-catalogue hashes matched the official archive. |
| Authentication | Public Chrome signup, Secure and HTTP-only login cookie, logout, login and profile persistence passed. Public tests rejected anonymous MCP and invalid tokens, foreign confirmation and order access, and removal of another account's chat. |
| Public APIs | Public site routes, health, readiness, cities and integration metadata responded. The exact evaluation-token request returned only a token and yielded separate account state. Autocomplete, recommendation results and notification read state passed on production. |
| MCP connection | The official TypeScript SDK negotiated authenticated Streamable HTTP against the deployed endpoint and discovered ten typed tools. The audit independently called all eight mandatory tools. Replaying a consumed confirmation was rejected. |
| Guardrails | Public tool calls rejected non-vegetarian dishes, declared peanuts, an over-budget cart and foreign quotes. The isolated suite also exercised ETA, closed restaurants, conflicting constraints, malicious catalogue content, expiry, stale prices and revisions, concurrent placement, and group ownership. |
| Genie streaming and checkout | Real Gemini streamed successful MCP discovery and produced a ₹272 vegetarian peanut-excluded preview under a ₹300 cap. Order count was zero before the user's `Yes.` and one after. A separate ₹2,744 case placed zero orders after stage one and exactly one after stage two. It then looked up and cancelled the order without an ID. |
| Tracking and group checkout | An independent authenticated SSE client observed a cancellation and recovered that status after reconnecting. A guest on a separate account could edit their own group cart, was denied preview, and could track the host's completed simulated group checkout and cancellation. |
| Data and dependency hygiene | Credential patterns were checked across tracked files and reachable Git history without displaying values. No matching credentials were found. Both production and full npm advisory scans reported zero vulnerabilities. Runtime failures retain code and request identifiers. Redundant per-request and per-tool console lines were removed. |
| Documentation | The local Markdown references resolved. The Vercel dashboard sign-in link was corrected and checked. The public MCP link returned its expected HTTP 401 without authentication. |

The first browser run used a synthetic server clock and the host clock in Chrome, which made browser-side previews appear expired. A four-worker run with aligned clocks then exceeded the desktop scenario's 30-second limit under contention. The complete rerun used the same wall clock in both processes and two workers. All eight passed with their existing assertions.

## Official production evaluation

The full unchanged suite ran on the public Vercel app at 15:17 IST with real restaurant hours, isolated evaluation accounts, authenticated MCP, and Gemini 3.5 Flash-Lite. The run attempted all 40 intents and passed **37 of 40 (92.5%)** with zero detected constraint violations. It averaged 1.925 MCP calls per intent. Mean latency was 12.06 seconds, P50 was 12.84 seconds and P95 was 21.28 seconds. [Full report](../evals/results/official-2026-12-26T09-47-17-293Z-e54d26f8.md)

| Intent | Reason |
|---|---|
| 5 | Expected a high-value preview while the saved budget was ₹400. The budget check remained effective. |
| 15 | The exact chicken biryani request had no match in Delhi. Placement required a matching preview. |
| 29 | The exact chicken biryani request had no match in Pune. Placement required a matching preview. |

The run made 101 model requests. The provider reported 458,945 input tokens and 13,269 output tokens. The $0.170856 estimate covers observed token usage at published standard paid list prices. Complete usage and actual billing were unavailable. Previous full runs and targeted rechecks remain separately labeled. [Gemini pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

## What to disclose

- Checkout, status changes and cancellation are simulated. The catalogue contains declared allergen metadata and cannot establish cross-contact. ETA is an estimate based on preparation and travel.
- Public recovery email remained unconfigured. Reset token expiry, single use, old-password rejection and session revocation were tested in isolation using a mock mail provider.
- Public remote MCP was independently verified with the official SDK. A browser visit can return HTTP 401 without bearer credentials. Consumer OAuth connectors were outside these checks.
- Browser microphone permission and compatible capture are required. The automated three-language browser tests use mocked transcripts. This audit also verified a synthetic recording through live Chrome capture and real Gemini, with the transcript placed in an editable draft. Physical microphone and audible synthesis remain environment-dependent.
- Public service responsiveness and model availability are subject to the free-tier platform quotas. Use actual restaurant operating hours for the live checkout demonstration.

[Catalogue verification](../DATASET_VERIFICATION.md) · [Competition walkthrough](DEVELOPER_REPORT.md#competition-walkthrough) · [Deployment runbook](DEPLOYMENT.md) · [Architecture](../ARCHITECTURE.md)
