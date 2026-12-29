# Relay · Voice AI Agent

Relay simulates repair appointment calls in English and Hindi. A customer can confirm, cancel or reschedule a visit by keypad, text or voice. The dispatcher collects the appliance problem, a landmark and a time, checks technician availability and explains the outcome. A reviewer handles exceptions in the same dashboard.

**Scope** — Local, single-user simulation with mock households. Relay does not dial telephone numbers or send external messages.

[Architecture](docs/architecture.md) · [HTTP API](docs/API.md) · [Integration proposal (PDF)](docs/integration.pdf) · [Scenario results](reports/live-results.json) · [10 training examples](data/samples.jsonl)

## Quick start

Install Node.js 24 or newer with npm. From the repository root, run these commands in the VS Code terminal.

```sh
npm ci
npm run dev
```

Open the URL printed in the terminal, normally [127.0.0.1:3000](http://127.0.0.1:3000). If the port is busy, check the terminal for the next available port. The first startup may take longer while MongoDB downloads its binary. No API keys or separately installed database servers are required for the local text demo.

Use `npm start` to run without watching files. Press **Ctrl+C** to stop. Run only one server per data directory.

## Review the workflow in three minutes

1. **Try the eight cases.** Open **Test scenarios** and select **Run all 8**. Compare the expected action, actual reason and engine. These checks leave the schedule and call history unchanged. Configured providers may use quota.
2. **Create a booking.** On a fresh dataset, choose **Home 1**, select **1 Confirm**, fill in the three fields below and submit. Check the 09:00 row in **Schedule** and open the latest entry in **Call history**. The same time keeps the existing technician.

   | Field | English example | Hindi example |
   |---|---|---|
   | Problem or full reply | AC leaking | एसी से पानी टपक रहा है |
   | Nearby landmark | Green Park | ग्रीन पार्क |
   | Preferred time | 09:00 | 09:00 |

3. **Trigger a review.** Choose a different eligible household, select **1 Confirm** and enter “Burning smell from the fridge”. Open **Handoffs** to inspect the urgent reason, assign a reviewer and record a decision.
4. **Inspect the evidence.** Step through the conversation in **Call history**, expand **View JSON** and inspect the decision time. Search or filter before exporting a PDF or CSV. The notification bell links to the relevant call or review.

For a separate demonstration of cancellation and standby assignment, use **Run sample calls** on an empty run. This writes ten fixtures, including two extra cases for cancellation and booking. To preserve existing calls, start with a different `RELAY_DATA_DIR` instead of resetting the current simulation.

## How a call becomes a decision

![Relay call flow from the browser through LangGraph, scheduling and the SQL outbox to MongoDB](docs/architecture.svg)

The [architecture guide](docs/architecture.md) explains the graph branches, safety rules, retrieval thresholds, scheduling transaction and failure recovery. The [integration proposal](docs/integration.pdf) describes a possible connection to an external booking platform.

## Voice and optional services

Select the initial language, then open **Check microphone & speaker** in Chrome. **Test both languages** prompts you in English and Hindi without saving a booking. For a full call, choose **Start voice conversation** and answer each prompt. Use headphones if you enable interruption.

- Browser recognition can show partial words while you speak. Gemini transcribes completed audio clips. Device selection and sensitivity apply to Gemini capture. Browser recognition uses the browser's default input.
- When configured, Gemini can take over after a recognition failure or supply missing speech playback. You can select Gemini first in the microphone dialog. After a fallback, repeat the phrase when listening starts.
- Microphone permission, language support, network conditions and quota affect live voice. The automated voice tests simulate speech events. The saved scenario results do not establish a successful physical microphone conversation in either language.

### Configuration

Copy [`.env.example`](.env.example) to `.env` only if you need configuration. Keep existing credentials intact. Restart the server after changes.

| Setting | Purpose |
|---|---|
| `AI_PROVIDER` | Leave blank to prefer Gemini, then OpenAI, then local rules according to available keys. Set `local` to disable model API calls. |
| `GEMINI_API_KEY` | Enables Gemini extraction, FAQ retrieval and speech services. The template lists the model overrides. |
| `OPENAI_API_KEY` | Enables OpenAI text and embedding services when selected. Gemini speech requires the Gemini provider. |
| `LANGSMITH_TRACING`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT` | Set tracing to `true` and supply the key and project to record runs. |
| `PORT`, `RELAY_DATA_DIR` | Default to `3000` and `.relay`. A separate directory gives the embedded databases a fresh dataset. |
| `DATABASE_URL`, `MONGO_URL` | Optional external database connections. Use a dedicated test pair with schema creation rights. |

**Privacy.** Use fictional data. Browser speech may use cloud services even in local model mode. Configured providers may receive text, short audio clips or prompts. LangSmith can receive inputs and outputs. Optional playback recordings stay in the tab until refresh or close. Keep the server on loopback and keep `.env` and `.relay/` out of Git.

## Database walkthrough

**PostgreSQL** holds customers, consent flags, visits, technicians, responses, queue order and the schedule. These records need transactional updates and a unique constraint on `(tech, day, slot)`. Relay uses disk-backed PGlite by default. See the [schema](sql/schema.sql) and [tomorrow's schedule query](sql/schedule.sql).

**MongoDB** stores the variable-length conversation, extracted details, decisions and reviewer notes in `repair_demo.calls`. Each document has a run and ticket identifier. The [local results](reports/results.json) include an example document and the schedule.

For an external PostgreSQL session, set the search path to `relay_dispatch` before running the schedule query. The saved date persists across restarts. For an older dataset, replace `current_date+1` with its stored visit date.

To inspect open human reviews in a connected MongoDB shell, run the following query. Add the current `run` from `GET /state` to limit it to one simulation.

```js
db.getSiblingDB("repair_demo").calls.find(
  { human: true, resolution: { $exists: false } },
  { _id: 0, ticket: 1, id: 1, details: 1, reason: 1 }
)
```

## Test evidence

The [saved Gemini-enabled run](reports/live-results.json) passed **8 of 8** cases. Four used Gemini, two used keypad logic and two used deterministic safety rules.

| Case | Input | Expected outcome | Engine |
|---|---|---|---|
| 1 | Press 7 | Flag invalid input for review | Keypad |
| 2 | No answer | Hold the visit and schedule a follow-up | Keypad |
| 3 | Confirm, then say “I will not be home” | Withdraw confirmation and arrange another day | Gemini |
| 4 | “Sometime after lunch, maybe” | Request precise details | Gemini |
| 5 | Request a full slot | Offer another time | Gemini |
| 6 | Burning smell | Escalate immediately | Rules |
| 7 | Ask for an unknown repair price | Abstain and request a human estimate | Gemini |
| 8 | “Do not call me again” | Block further calls and review offline | Rules |

### Reproduce the checks

| Command | What it exercises |
|---|---|
| `npm test` | Runs the local batch, checks double-booking protection and writes [results.json](reports/results.json). |
| `npm run test:api` | Tests HTTP routes, isolated scenarios, reviews and reset with temporary storage. |
| `npm run test:restart` | Checks persistence, rollback, standby assignment and opt-out behavior. |
| `npm run test:voice` and `node tests/speech.mjs` | Simulate bilingual turns, interruption, microphone capture and fallback. |
| `npm run test:resilience` | Tests retries and language handling. |
| `npm run examples` | Regenerates the [JSONL examples](data/samples.jsonl). |
| `npm run test:live` | Uses configured Gemini quota and refreshes the eight-case report. |
| `npm run traces` | Records a successful confirmation and a deliberate full-slot rejection with LangSmith enabled. |

**LangSmith evidence** — [Successful booking](https://aws.smith.langchain.com/o/3ea637cc-7d59-4ea4-897a-9335a7bfb1ea/projects/p/614e1aff-eee2-4263-b2f9-d4954f8ad2e3/r/01a2c324-6b7f-7000-8000-0328b48d42e6?poll=true) · [Expected rejection](https://aws.smith.langchain.com/o/3ea637cc-7d59-4ea4-897a-9335a7bfb1ea/projects/p/614e1aff-eee2-4263-b2f9-d4954f8ad2e3/r/01a2c324-9879-7000-8000-034faa334746?poll=true). These are workspace links and may require project access. The trace wrapper deliberately raises an error for the full slot so the failed attempt is visible.

## Code map

| Location | Responsibility |
|---|---|
| [server.mjs](server.mjs) · [routes](src/routes/http.mjs) · [controller](src/controllers/dispatch.mjs) | Startup, request serialization, static assets, validation and API operations |
| [Agent graph](src/agents/graph.mjs) · [dispatch](src/services/dispatch.mjs) | Conditional routing, structured extraction, uncertainty checks and timing |
| [Services](src/services/) · [database](src/database/) | Retrieval, voice, follow-up, scheduling, persistence and locking |
| [Dashboard](public/index.html) · [JavaScript](public/js/) · [CSS](public/css/) | Simulator, calendar, handoffs, notifications and reports |
| [Scripts](scripts/) · [tests](tests/) | Reproducible examples, traces and verification |

