# Competition completion plan

## Baseline

The public baseline is `978ef8f` on `main`. The workspace also contained three local Windows database setup changes, retained for this work. A fresh build and type check succeeded. The existing migration and official seed ran on the separate loopback QA cluster on port 55440, with 120 restaurants, 3,000 dishes and zero rejected rows. All 27 existing tests passed with `TEST_DATABASE=1`. The 34/40 live result and its rechecks are historical evidence.

## Requirements

| Requirement | Baseline | Completion work |
|---|---|---|
| M1 · Accounts and profiles | Implemented | Test logout, switching, ownership and isolated evaluation users. |
| M2 · Commerce and lifecycle | Implemented | Improve availability filtering, current-order lookup, cart freshness and tracking. |
| M3 · Remote authenticated MCP | Implemented on loopback | Preserve the eight required contracts, verify deployed HTTPS using the official client. |
| M4 · Real multi-turn agent | Partial | Bind plain approvals to displayed quotes, persist request limits and handle malformed tool arguments. |
| M5 · Backend guardrails | Partial | Invalidate superseded quotes and test allergy, budget, spice and stale-state boundaries. |
| M6 · Official evaluation | Historical live evidence | Improve state-based checks and preserve new runs under distinct IDs. |
| G1 · Streaming and tool traces | Implemented | Isolate streams by conversation. |
| G2 · Preference memory | Implemented | Verify current-restriction handling and controls. |
| G3 · Live tracking | Implemented | Surface delivery updates in Genie and verify reconnection. |
| Hinglish, voice, time-of-day | Partial | Exercise available flows and record verification limits. |
| Group ordering | Outstanding | Defer until mandatory deployment and verification are stable. |
| Deployment | Outstanding | Prepare Node/Express build, readiness, migration and seeding. Verify the actual public URLs after account setup. |

## Priorities

1. Fix consent and the server-side order intent lifecycle.
2. Strengthen shared commerce filters and cart visibility. Add owned order lookup and regression coverage.
3. Improve evaluation assertions, reporting and UI without rewriting the original evidence. Run the new suite against the isolated QA application and real Gemini.
4. Prepare production and CI, check credentials and dependencies, then update the demo and verification instructions.

Hosting inventory found no Vercel project and one unrelated inactive Supabase project. Leave that database untouched. Render and a fresh managed PostgreSQL project are the deployment path if no existing suitable host is available.

## Completion status

- The release includes revision-bound conversational and UI approval, expiry and rejection handling, strict current-request constraints, owned order lookup, cart synchronization, and a reproducible evaluation and CI workflow.
- The clean-commit official run attempted all 40 intents. It scored 33/40 with zero detected constraint violations. The later four-intent allergy recheck passed separately. The historic 34/40 report is preserved. [Official run](evals/results/official-2026-12-24T06-52-48-517Z-b308b10f.md) · [allergy recheck](evals/results/recheck-2026-12-24T07-03-44-838Z-13b6b4ae.md).
- Local verification covered live Gemini plain and high-value approval, owned tracking and cancellation, preference memory, and the mandatory MCP tool contracts. [Developer report](docs/DEVELOPER_REPORT.md).
- Vercel and Neon are deployed. The public website, Gemini checkout, authenticated MCP tools, and tracking reconnect passed production checks. Hosted microphone behavior and continued availability through January 31, 2027 remain open. [Public demo](https://twiggy-genie-eight-beige.vercel.app) · [Deployment runbook](docs/DEPLOYMENT.md).
