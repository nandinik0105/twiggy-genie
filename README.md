# Twiggy Genie

Twiggy Genie is an India AI Open competition project for finding food and placing a simulated order through chat or an external MCP client. It uses the official catalogue and checks diet, declared allergens, budget, delivery time and opening hours before checkout.

[Live demo](https://twiggy-genie-eight-beige.vercel.app) · [MCP setup](#mcp-integration) · [Evaluation dashboard](https://twiggy-genie-eight-beige.vercel.app/evaluations) · [Competition audit and walkthrough](docs/FINAL_COMPETITION_READINESS.md)

![Twiggy Genie landing page](docs/screenshots/landing.png)

[Genie workspace](docs/screenshots/genie.png) · [Explore and autocomplete](docs/screenshots/explore.png) · [Mobile landing page](docs/screenshots/mobile.png)

## What it does

- **Genie chat** streams model responses, catalogue cards and tool activity. Type in English, Hindi or Hinglish, or dictate an editable draft on supported browsers.
- **Discovery and checkout** use the official restaurant and dish IDs and prices. The Safety Shield shows the checks behind an itemized preview. Checkout requires explicit approval, with a second approval above ₹2,000. Track or cancel eligible simulated orders.
- **Group orders** use expiring invitations and a shared cart. Members edit their own items, and only the host can check out.
- **Recommendations** use eligible dishes, Kolkata meal periods, optional weather and completed orders when preference memory is enabled. Explore includes closed restaurants by default. Select **Open now** for immediate ordering.

## Local setup

Use Node.js 22.12+ or 24, npm and PostgreSQL. Docker Compose starts a local database. An existing local instance also works with a matching `DATABASE_URL`.

1. Download the official archive and extract it into `data/twiggy_genie_v1/`. [Competition archive](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) · [Dataset verification](DATASET_VERIFICATION.md)
2. Copy `.env.example` to `.env`. Set `APP_BASE_URL=http://localhost:3000` for the built app.
3. Run the following from the repository root.

```sh
docker compose up -d --wait
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run build
npm start
```

Open the local app. To develop with hot reload, set `APP_BASE_URL=http://localhost:5173` and run `npm run dev` and `npm run dev:client` in separate terminals. Vite proxies the API to port 3000. [Local app](http://localhost:3000)

For Genie chat, set `LLM_PROVIDER` (`gemini`, `groq` or `openrouter`), `LLM_API_KEY`, and `LLM_MODEL` to a supported tool-calling model. Browse, manual checkout, and external MCP are available independently. `.env.example` lists the other settings, including confirmation expiry, proxy trust, delivery fees and simulator speed. [Environment template](.env.example) · [Windows credential setup](docs/DEPLOYMENT.md#local-windows-credentials)

## MCP integration

Use **Streamable HTTP** with `Authorization: Bearer TOKEN`. Sign in to create a one-hour connector token, or obtain a 24-hour token for a fresh isolated evaluation account. Override the origin in this example to target your local instance. [Integration page](https://twiggy-genie-eight-beige.vercel.app/integration) · [Public MCP endpoint](https://twiggy-genie-eight-beige.vercel.app/mcp)

```sh
curl -X POST https://twiggy-genie-eight-beige.vercel.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

The response is `{"token":"…"}`. Supported diets are `veg`, `jain`, `eggetarian` and `nonveg`. Without coordinates the service uses the city's catalogue average for ETA. An omitted address uses a labeled demo address.

Run `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, enter the endpoint, and add the bearer header before connecting. List the tools and call `view_cart`. The public transport was verified with the official TypeScript SDK. An unauthenticated request returns HTTP 401.

| Workflow | Tools |
|---|---|
| Discover restaurants and dishes | `search_restaurants`, `get_menu` |
| Manage a cart | `add_to_cart`, `view_cart`, `update_cart` |
| Review and place | `preview_order`, `place_order` |
| Track and cancel | `track_order`, `cancel_order`, `get_recent_orders` |

Tool results include `ok` and typed `data` or an `error` with a code and message. Display the full preview and obtain human consent before submitting its confirmation ID. Above ₹2,000, obtain separate consent before submitting the second ID. External clients collect that consent in their own interface. [Tool definitions](server/src/mcp.ts) · [Checkout design](ARCHITECTURE.md#order-sequence)

## Testing and evaluation

- Run `npm test`. For database integration coverage, set `TEST_DATABASE=1` and point `DATABASE_URL` to an **isolated, seeded database**. Some tests temporarily change catalogue fields.
- Run `npm run test:browser` against the built app with Chrome available. Use `E2E_BASE_URL` to select the test origin.
- Start the app with a real provider and run `npm run eval` during restaurant operating hours in Asia/Kolkata. Use `EVAL_BASE_URL` to select the target. Use `npm run eval -- --intents=2` for a targeted recheck. Full runs and rechecks each write timestamped JSON and Markdown output to `evals/results/`.

The December 26 release run with Gemini 3.5 Flash-Lite passed **35/40 (87.5%)**, with **zero detected constraint violations**, 13.98 s mean latency and 25.03 s P95. The baseline passed **37/40 (92.5%)**. The release run began just after 11 p.m. in Kolkata. Intents 1 and 3 failed in that run. Intent 5 conflicts with its saved ₹400 cap, and the exact dishes in intents 15 and 29 are absent in the requested cities. The release report includes observed token usage and list-price value. Total cost is unavailable because usage was incomplete. [Release run](evals/results/official-2026-12-26T17-31-37-916Z-898b3831.md) · [Baseline](evals/results/official-2026-12-26T17-19-31-890Z-6b18b8db.md) · [Historical reports and rechecks](evals/results/)

## Deployment and limitations

The production app runs on Vercel with a dedicated Neon PostgreSQL database. The runbook covers secrets, migrations, deployment verification and the standalone Render option. [Deployment runbook](docs/DEPLOYMENT.md) · [Production readiness](https://twiggy-genie-eight-beige.vercel.app/ready) · [Architecture](ARCHITECTURE.md)

Orders, delivery and payments are simulated. Allergen checks use catalogue declarations and cannot establish cross-contact. ETA is an estimate. Recovery email requires a verified Resend sender. Model availability depends on provider quotas, and consumer-client OAuth was outside the verified MCP setup. [Evidence and limitations](docs/PRE_SUBMISSION_AUDIT.md#what-to-disclose)

Codex assisted with catalogue inspection, planning, implementation, generated landing photography, tests and verification. The repository history records the development work.
