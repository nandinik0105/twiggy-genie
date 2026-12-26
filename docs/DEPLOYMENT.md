# Deployment runbook

The production site uses the existing Vercel project and the dedicated `twiggy_genie` database on Neon. `/live` checks the process, `/health` checks database connectivity, and `/ready` checks catalogue readiness and reports provider configuration without calling the model. [Public site](https://twiggy-genie-eight-beige.vercel.app) · [Production readiness](https://twiggy-genie-eight-beige.vercel.app/ready)

## Vercel and Neon

1. Open the dedicated database in Neon. Use an unpooled TLS connection as the database owner for migrations and the official seed. On Windows, run the bootstrap below and enter the connection at the masked prompt. It accepts a direct URL or the quoted `psql` command from Neon. Use `-VerifyIdempotency` to repeat the import and compare fingerprints. Expect 120 restaurants and 3,000 dishes. [Neon console](https://console.neon.tech/) · [Catalogue verification](../DATASET_VERIFICATION.md)

   ```powershell
   powershell.exe -NoProfile -File .\scripts\neon-bootstrap.ps1
   ```

   On other systems, supply the direct `DATABASE_URL` through a trusted terminal and run `npm ci`, `npm run db:generate`, `npm run db:migrate` and `npm run db:seed` after extracting the archive.

2. Use the Git-linked Vercel project. The repository's `vercel.json` defines the build and routing. Configure these variables in **Production**. Prefer a separate runtime database role with access to the app tables and sequences. Store the pooled URL and Gemini key as sensitive values in Vercel. Keep the unpooled migration URL in the operator's environment. [Vercel sign-in](https://vercel.com/login) · [Sensitive variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables) · [Neon pooling](https://neon.com/docs/connect/connection-pooling)

   | Variable | Production value |
   |---|---|
   | `DATABASE_URL` | Pooled Neon TLS URL for `twiggy_genie` |
   | `APP_BASE_URL` | Exact public HTTPS origin |
   | `LLM_PROVIDER` | `gemini` |
   | `LLM_API_KEY` | Gemini API key |
   | `LLM_MODEL` | `gemini-3.5-flash-lite` |
   | `GEMINI_REQUEST_INTERVAL_MS` | `4250`, or `12250` for a five-request-per-minute project |
   | `TRUST_PROXY_HOPS` | `1` for standard Vercel ingress |

3. Apply pending migrations before releasing code that needs them. The group-order migration `20261226000300_group_orders` adds a checkout source to orders. After any group checkout, rollback builds must support that source and retain the migration. Release deliberately through the Git-linked production branch, then run the checks below.

## Production verification

1. Check `/live`, `/health`, `/ready`, and `/api/cities`. Confirm the catalogue counts and verify signup, secure session cookies, profile persistence and logout.
2. Create fresh evaluation users with the README request. Verify the token-only response, cart isolation, and authenticated Streamable HTTP. Use the official SDK or MCP Inspector to exercise the eight required tools, including a simulated checkout after human approval. [MCP setup and token request](../README.md#mcp-integration)
3. Run a live Genie ordering turn, confirm a reviewed preview and observe the tracking stream across reconnect. On a separate high-budget account, check that an order above ₹2,000 requires two approvals and creates only one order. Check that cart changes appear in a second tab.
4. Run the full evaluation against the intended origin when the provider has quota and the restaurants are open. In PowerShell, set `$env:EVAL_BASE_URL = 'https://twiggy-genie-eight-beige.vercel.app'` before `npm run eval`. Keep credentials out of reports and screenshots. [Recorded verification](PRE_SUBMISSION_AUDIT.md)

## Standalone Render option

The included `render.yaml` runs the Express service with Node.js 24 and uses `/ready`. Prepare a dedicated managed PostgreSQL database as above. Supply the lower-privilege `DATABASE_URL`, model credentials, and exact assigned HTTPS origin. Render supplies `PORT` and the Blueprint sets `HOST`. Verify proxy trust and exercise both chat and tracking streams after deployment. Free web services can sleep, and free Render PostgreSQL expires in 30 days. Check hosting coverage through the competition availability deadline of January 31, 2027. [Render Blueprint](../render.yaml) · [Render free service limits](https://render.com/docs/free)

## Optional recovery email and weather

In Resend, use a verified sending domain with click tracking disabled so reset links stay direct. Create a **Sending access** key restricted to that domain. In Vercel, add `RESEND_API_KEY` as a **Secret** for **Production** and set `PASSWORD_RESET_FROM` to an address on the same domain, with **Twiggy Genie** as the display name. Confirm `APP_BASE_URL` is the exact production HTTPS origin before deploying. [Resend key permissions](https://resend.com/docs/dashboard/api-keys/permissions) · [Vercel secret variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

For local recovery tests, use a process-scoped key and the same verified sender. In PowerShell, enter the key at a masked prompt before starting the app from that terminal.

```powershell
$env:RESEND_API_KEY = (New-Object System.Net.NetworkCredential('', (Read-Host 'Resend sending key' -AsSecureString))).Password
$env:PASSWORD_RESET_FROM = Read-Host 'Verified sender, including the Twiggy Genie display name'
npm start
```

`PASSWORD_RESET_TTL_MINUTES` defaults to 15. Check `/ready`, then use a dedicated account and an authorized mailbox to verify receipt, the reset link, and sign-in with the new password. Readiness reports configuration presence. Inbox delivery requires a real test.

Set `WEATHER_ENABLED=false` to disable Open-Meteo weather while retaining meal recommendations. [Open-Meteo terms](https://open-meteo.com/en/terms)

## Local Windows credentials

`scripts/gemini-local.ps1 -StoreKey` stores the Gemini key using Windows DPAPI. Use `-FromClipboard` with `-StoreKey` if masked terminal paste fails. Run the script without the storage flags to launch the app. Use `-Model` to override the default model.

For the existing portable database in `.local/pgdata`, stop PostgreSQL before running `scripts/postgres-local.ps1 -SecureExistingCluster` to create separate DPAPI-protected administration and runtime credentials. Launch `scripts/postgres-local.ps1` and `scripts/gemini-local.ps1` in separate terminals. PostgreSQL listens on `127.0.0.1:55439` with SCRAM authentication. Use `scripts/postgres-local.ps1 -Migrate` for migrations. Keep the saved credentials out of `.env`.
