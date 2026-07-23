# SPEC.md

Every requirement, one line each, with a stable ID. **IDs are permanent** —
never renumber. To retire a requirement, mark it `[WITHDRAWN]` and leave the ID.
New requirements append at the end of their section with the next free number.

Referenced by `TASKS.md` (which task delivers it) and `TRACEABILITY.md`
(which test proves it).

---

## Core messaging contract

| ID | Requirement |
|------|-------------|
| R-01 | A normalized inbound message schema exists with: `bot_id`, `channel`, `sender_id`, `type`, `payload`, `timestamp`, `message_id`. |
| R-02 | A normalized outbound message schema exists, mirroring inbound plus `render_hints`. |
| R-03 | Both schemas validate and round-trip through serialization without loss. |
| R-04 | A router dispatches a normalized inbound message to the correct bot handler and returns its outbound message to the originating adapter. |
| R-05 | An echo handler exists as the reference bot implementation, testable with no channel involved. |
| R-06 | Inbound processing is idempotent: a message replayed with the same `message_id` produces no duplicate side effects. |

## Channel adapters

| ID | Requirement |
|------|-------------|
| R-07 | A formal adapter interface defines the contract every channel adapter must satisfy. |
| R-08 | A Telegram adapter converts platform payloads to/from the normalized schema. |
| R-09 | A second adapter (WhatsApp or Slack) exists, written without modifying any bot logic. |
| R-10 | An adapter conformance test suite runs against any adapter and passes for all shipped adapters. |
| R-11 | Adapters depend only on the message contract — no imports from engine, registry, or sessions. |
| R-12 | Unsupported message types degrade gracefully per channel rather than erroring (e.g. buttons render as a numbered list). |

## Bot registry and management

| ID | Requirement |
|------|-------------|
| R-13 | Bots support full CRUD via a management API. |
| R-14 | Each bot receives a unique, stable ID that client applications use to address it. |
| R-15 | The management API is authenticated; unauthorized requests are rejected. |
| R-16 | Bots and their configuration persist across restarts. |
| R-17 | A bot declares its type: `flow` or `webhook`. |
| R-18 | A bot declares channel bindings: which channels it is deployed to, with per-channel credentials. |
| R-19 | One bot can serve multiple channels simultaneously. |
| R-20 | Per-channel credentials are stored encrypted and never returned in plaintext by the API. |

## Conversation state and flow engine

| ID | Requirement |
|------|-------------|
| R-21 | Conversation state is stored per `(bot_id, channel, sender_id)` and persists across messages. |
| R-22 | Sessions expire after a configurable timeout, and expiry is observable. |
| R-23 | A flow engine executes a directed graph of prompts and options across multiple turns. |
| R-24 | Flows are defined declaratively (JSON/YAML) and loaded per bot; changing the definition changes behavior with no code change. |
| R-25 | Flow definitions are validated on load; an invalid flow is rejected with a specific error and never published. |

## Extensibility

| ID | Requirement |
|------|-------------|
| R-26 | A `webhook` bot type forwards the normalized message to a developer-provided URL and relays the reply. |
| R-27 | Webhook requests are signed so the receiver can verify authenticity. |
| R-28 | A flow step can call an external API and branch on the result. |
| R-29 | Integration failures (timeout, error, malformed response) route to a fallback branch and never crash the conversation. |

## Operations

| ID | Requirement |
|------|-------------|
| R-30 | A conversation can be escalated from bot to human agent. |
| R-31 | Human agent replies route back to the user through the original channel. |
| R-32 | A conversation can be returned from human control back to the bot. |
| R-33 | Analytics report message volume, per-channel breakdown, and flow drop-off points. |
| R-34 | Unanswered or unmatched user inputs are logged for review. |
| R-35 | A sandbox simulates a full conversation in-app without touching a real channel. |

## Safety and scale

| ID | Requirement |
|------|-------------|
| R-36 | Bot configurations are versioned. |
| R-37 | Draft and published states are separate; editing a draft does not affect live conversations. |
| R-38 | A published bot can be rolled back to a previous version. |
| R-39 | Access control supports roles and per-bot permissions; restricted users are blocked. |
| R-40 | Inbound and outbound traffic is rate limited per bot and per channel. |
| R-41 | Failed outbound sends retry with backoff and are dead-lettered after exhaustion. |
| R-42 | Structured logs, metrics, and request tracing cover every message round trip. |
| R-43 | The system degrades gracefully under load test rather than dropping messages silently. |

## User interface (dashboard)

| ID | Requirement |
|------|-------------|
| R-44 | A web dashboard (UI5/OpenUI5, TypeScript) lists, creates, edits, and deletes bots via the management API. |
| R-45 | The dashboard manages channel bindings; credentials are entered write-only and always displayed masked (per R-20). |
| R-46 | A flow editor creates and edits flow definitions, surfacing R-25 validation errors inline, with draft/publish/rollback per R-36–R-38. |
| R-47 | The sandbox (R-35) is usable from the dashboard: a full conversation can be walked in-app. |
| R-48 | Analytics dashboards visualize message volume, per-channel breakdown, drop-offs, and unmatched inputs (R-33, R-34). |
| R-49 | The human handoff inbox (R-30–R-32) is operable from the dashboard: view, reply, return-to-bot. |
| R-50 | The dashboard authenticates against the management API and enforces roles/per-bot permissions (R-39) in what it shows and allows. |

## Documentation

| ID | Requirement |
|------|-------------|
| R-51 | An API reference documents every management API endpoint: auth, request/response shapes, error codes. |
| R-52 | A developer guide covers writing a new channel adapter, driven by the conformance suite. |
| R-53 | A developer guide covers authoring flow definitions, including every node type and validation rules. |
| R-54 | An end-user guide walks a non-developer through the dashboard: create a bot, bind a channel, publish a flow, test in sandbox. |
| R-55 | An ops guide covers deployment: env vars, secrets, datastore, rate limits, observability. |
