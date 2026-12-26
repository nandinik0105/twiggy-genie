# Twiggy Genie competition and development notes

[Live demo](https://twiggy-genie-eight-beige.vercel.app) · [Public MCP](https://twiggy-genie-eight-beige.vercel.app/mcp) · [Setup and evaluation reproduction](../README.md) · [Production runbook](DEPLOYMENT.md)

## Competition requirements

| Requirement | Verified implementation |
|---|---|
| M1 · Accounts and profiles | Signup, login, secure browser sessions, persisted preferences, and isolated evaluation users. |
| M2 · Commerce | Official catalogue, revisioned cart, itemized preview, simulated checkout, cancellation and persisted tracking. |
| M3 · Remote MCP | The official TypeScript SDK exercised all eight required tools over authenticated Streamable HTTP. Two supplemental tools handle cart edits and recent-order lookup. |
| M4 · Multi-turn Genie | Live Gemini streamed catalogue results and tool traces. Checkout requires a distinct user approval. |
| M5 · Safety | Shared REST and MCP checks enforce diet, allergies, budget, ETA and hours. Tests cover stale and reused quotes, account isolation and concurrent placement. |
| M6 · Evaluation | The December 26 hosted run passed 37/40 with zero detected constraint violations. |

The optional features include preference memory with disable and reset controls, tracking inside chat, English/Hindi/Hinglish dictation on compatible browsers, Kolkata meal-period recommendations, and host-only group checkout with expiring invitations. See the audit for the verification scope and limitations. [Pre-submission audit](PRE_SUBMISSION_AUDIT.md) · [Contract regression audit](COMPETITION_AUDIT.md) · [Catalogue fingerprints](../DATASET_VERIFICATION.md)

## Competition walkthrough

1. Sign in with a demo account, choose Bengaluru, and set a vegetarian profile and a delivery budget. Run during local restaurant hours and confirm that at least one eligible restaurant is open.
2. Ask Genie for an eligible meal. Open **Tool activity** and compare the catalogue card with the actual cart. Review diet, declared allergens, budget and availability in the Safety Shield.
3. Review the itemized preview and explicitly approve it. In another tab, watch the cart clear and open the delivery timeline. Cancel while the order is still eligible and observe the status update.
4. Issue a fresh evaluation token and connect with the official SDK or MCP Inspector. List tools and call `view_cart` to show the isolated account.
5. For a longer demo, show a valid order above ₹2,000 with a sufficiently high budget. Check that the first approval creates zero orders and a separate second approval creates exactly one.

## Development and evaluation history

The final competition audit records the December 26 baseline and release runs, parser fixes, mobile Search regression, SDK checks, and a five-minute walkthrough. [Final competition audit](FINAL_COMPETITION_READINESS.md)

| Milestone | Recorded evidence |
|---|---|
| Initial build, `978ef8f` | 27 automated tests and two browser checks. The first MCP attempt exposed a JSON Schema serialization issue. Tool schemas switched to plain wire shapes while backend policy retained normalization. [Initial 34/40 run](../evals/results/official.md) · [Helium baseline](../evals/results/helium-baseline.json) |
| December 24 readiness | The clean local run scored 33/40. Four allergy-refusal wordings missed by that scorer later passed a targeted recheck that required an empty cart and no preview. The historical full-run score stays 33/40. A separate live Hinglish checkout verified two approvals and owned tracking. [Full run](../evals/results/official-2026-12-24T06-52-48-517Z-b308b10f.md) · [Targeted allergy recheck](../evals/results/recheck-2026-12-24T07-03-44-838Z-13b6b4ae.md) |
| First hosted evaluation, `cdc2744` | 36/40; an interrupted provider stream affected intent 16, which later passed a separate recheck. [Hosted run](../evals/results/official-2026-12-24T14-53-09-795Z-fea09d57.md) · [Intent 16 recheck](../evals/results/recheck-2026-12-24T15-04-03-858Z-400eddda.md) |
| December 25 product audit | The isolated daytime run scored 37/40. A later three-intent recheck still recorded the saved-budget and catalogue conflicts as failures. Production recovered from repeated empty catalogue searches after the agent stopped retrying successful empty results. [Full run](../evals/results/official-2026-12-25T18-30-24-456Z-714abfc2.md) · [Targeted recheck](../evals/results/recheck-2026-12-25T18-42-10-628Z-259e475a.md) |
| December 26 production audit, `86484db` | 37/40 under real operating hours, with zero detected constraint violations. The production audit also verified the exact catalogue, MCP transport, and a live ₹2,744 two-stage checkout. [Full run](../evals/results/official-2026-12-26T09-47-17-293Z-e54d26f8.md) · [Release evidence](PRE_SUBMISSION_AUDIT.md) |
| Responsive release, `c1211c6` | The production checkout and group flows remained available. Chrome covered widths from 320 px to 1440 px. A live simulated order synced to mobile, and cancellation updated both timelines. CI passed 109 automated tests and eight browser tests. [UI change](https://github.com/nandinik0105/twiggy-genie/commit/560d198) · [CI run](https://github.com/nandinik0105/twiggy-genie/actions/runs/51938710809) |

Additive migrations introduced recovery tokens, notifications, conversation tracking and group checkout. The Pune discovery issue came from the **Open now** filter when restaurants were closed. The official 20 Pune restaurants and 500 dishes were present, and Explore now shows closed restaurants with ordering disabled.

Codex assisted with implementation, generated landing imagery, tests and verification. See the repository history for the review trail. Independent human review is unrecorded.
