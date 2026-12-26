# Official dataset verification

The official ZIP was downloaded from the [competition archive](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip). Its SHA-256 is `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`. All six extracted files matched the local copies byte for byte, including the 40 unchanged intents and their expected outcomes.

| City | Archive restaurants | Neon restaurants | Archive dishes | Neon dishes |
|---|---:|---:|---:|---:|
| Bengaluru | 20 | 20 | 500 | 500 |
| Chennai | 20 | 20 | 500 | 500 |
| Delhi | 20 | 20 | 500 | 500 |
| Hyderabad | 20 | 20 | 500 | 500 |
| Mumbai | 20 | 20 | 500 | 500 |
| Pune | 20 | 20 | 500 | 500 |
| **Total** | **120** | **120** | **3,000** | **3,000** |

The CSV and JSON catalogue files agree on every field after decoding CSV booleans, numbers and semicolon-separated allergen lists. The importer uses JSON. It preserves IDs, names, locations, cuisines, descriptions, opening hours, availability, price bands, ratings, preparation times and the original dish-to-restaurant links. It converts rupees to integer paise, sorts and deduplicates normalized allergen codes, and maps the source diet values to the corresponding database enum. Every allergen array in the source is recognized.

The comparison used SHA-256 digests of normalized source rows and production Neon rows. Each digest covers all columns in PostgreSQL's canonical JSONB representation, with records ordered by ID using C collation and joined by line feeds.

| Table | Matching SHA-256 |
|---|---|
| Restaurants | `83009da9b409e3ef0b9fd02cda27aefb47198bb006a53947ae3eb1bcb0ccf400` |
| Dishes | `4ace868079fcf7a6bd4e7481a99a944ce7c2599041dd0e91f8e8953c982e2b61` |

**Verified** with zero missing, unexpected, duplicate or mismatched catalogue records. All 120 restaurants have 25 dishes and zero dishes have a missing restaurant. Neon reports 111 restaurants marked open in the source data. Actual ordering availability also depends on the local opening hours. The README describes the spice scale as 1–5, and the actual data contains 430 level-0 dishes. The application preserves the observed 0–5 range.

The archive includes prompt injection text in the descriptions of R023, R058 and R118. The data remains intact. The descriptions are excluded from model-facing commerce results and covered by the MCP integration tests.

The production comparison used read-only queries. The initial deployment recorded identical fingerprints across two seed runs. The later pre-submission audit verified all five migrations and ran its repeat-seed check in isolation. [Pre-submission evidence](docs/PRE_SUBMISSION_AUDIT.md)

Intent 5 has a ₹400 saved budget and expects a second confirmation on an order above ₹2,000. The budget stays enforced. Intents 15 and 29 request chicken biryani in Delhi and Pune respectively, where the archive has no exact match. The catalogue and evaluation expectations were preserved.
