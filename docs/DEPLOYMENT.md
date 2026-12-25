# Competition deployment

## Vercel and Neon

1. Open [Neon Console](https://console.neon.tech/) and sign in. Create a dedicated project named `twiggy-genie` on the Free plan. Create a database named `twiggy_genie` in that project. If choosing a region, keep it close to the Vercel project's Functions region.
2. In Neon, select **Connect**, choose the `twiggy_genie` database and its owner role, then turn **Connection pooling** off. Copy the direct TLS connection string. From this repository on Windows, run the command below and paste the string only at the masked prompt. It applies migrations and seeds the original archive. Confirm the output shows 120 restaurants and 3,000 dishes.

   ```powershell
   powershell.exe -NoProfile -File .\scripts\neon-bootstrap.ps1
   ```

   The bootstrap accepts the direct URL or the single quoted `psql` command produced by Neon. Use `-VerifyIdempotency` to repeat the import and compare the catalogue fingerprint. For an existing dedicated database, the migration only applies pending files and the seed upserts catalogue rows by their official IDs.

3. Open [Vercel Dashboard](https://vercel.com/dashboard), sign in with GitHub if prompted, and select your personal Hobby scope. Open the Git-linked `twiggy-genie` project. If GitHub access is needed, grant the Vercel GitHub App access to `nandinik0105/twiggy-genie`, then import the repository at its root. The repository's `vercel.json` defines the build and routing.
4. In **Settings → Environment Variables**, select **Production**. In Neon **Connect**, switch **Connection pooling** on and choose the dedicated database. Prefer an application role with access to the app's tables and sequences. Keep the direct migration connection local. Add the Vercel variables below. Mark the database URL and Gemini key **Sensitive**. Paste those values directly into Vercel.

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Pooled TLS Neon URL for `twiggy_genie` |
   | `LLM_API_KEY` | Your Gemini API key from Google AI Studio |
   | `LLM_PROVIDER` | `gemini` |
   | `LLM_MODEL` | `gemini-3.5-flash-lite`, the model used for the verified local runs |
   | `GEMINI_REQUEST_INTERVAL_MS` | `4250` |
   | `APP_BASE_URL` | The exact public production origin in Vercel Domains, including `https://` |
   | `TRUST_PROXY_HOPS` | `1` for the standard Vercel ingress |

5. Redeploy to Production after saving the variables. Check the public production URL, `/health`, `/ready`, and `/api/cities` before live testing. Run Genie on that exact origin. Use the same origin plus `/mcp` in the official MCP Inspector with a fresh evaluation bearer token.

Vercel serves the built Vite frontend and routes HTTP API requests to the Express Function. Genie and external clients use authenticated Streamable HTTP. Genie connects to `/mcp` at the configured `APP_BASE_URL` with a short-lived bearer session for the current user. Order progression is calculated from durable timestamps when API and tracking requests read orders. Tracking streams reconnect periodically.

The production origin is `https://twiggy-genie-eight-beige.vercel.app`. Use that origin for browser testing and append `/mcp` for the official SDK or MCP Inspector. Set the evaluation target in PowerShell before running the official suite from the repository.

```powershell
$env:EVAL_BASE_URL = 'https://twiggy-genie-eight-beige.vercel.app'
npm.cmd run eval
```

Run the full suite only when the configured provider has sufficient quota. Use `TEST_DATABASE=1` against an isolated, seeded database for automated database tests.

[Vercel sensitive variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables) · [Neon connection pooling](https://neon.com/docs/connect/connection-pooling).

## Render and managed PostgreSQL

The [public GitHub repository](https://github.com/nandinik0105/twiggy-genie) is the deployment source. Twiggy Genie runs as one Node.js 24 Express service with managed PostgreSQL. The Render Blueprint uses `/ready` after the official catalogue is available. `/live` confirms the process responds and `/health` checks database connectivity. Readiness reports configured AI status without generating any model traffic.

1. Sign in to [Neon Console](https://console.neon.tech/) and create a dedicated PostgreSQL project and database for Twiggy Genie. Use a TLS connection string for this database. The existing unrelated Supabase project and all local account data stay outside the deployment. [Neon connection instructions](https://neon.com/docs/connect/connect-from-any-app).
2. In a trusted terminal, set `DATABASE_URL` from your secret manager for the new database's administration role. Run `npm ci`, `npm run db:generate`, `npm run db:migrate`, and `npm run db:seed` with the original ignored competition archive extracted. Verify the seed output reports 120 restaurants and 3,000 dishes. Create a separate runtime login with connection, schema usage, access to application tables and sequences, and the required read/write grants. Use this lower-privilege connection in the web service. Keep migration credentials separate.
3. Sign in to [Render](https://dashboard.render.com/) and import the repository using `render.yaml`, after publishing the readiness commit. If GitHub asks which repositories Render can access, select this repo. Enter the dedicated runtime connection as the protected `DATABASE_URL` and the Gemini credential as protected `LLM_API_KEY`. Set `APP_BASE_URL` to the exact HTTPS origin Render assigns before accepting the deployment. Render supplies `PORT` and the Blueprint sets `HOST`. Verify the trusted proxy hop count matches the deployed topology. [Blueprint fields](https://render.com/docs/blueprint-spec).
4. Open the HTTPS application and verify `/live`, `/health`, `/ready`, and `/api/cities`. Use the Integration page or the exact evaluation token request below. Select Streamable HTTP in MCP Inspector, enter the public origin plus `/mcp`, and send `Authorization: Bearer <issued token>`. List the tools, connect an authenticated cart, and verify chat and tracking streams remain unbuffered.

```sh
curl -X POST "$APP_BASE_URL/api/eval/token" \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

The response has one `token` field. Every successful request creates a fresh isolated evaluation user. Use the public demo only after verifying the browser flow, consent stages, and signed MCP requests.

## Deployment verification

1. Confirm `/ready` reports 120 restaurants, 3,000 dishes, a reachable database, and the configured Gemini model. Check that the site's session cookie is secure and HTTP-only on the assigned HTTPS origin.
2. Create two evaluation users with the request above. Confirm that the response contains only `token` and that the second user cannot see or change the first user's cart or orders.
3. Connect the official MCP Inspector using the first token. List `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`. Walk the tools in that order with an open vegetarian restaurant and a dish verified against the user's allergy and budget. Obtain human consent at the preview step and cancel while the order remains eligible.
4. On the website, verify registration, login, profile persistence and logout. Run a live Gemini ordering conversation, type an approval after reviewing its preview, and monitor the authenticated delivery stream. Verify a reconnect resumes from the current order status and that cart changes appear in a second tab.
5. For a separate test account with sufficient budget, verify an order over ₹2,000 creates zero orders after the first approval and one after the second. Use the browser's microphone on the public site to verify editable transcripts and permission handling.

Record the deployment URL, the exact MCP URL, and the verified commit in the developer report. Keep credentials and bearer tokens out of screenshots and reports.

## Competition availability

Free Render web services can sleep and cold-start. Render's free PostgreSQL expires after 30 days, which is shorter than the competition window from December 24, 2026 to January 31, 2027. Use a separately managed database and verify the chosen hosting plan covers the required period. Account access and any paid plan require the owner's decision. [Render free-service limits](https://render.com/docs/free).

## Optional password recovery and weather

For production recovery email, add a domain you control to Resend and publish its DNS records. After Resend shows the domain as verified, create a sending API key and add it as sensitive Production variable `RESEND_API_KEY`. Set `PASSWORD_RESET_FROM` to a sender on the verified domain, for example `Twiggy Genie <no-reply@your-domain>`. Redeploy. Test delivery with an account whose mailbox you control. `PASSWORD_RESET_TTL_MINUTES` defaults to 15. The production app uses the exact configured HTTPS origin in links. [Resend email API](https://resend.com/features/email-api).

The competition demo uses the free non-commercial Open-Meteo feed. Set `WEATHER_ENABLED=false` to disable it without affecting ordering. Readiness reports whether recovery and weather are configured. Live delivery and provider reachability are checked separately. [Open-Meteo API terms](https://open-meteo.com/en/terms).

## Group order rollout

Apply the checked-in Prisma migration `20261226000300_group_orders` before deploying the group-order application. This migration adds group, membership, line item and confirmation tables and permits orders to reference a group. A database constraint requires exactly one checkout source per order. To roll back after groups have placed orders, use a build that supports the group checkout source and retains the group migration.
