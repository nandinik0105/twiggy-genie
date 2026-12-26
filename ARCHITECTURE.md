# Architecture

```mermaid
flowchart LR
  Browser[React and Vite browser] -->|REST and SSE| Express[Express service]
  Assistant[External MCP assistant] -->|Bearer Streamable HTTP| MCP[MCP SDK endpoint]
  Express --> Genie[Genie chat]
  Express --> Dictation[Authenticated microphone transcription]
  Dictation -->|Short audio clip| Model[Configured model]
  Genie -->|Provider streaming API| Model[Configured model]
  Genie -->|Owned MCP session| MCP
  MCP --> Commerce[Commerce services]
  Express --> Commerce
  Commerce --> Guardrails[Deterministic guardrails]
  Express --> Prisma[Prisma]
  Commerce --> Prisma
  Prisma --> Database[(PostgreSQL)]
  Simulator[Durable delivery simulator] --> Commerce
```

Vercel serves the built Vite assets and routes account and commerce REST routes, SSE streams and stateless MCP to the Express Function. The standalone Node server also serves the built assets. Each request resolves the identity from an expiring server-side session. Browser accounts use an HTTP-only same-site cookie. MCP requires an explicit bearer credential. The service validates the configured browser origin on writes and on MCP connections that supply an Origin header. Credential issuance is rate limited. HTTPS cookies are marked Secure.

## Data and boundaries

The importer uses the official IDs, validates opening hours and relational references, and preserves catalogued data. Dishes inherit the restaurant's cuisine. Empty allergen arrays are structured declarations. Missing or unrecognized arrays are marked unknown. A declared allergy rejects unknown metadata. Original descriptions remain in the database and are excluded from tool results. Other catalogue strings are untrusted data passed as structured fields and rendered as text.

Users own one profile and cart, plus separate sessions, confirmations, orders, chat sessions and sanitized tool telemetry. A profile change increments its revision and invalidates the active cart revision. Cart writes rebuild quantities and validate the result inside a serializable transaction. Removing items is allowed so a user can repair a cart after their settings change. The cart stays with one restaurant. Every budget check uses integer paise including the configured delivery fee.

Restaurant availability requires the dataset flag and the local Asia/Kolkata opening interval, including midnight wraparound. ETA is the maximum preparation time of the dishes plus estimated Haversine travel at the configured speed. When coordinates are unavailable, the travel term is 15 minutes. For addresses without explicit coordinates, the application uses the city average derived from official restaurant points.

## Order sequence

This sequence shows Genie or an external assistant using MCP. Manual checkout calls the shared commerce service through REST and uses the same confirmation and transaction rules.

```mermaid
sequenceDiagram
  actor User
  participant Web as Genie or external assistant
  participant MCP as MCP endpoint
  participant Store as Commerce and PostgreSQL
  User->>Web: Request an order
  Web->>MCP: Search, add and preview
  MCP->>Store: Validate cart and mint short-lived ID
  Store-->>Web: Cart, total, ETA and confirmation
  Web-->>User: Show the preview
  User->>Web: Approve the current preview
  Web->>MCP: place_order with confirmation ID
  MCP->>Store: Revalidate snapshot and consume the ID
  alt Total is above ₹2,000 and first approval
    Store-->>Web: HIGH_VALUE_CONFIRMATION_REQUIRED
    Web-->>User: Show the total and ask again
    User->>Web: Approve a second time
    Web->>MCP: place_order with the new ID
    MCP->>Store: Revalidate and place atomically
  end
  Store-->>Web: Persisted order ID and status
  Store-->>User: Simulated timeline via authenticated SSE
```

The confirmation record stores the credential hash, bound identity, cart and profile versions, canonical item and price snapshot hash, quoted total, expiry, stage and consumption timestamp. Checkout revalidates the live catalog, writes immutable item snapshots and the first lifecycle event, consumes the confirmation and empties the cart in one serializable transaction. The unique order-to-confirmation relation backs up transaction isolation. The first high-value approval consumes its credential and returns a stage-two credential without writing an order. Repeated attempts cannot create a duplicate.

Genie uses the official SDK over Streamable HTTP. The Vercel adapter connects to `/mcp` on the configured production origin. Standalone Node connects over loopback. Both use a short-lived bearer session bound to the current user and remove it after the turn. The model never receives `place_order` or checkout credentials. The application stores the pending stage in the owned conversation and submits the tool call after a distinct explicit approval. Secrets are omitted from chat SSE and message data returned to the browser. External assistants hold their own approvals and credentials and must make consent checks in their interface.

### Order intent and approval

The account cart revision also versions the ordering intent. A new conversational request starts by committing its deterministic restrictions and advancing that revision, before any model call. The parser separates explicit budget clauses from allergen lists and resolves named English and common Hinglish exclusions to catalogue aliases. Explicit egg requests remain subject to saved diet restrictions. Agent cart edits and quote creation carry the expected revision. A concurrent UI, MCP or chat edit invalidates stale quotes and delayed model edits. Clearing the cart and successful checkout end the intent and erase temporary limits. Profile rules remain authoritative. Unknown allergens pause checkout, and an explicit allergen clarification or fresh order resets the temporary ambiguity.

A completed model turn may expose a backend-validated quote card for its current revision. Interrupted model responses do not create an approvable conversation quote. Only exact approval phrases or the matching UI action can approve the current, unexpired quote. Account ownership, cart revision, snapshot and safety are checked again before committing. High-value approval issues a separate stage-two credential. UI submissions also identify the revision and stage they displayed. Explicit rejection closes the quote and leaves the items available for editing.

The chat system sends profile restrictions, structured active limits, recent conversation and optional order-derived preferences. Only the configured provider produces model output. Genie streams text and sanitized tool events. Turn, tool and iteration limits bound execution. Backend results are authoritative for placement and delivery status. The model can still make incorrect recommendations or describe results poorly, which is a focus of the live evaluation.

Gemini Helium and the supported Gemini Flash-Lite models use Google's native streaming API. Genie preserves tool identifiers and opaque thought signatures for provider round trips. The native adapter spaces generation requests when configured, observes retry timing for reported per-minute quotas, and makes bounded retries on transient server failures.

Typed messages follow the language of the current turn. On supported browsers and configured Gemini Flash-Lite models, `POST /api/dictation` accepts a short authenticated audio upload and returns a transcript for English, Hindi or Hinglish. The browser records at most 20 seconds. The service caps uploads at 512 KB, requests transcription without MCP tools, and returns an editable draft without creating a chat turn. Browser speech recognition is available as a device-dependent fallback. Deleting a conversation removes its messages through the existing database relation. It requires ownership and an idle conversation.

## Tracking and evaluation

The simulator calculates due states from the persisted placement time, ETA and saved acceleration factor. It catches up after restart or on a fresh read and writes one event per reached status. Tracking polls owned records internally and emits changed status through SSE. Cancellation is restricted to the first two states. Authenticated `get_recent_orders` supplies candidate IDs. Genie asks which order the user means when several are active, and calls cancellation only for explicit user intent. The workspace and conversation show live status. Browser cart polling is scoped to the current account and rejects older revisions. Changing conversations aborts the previous stream.

Evaluations create separate accounts and use the same web chat stream, MCP tool registry and commerce database as real sessions. The runner checks observed state and official expected fields and records errors. Reports record the target, clock and repository commit. The dashboard keeps complete official runs separate from targeted rechecks. It reports measured token usage and uses documented list pricing where available. Actual charges and missing provider usage remain separate.

Production uses a pooled TLS connection from the Vercel Function to the dedicated Neon database. Prisma migrations and catalogue import use the direct connection from the operator's terminal. Liveness, database health and catalogue readiness use separate endpoints. Model configuration is reported without sending a model prompt. Authenticated MCP limits apply per account, with an IP limit for external callers. Rate limits are per Function instance. Tracking SSE sessions roll over after 60 seconds, and each new read catches up from the persisted order timeline. The maintenance timer for expired sessions and inactive evaluation accounts runs only in standalone production Node. [Production website](https://twiggy-genie-eight-beige.vercel.app) · [Deployment runbook](docs/DEPLOYMENT.md).

The bundled MCP SDK v1 uses Streamable HTTP. Gemini supports native streaming and a compatibility adapter. Groq and OpenRouter use their Chat Completions interfaces. [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/server) · [Gemini compatibility](https://aistudio.google.com/docs/openai) · [Groq compatibility](https://console.groq.com/docs/openai) · [OpenRouter streaming](https://openrouter.ai/docs/api_reference/streaming).

## Account recovery, search and delivery notifications

A recovery request returns the same message for registered and unregistered addresses when email is configured. Resend sends a short-lived link. Only the token hash is persisted, and the raw token is carried in the URL fragment. Successful reset consumes the token and revokes existing sessions transactionally. Login checks that the verified password hash is current before issuing its session.

Explore autocomplete uses authenticated catalogue discovery with the same diet, allergen, budget, opening hours, ETA and cart intent checks as the menu. The browser debounces input and cancels obsolete requests. Recommendation ranking runs after the same eligibility checks. It uses breakfast 06:00–11:00, lunch 11:00–16:00, snacks 16:00–19:00, dinner 19:00–22:00 and late night 22:00–06:00 in Asia/Kolkata. A ten-minute weather cache is keyed by city. Provider failure leaves the meal and profile ranks available.

A transaction recording an order event also records its notification. The combination of owner, order and stage is unique. The authenticated browser polls unread counts and read state, so reconnects and other tabs recover the persisted view. Conversation tracking stores the latest associated owned order and uses that order's authenticated SSE feed.

## Group-order checkout

`GroupOrder` holds the host, restaurant, shared restrictions, budget and cart revision. `GroupMember` limits views to active participants. `GroupItem` references a membership with a composite foreign key, so each account manages its own quantities. The browser polls authenticated snapshots every three seconds while the tab is visible. Invite tokens use 32 random bytes, are stored as hashes, and expire after 24 hours. Links carry the raw credential in the URL fragment and rotation revokes earlier links.

Preview and placement run in serializable transactions. The quote snapshots the group revision, member profile versions, dish IDs, quantities, prices, total and delivery estimate. The backend rechecks the host's delivery profile, combined and per-participant budgets, opening hours, ETA, and saved and shared dietary and allergen restrictions. Guests have no checkout access. The first approval above ₹2,000 consumes its quote and issues a fresh second stage. A unique group reference on the order enforces a single simulated placement. Group orders reuse the persisted delivery timeline and notification events. Personal carts and the existing MCP tool contracts stay independent of this group workflow.
