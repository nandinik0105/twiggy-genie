# Competition deployment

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

## Competition availability

Free Render web services can sleep and cold-start. Render's free PostgreSQL expires after 30 days, which is shorter than the competition window from December 24, 2026 to January 31, 2027. Use a separately managed database and verify the chosen hosting plan covers the required period. Account access and any paid plan require the owner's decision. [Render free-service limits](https://render.com/docs/free).
