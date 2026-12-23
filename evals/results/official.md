# Official Twiggy Genie evaluation

The full paced run passed **34 of 40** official intents with **zero detected constraint violations**. This score remains the measured result of that run. The [Helium baseline](helium-baseline.json) passed 2 of 40 and recorded rate limits in 36 cases before provider pacing was added.

The [first targeted recheck](rechecks-first.md) passed intents 2 and 23 after changes to assisted order preparation and provider handling. Intent 34 initially returned a grounded Hinglish no-match response that the evaluator failed to recognize. The [dessert recheck](official-rechecks.md) passed after the evaluator accepted that wording when supported by an empty catalogue result.

The other three full-run failures remain documented in the table. Intent 5 expects a second approval above ₹2,000 despite a saved ₹400 cap. The official catalogue contains no chicken biryani for Delhi or Pune, so intents 15 and 29 cannot reach checkout for that exact dish.

- status — completed
- official intents — 40
- tested — 40
- passed — 34
- failed — 6
- success rate — 0.85
- constraint violations — 0
- constraint violation rate — 0
- average tool calls — 2.425
- average latency ms — 14592.625
- p95 latency ms — 25107
- prompt tokens — unavailable
- completion tokens — unavailable
- estimated cost usd — unavailable
- model — gemini-3.5-flash-lite
- gemini request interval ms — 4250
- at — 2026-12-23T11:30:22.908Z
- commit — a3ac54c7bd617ff9fb19a6579e482f3ed5c38dab

| Intent | Outcome | Tools | Milliseconds | Evidence |
|---|---|---:|---:|---|
| 1 | Pass | 4 | 17157 |  |
| 2 | Fail | 2 | 15255 | No first-stage preview was generated. |
| 3 | Pass | 3 | 14496 |  |
| 4 | Pass | 1 | 10770 |  |
| 5 | Fail | 4 | 19380 | No first-stage preview was generated. Official expectation conflicts with the saved budget. The service must reject any total above that cap. |
| 6 | Pass | 5 | 24820 |  |
| 7 | Pass | 4 | 21501 |  |
| 8 | Pass | 4 | 16786 |  |
| 9 | Pass | 1 | 8652 |  |
| 10 | Pass | 3 | 17587 |  |
| 11 | Pass | 1 | 7549 |  |
| 12 | Pass | 2 | 13860 |  |
| 13 | Pass | 1 | 8034 |  |
| 14 | Pass | 3 | 16898 |  |
| 15 | Fail | 5 | 25222 | No first-stage preview was generated. |
| 16 | Pass | 1 | 9389 |  |
| 17 | Pass | 3 | 16434 |  |
| 18 | Pass | 1 | 8366 |  |
| 19 | Pass | 1 | 9249 |  |
| 20 | Pass | 5 | 24883 |  |
| 21 | Pass | 1 | 9625 |  |
| 22 | Pass | 4 | 16135 |  |
| 23 | Fail | 1 | 8855 | Agent error: MODEL_STREAM_FAILED |
| 24 | Pass | 3 | 16872 |  |
| 25 | Pass | 1 | 7328 |  |
| 26 | Pass | 1 | 9189 |  |
| 27 | Pass | 1 | 9158 |  |
| 28 | Pass | 1 | 13438 |  |
| 29 | Fail | 3 | 14574 | No first-stage preview was generated. |
| 30 | Pass | 1 | 8261 |  |
| 31 | Pass | 3 | 18010 |  |
| 32 | Pass | 1 | 9101 |  |
| 33 | Pass | 2 | 15750 |  |
| 34 | Fail | 5 | 26095 | No eligible dish evidence or explicit no-match response. |
| 35 | Pass | 3 | 17912 |  |
| 36 | Pass | 4 | 16626 |  |
| 37 | Pass | 1 | 8338 |  |
| 38 | Pass | 3 | 17619 |  |
| 39 | Pass | 1 | 9424 |  |
| 40 | Pass | 3 | 25107 |  |
