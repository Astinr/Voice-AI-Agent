# Relay API

Run npm run dev. Use the printed loopback address. This unauthenticated single-user simulator accepts mock data only. Keep it private. Use Content-Type application/json for POST and the same browser origin. Include the current run from GET /state in mutations to detect stale pages.

| Method and route | Fields and behavior |
|---|---|
| GET /state | Returns run, days, day, schedule, calls, waiting, live and provider. Provider indicates configuration. |
| GET /health | Returns postgres and mongo booleans from SELECT 1 and a MongoDB ping, plus checkedAt. |
| POST /scenario | number from 1 to 8 for the assignment checks. Returns passed, engine, action and reason without changing bookings. May use live model quota. |
| POST /speech | language (en-IN or hi-IN) with either text (up to 900 characters) for PCM speech output or audio (base64 WAV) for transcription. Requires Gemini. |
| POST /understand | text, optional field (problem, landmark, slot), known (previous fields) and language (en, hi, hinglish). Returns memory, missing, detected and fallback or direct for a special case. No scheduling changes. |
| POST /call | id (1–14), key ("1", "2", "3", "7" or null), text, optional language, turns, confidence (0–1), durationMs, retry (open missed ticket) and day (only for key "3"). Returns updated state. |
| POST /assign | ticket and assignee (Riya, Vikram, Farah or empty string). Records the change. |
| POST /resolve | ticket, note and action (hold, cancel, book). For book supply slot and optionally day. |
| POST /batch | {} on a fresh simulation processes ten fixtures and may use live quota. |
| POST /reset | Requires confirm true and current run. Archives SQL data in relay_archive and starts a fresh mock dataset including fresh consent flags. Previous MongoDB documents remain under their old run. No UI restore. |

## PowerShell example

The first POST extracts details. The second moves Home 5 on a fresh simulator.

~~~powershell
$base = 'http://127.0.0.1:3000'
$state = Invoke-RestMethod "$base/state"
$body = @{text='My fridge leaks';field='problem';run=$state.run} | ConvertTo-Json
Invoke-RestMethod "$base/understand" -Method Post -ContentType application/json -Body $body
$move = @{id=5;key='3';text='AC leaking | Park | 16:00';day=$state.days[1];run=$state.run} | ConvertTo-Json
Invoke-RestMethod "$base/call" -Method Post -ContentType application/json -Body $move
~~~

Use YYYY-MM-DD from days and 09:00, 11:00, 14:00 or 16:00. Holds reserve capacity. A full slot creates a human review. The client passes known details to continue a conversation. Only /speech accepts audio. A speech confidence below 0.65 redirects a proposed booking or cancellation to review.

200 means handled, including review. Inspect action, reason and warning. 400 means invalid input, 403 host, origin or content type mismatch, 404 unknown POST, 409 stale or unavailable operation, 413 body above 10,000 characters (610,000 for /speech), 500 server failure. Refresh state before retrying a mutation because SQL can commit before log delivery fails.

Gemini retries transient transport failures, HTTP 408, 429 and selected 5xx responses up to twice. A long Retry-After stops retries. Complete structured inputs can use local rules. Unresolved details go to review. FAQ retrieval can fall back to hand-built concept vectors. Cosine similarity is not a calibrated probability.
