# Twiggy Genie competition walkthrough

## Before presenting

- Open the [production site](https://twiggy-genie-eight-beige.vercel.app), [readiness check](https://twiggy-genie-eight-beige.vercel.app/ready), and [evaluation dashboard](https://twiggy-genie-eight-beige.vercel.app/evaluations). Confirm readiness reports 120 restaurants, 3,000 dishes and Gemini configured.
- Prepare a fresh demo account with Bengaluru, Vegetarian, a peanut allergy and a ₹500 saved budget. Use a sample delivery address. Open Genie and Order history in separate tabs.
- Rehearse during restaurant hours in Asia/Kolkata. Confirm Explore has eligible restaurants accepting orders. Outside those hours, browse with **Include closed** and explain the checkout block. The recorded results remain available for the walkthrough.
- Prepare a separate isolated evaluation account for MCP. Keep bearer tokens and environment variables off the shared screen. Open [connection instructions](../README.md#mcp-integration).

## Four-minute demonstration

| Time | Show | Say |
|---|---|---|
| 0:00 | In Genie, enter **Order vegetarian food under ₹300. No peanuts.** | Genie uses the actual competition catalogue and the saved delivery profile. |
| 0:45 | Open the tool traces and review the actual dish, quantity, total, ETA and safety checks. Verify Order history contains zero orders for the fresh account. | The agent can search, add and preview. The checkout credential is tied to the current cart. |
| 1:30 | Type **Yes.** or click **Confirm simulated order**. Show the order in chat and Order history. | The backend checks the quote again and places one simulated order after approval. |
| 2:00 | Ask **Where is my order?** Open the live timeline. If cancellation is still available, cancel and reload to show the persisted state. | Tracking is calculated from saved timestamps and delivered by authenticated SSE. |
| 2:45 | Connect an official MCP SDK client or MCP Inspector over Streamable HTTP. List the tools and call `view_cart` with the isolated bearer token. | The web chat and external clients use the same guarded commerce service. |
| 3:30 | Open the complete production report and show the result, latency and recorded failure reasons. | The evaluator observes tool, cart and order state. Targeted rechecks are listed separately. |

## Optional follow-ups

- **Second approval**. Use a separate account with a genuinely sufficient budget. During opening hours in Bengaluru, eight Mysore Masala Dosas from Chaat Hub 1 have been verified at ₹2,744. Check the fresh preview. First approval should leave zero orders, and the second should produce exactly one. Both actions require explicit consent.
- **Group order**. In two browser profiles, invite a guest, let each account add a dish, and show that a guest edit invalidates the host’s preview. The host confirms and the guest sees the simulated timeline.
- **Dictation**. Speak a short request in English, Hindi or Hinglish and edit the returned draft before sending. Try it in the presenting browser before using it on stage.

## Questions to prepare for

- **What enforces safety?** Backend code checks dietary restrictions, declared allergens, the integer-paise budget, ETA and restaurant hours. It validates the cart again at final placement. Cross-contact cannot be determined from the catalogue.
- **Why can an intent fail?** A saved ₹400 cap conflicts with the high-value expectation in intent 5. Missing exact dishes, refusal phrasing and model behaviour are recorded in the run rather than silently edited in the official inputs or score.
- **What is simulated or unavailable?** Payment and delivery are simulated. Password-reset delivery needs a verified production sender. The public MCP smoke used the official SDK. Consumer OAuth clients require separate integration.
- **Where is the evidence?** Use the [pre-submission audit](PRE_SUBMISSION_AUDIT.md), [catalogue verification](../DATASET_VERIFICATION.md), and [deployment runbook](DEPLOYMENT.md).
