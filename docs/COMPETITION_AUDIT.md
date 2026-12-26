# India AI Open mandatory contract audit

The audit compares the supplied competition brief and official 40-intent fixture against the repository at baseline `af7443a` and the local audit changes. Database integration tests used an isolated PostgreSQL database seeded with the official catalogue. Browser and live Gemini checks used a separate database on the same local QA instance. The tests made no deployment changes.

| Requirement | Evidence |
|---|---|
| M1 · Authentication and profiles | The exact evaluation-token request returns only `token`. Repeating the same request creates different users and bearer credentials. The four supported diets, allergen alias, saved budget, and default delivery location were checked. Invalid diet, city, allergen and budget inputs were rejected. Local Chrome verified onboarding and account switching. |
| M2 · Commerce and simulated orders | The SDK exercised search, menu, cart and checkout. Tests checked quantities, fees, one-paise budget boundaries, rejected-cart atomicity, ETA changes, closure at the scheduled minute, order ownership, simulated transitions and cancellation. |
| M3 · Authenticated remote MCP | The official TypeScript SDK connected through Streamable HTTP, listed typed schemas and executed all eight mandatory tools. The suite checked authentication, origin rejection, JSON-RPC parse errors, standard tool errors and independent clients racing to place the same confirmation. |
| M4 · Tool-calling Genie | A provider fixture attempted an unsafe cart edit while the rest of the turn used actual MCP HTTP. The configured-endpoint test ran Genie and MCP on separate listeners and verified current-user bearer delegation and cleanup. Existing tests cover explicit approval, expired, stale and rejected previews, cross-conversation edits, partial provider responses and high-value approval. |
| M5 · Deterministic guardrails | The suite checked saved and stricter diet, allergen, budget, and ETA constraints at relevant commerce boundaries. The three seeded attack descriptions were excluded from structured MCP search and menu results. The official injection intent and a malicious restaurant name were tested through Genie. |
| M6 · Reproducible official evaluation | The live audit run passed 37 of all 40 unchanged official intents, with zero detected constraint violations. [Local full run](../evals/results/official-2026-12-25T06-38-26-167Z-662e005b.md) · [Previously published production run](../evals/results/official-2026-12-24T14-53-09-795Z-fea09d57.md). |

## Defects reproduced and corrected

| Finding | Correction |
|---|---|
| Malformed unauthenticated requests reached the JSON parser on `/mcp`. | Bearer authentication now runs before parsing. Authenticated malformed input produces a JSON-RPC parse error. |
| Tool-level business failures omitted the SDK's `isError` indicator. | Failures now set it and retain the machine-readable error object and standard textual content. |
| Conversational limits could disappear before a contrast word, or when the request supplied multiple or invalid limits. | The parser retains allergen exclusions, keeps the strictest stated caps, recognizes exclusions of nonvegetarian food, and asks for clarification about invalid numbers. |
| The Vercel adapter used an in-process transport even though the brief calls for Genie to connect to the actual authenticated endpoint. | The adapter now targets the configured HTTPS origin's `/mcp`. The standalone server connects over loopback, with the same delegated bearer lifecycle. |
| Repeated successful MCP searches with no eligible dishes could end in an agent action-limit error. | The agent now provides a no-match response when all observed catalogue results were empty and the cart remains empty. No order or preview is created by this path. |

The original suite passed **58/58**. The first expanded pre-fix run passed 61 and failed five. Two targeted pre-fix runs separately reproduced the adapter delegation failure and the empty-catalogue action limit. The final suite passed **76/76** with `TEST_DATABASE=1` and zero skips, and the production build passed. Both desktop and mobile Playwright flows passed on the configured-endpoint adapter.

The full audit run used the standalone loopback HTTP path and Gemini 3.5 Flash-Lite. It recorded **37/40 (92.5%)**, a P95 of 23.47 seconds, and zero detected constraint violations. The explicit-endpoint adapter passed a separate live recheck of intents 1, 6 and 7. The full run preceded the no-match response fix. [Adapter smoke report](../evals/results/recheck-2026-12-25T06-46-26-004Z-ac3c93bf.md).

In the final adapter's intent 5 recheck, the action-limit error was absent and the saved budget still prevented a high-value preview. The evaluator still recorded the fixture's contradictory expectation as a failure. [Budget-conflict recheck](../evals/results/recheck-2026-12-25T06-49-24-777Z-7c7a418c.md).

## Remaining limits

- Intent 5 combines a saved ₹400 cap with an expected high-value order above ₹2,000. The saved cap stays authoritative. A separate eligible high-value fixture verifies both required approval stages.
- The original catalogue lacks the requested exact chicken biryani in Delhi and Pune for intents 15 and 29. The application can report the no-match or request consent to change the meal.
- External MCP clients collect human consent in their own interface. The server validates a short-lived, user-bound quote and independently enforces the additional high-value stage.
- At the time of this audit, the amended Vercel adapter had local two-listener coverage. A later audit verified the deployed adapter with the official SDK. [Production evidence](PRE_SUBMISSION_AUDIT.md)

Protocol references [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) and [tools and tool errors](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).
