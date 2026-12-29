# Relay architecture

[README](../README.md) · [HTTP contract](API.md) · [Open diagram](architecture.svg) · [External integration proposal](integration.pdf)

![Relay architecture showing voice input, graph execution, scheduling, review and storage](architecture.svg)

The browser gathers a reply. The graph proposes an action. The dispatch service checks whether the reply is reliable enough to change the visit. PostgreSQL commits the scheduling decision and queues a document for MongoDB. The dashboard reads both stores to display the result.

## 1. Input and session state

[server.mjs](../server.mjs) locks the data directory and serializes requests and scheduled follow-ups. The [router](../src/routes/http.mjs) checks the host, origin, JSON content type and request size, and serves an explicit list of public assets. The [controller](../src/controllers/dispatch.mjs) validates inputs and rejects blocked customers, stale run identifiers and conflicting open reviews.

| Route | Purpose | Booking effect |
|---|---|---|
| `POST /speech` | Gemini text-to-speech or transcription of a short WAV clip | None |
| `POST /understand` | Merge the latest answer with known details and identify missing fields | None |
| `POST /scenario` | Invoke the graph with a fixture and compare its output with the expected action and reason | None |
| `POST /call` | Process an eligible visit with the current schedule and persist the result | Can change a visit |
| `POST /batch` | Process ten saved fixtures on a fresh run | Writes calls and schedule changes |
| `POST /assign` and `POST /resolve` | Assign a reviewer or record the operator's decision | Resolution can hold, book or cancel |

The [voice loop](../public/js/voice.js) collects the intent, problem, landmark and time. The [speech adapter](../public/js/speech.js) handles playback, recognition, microphone levels and adaptive silence detection. Browser recognition can stream partial text. The Gemini path records one utterance at a time. On eligible browser errors, the adapter starts a fresh capture and asks the user to repeat the reply. It can also use Gemini first. Optional interruption stops prompt playback when incoming speech is detected.

## 2. LangGraph routing

The diagram uses the node names in [graph.mjs](../src/agents/graph.mjs). The FAQ lookup is a service invoked from the decision node. The handoff node adds the explanation to the transcript. The operator acts later through the dashboard.

```mermaid
flowchart TD
    Start([Start]) --> C["calling • record keypad response"]
    C -->|"1 confirm or 3 reschedule"| E["detailsAgent • extract intent and visit fields"]
    C -->|"2 cancel, invalid key or no answer"| D["decision • evaluate rules and availability"]
    E --> D
    D -. "FAQ question" .-> F["Retrieve answer or abstain"]
    F -. "answer and retrieval evidence" .-> D
    D -->|"human or suppress"| H["handoff • append explanation"]
    D -->|"book or cancel"| End([Return graph state])
    H --> End
```

**Example.** A customer chooses **3** and replies `AC leaking | Park | 09:00`. The dispatcher supplies the slots already full for the requested date. The details agent extracts the following fields.

```json
{
  "problem": "AC leaking",
  "landmark": "Park",
  "slot": "09:00",
  "intent": "visit"
}
```

If 09:00 is full, the graph returns `human`. For a saved call, the dispatcher orders available alternatives by distance from 09:00. A reviewer can choose a valid alternative and add a note. The controller checks availability again when the reviewer saves.

### Extraction and retrieval

- Explicit hazards and opt-outs take the rules path before model extraction. LangChain prompts and a Zod-backed parser handle structured model replies. With no configured provider, deterministic parsing supports the local demo.
- [Retrieval](../src/services/retrieval.mjs) compares a question to the FAQ using cosine similarity. The best score must reach 0.48 for provider embeddings or 0.90 for the local concept vectors, and exceed the runner-up by more than 0.08.
- [Grounded answering](../src/services/answer.mjs) restricts the answer to the retrieved statement or an abstention. A known FAQ answer still leaves visit details for review. An unknown repair price goes to a human for an estimate.

## 3. From proposal to saved decision

```mermaid
flowchart TD
    G["Graph result"] --> A{"Proposed action"}
    A -->|"book or cancel"| Q{"Uncertain reply?"}
    Q -->|"yes"| V["Request verification and preserve the existing visit"]
    Q -->|"no"| B["Confirm, move or cancel"]
    A -->|"human"| H["Hold visit for review"]
    A -->|"suppress"| S["Block further calls and hold visit"]
    B --> T["SQL transaction including response and outbox"]
    V --> T
    H --> T
    S --> T
    T -->|"commit"| F["Flush pending documents"]
    T -->|"conflict"| X["Roll back changes"]
    F --> M[("MongoDB calls")]
    M --> U["Dashboard history and open reviews"]
    U -->|"operator resolution"| R["Recheck ticket and slot"]
    R -->|"valid"| W["Apply resolution and update outbox in SQL"]
    W --> F
```

[Dispatch](../src/services/dispatch.mjs) times the graph invocation. The displayed decision time excludes microphone capture, speech playback and database writes. A minimum reported speech confidence below **0.65** or an explicit uncertainty phrase can redirect a proposed booking or cancellation to verification. That path preserves the original schedule status. A missing score stays unknown. FAQ similarity and speech confidence measure different things.

[Scheduling](../src/services/schedule.mjs) preserves the technician if the time and date stay the same. For a move, available technicians are ranked by workload on the target day. Holds count once and dispatchable visits count twice. The SQL constraint `UNIQUE (tech, day, slot)` prevents double-booking. A move or cancellation releases the original slot to the first ready standby customer, if any. Standby selection and the new assignment occur in the same transaction.

## 4. Persistence and recovery

| Situation | Behavior |
|---|---|
| SQL constraint failure | Roll back the transaction, including schedule changes and the queued document. |
| MongoDB delivery failure after SQL commit | The pending outbox entry survives. On startup or a state read, the store retries delivery using the run and ticket. Refresh before repeating a mutation. |
| No answer | An initial missed call becomes eligible after 15 minutes. The worker checks every 10 seconds and records one simulated follow-up if the visit is still eligible. It does not infer a customer reply. |
| Customer opts out | Flag the customer as blocked. The operator can review the visit offline. Closing a ticket does not grant new consent. |
| Provider unavailable | Retry eligible transient errors. Use local extraction or FAQ fallback where supported. Incomplete or unsafe cases go to review. |
| Reset | Archive the SQL snapshot and start a new run. Existing MongoDB documents keep their previous run ID. |

See the [SQL schema](../sql/schema.sql), [store](../src/database/store.mjs), [follow-up worker](../src/services/followup.mjs) and [restart tests](../tests/restart.mjs) for implementation details. This is a single-process simulator. Live telephony, authenticated operator access and production webhooks belong to the separate [integration proposal](integration.pdf).

