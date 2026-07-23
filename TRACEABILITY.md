# TRACEABILITY.md

The mechanical guarantee that no requirement is forgotten.

**Every row must reach `PASSING` before the project is complete.** A row with no
test file is an unproven requirement, regardless of what any agent reports.

Status values: `TODO` · `IN PROGRESS` · `PASSING` · `WITHDRAWN`

**Update rule:** the agent that implements a module fills in the Module and Test
File columns and sets Status in the *same commit* as the code. Never batch this
up later.

---

## Core messaging contract

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-01 | Normalized inbound schema | M-0.1 | tests/unit/contracts/messages.test.ts | PASSING |
| R-02 | Normalized outbound schema | M-0.1 | tests/unit/contracts/messages.test.ts | PASSING |
| R-03 | Schema round-trip, lossless | M-0.1 | tests/unit/contracts/messages.test.ts | PASSING |
| R-04 | Router dispatch | M-0.4 | tests/unit/router/router.test.ts | PASSING |
| R-05 | Echo reference handler | M-0.2 | tests/unit/handlers/echo.test.ts | PASSING |
| R-06 | Idempotent on `message_id` | M-0.4 | tests/unit/router/router.test.ts | PASSING |

## Channel adapters

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-07 | Formal adapter interface | M-3.1 | tests/unit/adapters/interface.test.ts | PASSING |
| R-08 | Telegram adapter | M-0.3 | tests/unit/adapters/telegram.test.ts | PASSING |
| R-09 | Second adapter, no logic change | M-3.3 | tests/conformance/slack.conformance.test.ts, tests/integration/flow-multichannel.test.ts | PASSING |
| R-10 | Adapter conformance suite | M-3.2 | tests/conformance/telegram.conformance.test.ts | PASSING |
| R-11 | Adapters depend on contract only | M-3.1 | tests/unit/adapters/dependencies.test.ts | PASSING |
| R-12 | Graceful capability degradation | M-3.2 | tests/conformance/degradation.conformance.test.ts | PASSING |

## Bot registry and management

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-13 | Bot CRUD | M-1.2 | tests/unit/registry/api.test.ts | PASSING |
| R-14 | Unique stable bot ID | M-1.2 | tests/unit/registry/api.test.ts | PASSING |
| R-15 | Management API auth | M-1.3 | tests/unit/registry/auth.test.ts | PASSING |
| R-16 | Persistence across restart | M-1.1 | tests/unit/registry/db.test.ts | PASSING |
| R-17 | Bot type: flow \| webhook | M-1.2 | tests/unit/registry/api.test.ts | PASSING |
| R-18 | Channel bindings + credentials | M-3.4 | tests/integration/channel-bindings.test.ts | PASSING |
| R-19 | One bot, multiple channels | M-3.4 | tests/integration/channel-bindings.test.ts, tests/integration/flow-multichannel.test.ts | PASSING |
| R-20 | Credentials encrypted, never returned | M-3.4 | tests/integration/channel-bindings.test.ts | PASSING |

## Conversation state and flow engine

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-21 | Session state per bot/channel/sender | M-2.1 | tests/unit/sessions/store.test.ts | PASSING |
| R-22 | Session expiry, observable | M-2.1 | tests/unit/sessions/store.test.ts | PASSING |
| R-23 | Flow engine, multi-turn graph | M-2.3 | tests/unit/engine/engine.test.ts | PASSING |
| R-24 | Declarative flow definitions | M-2.2 | tests/unit/engine/definition.test.ts | PASSING |
| R-25 | Flow validation on load | M-2.2 | tests/unit/engine/definition.test.ts | PASSING |

## Extensibility

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-26 | Webhook bot type | M-4.1 | tests/unit/handlers/webhook.test.ts | PASSING |
| R-27 | Signed webhook requests | M-4.1 | tests/unit/handlers/webhook.test.ts | PASSING |
| R-28 | Flow step calls external API | M-4.2 | tests/unit/engine/integration.test.ts | PASSING |
| R-29 | Integration failure fallback | M-4.2 | tests/unit/engine/integration.test.ts | PASSING |

## Operations

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-30 | Escalate to human agent | M-5.1 | tests/integration/handoff.test.ts | PASSING |
| R-31 | Agent reply via original channel | M-5.1 | tests/integration/handoff.test.ts | PASSING |
| R-32 | Return control to bot | M-5.1 | tests/integration/handoff.test.ts | PASSING |
| R-33 | Volume, per-channel, drop-off | M-5.2 | tests/integration/analytics.test.ts | PASSING |
| R-34 | Unmatched inputs logged | M-5.2 | tests/integration/analytics.test.ts | PASSING |
| R-35 | In-app conversation sandbox | M-5.3 | tests/integration/sandbox.test.ts | PASSING |

## Safety and scale

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-36 | Bot config versioning | M-6.1 | tests/integration/versioning.test.ts | PASSING |
| R-37 | Draft vs published isolation | M-6.1 | tests/integration/versioning.test.ts | PASSING |
| R-38 | Rollback to previous version | M-6.1 | tests/integration/versioning.test.ts | PASSING |
| R-39 | Roles and per-bot permissions | M-6.2 | tests/unit/registry/permissions.test.ts | PASSING |
| R-40 | Rate limiting per bot/channel | M-6.3 | tests/unit/ops/ratelimit-retry.test.ts | PASSING |
| R-41 | Retry with backoff, dead-letter | M-6.3 | tests/unit/ops/ratelimit-retry.test.ts | PASSING |
| R-42 | Structured logs, metrics, tracing | M-6.4 | tests/integration/load.test.ts | PASSING |
| R-43 | Graceful degradation under load | M-6.4 | tests/integration/load.test.ts | PASSING |

## User interface (dashboard)

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-44 | Dashboard bot CRUD (UI5) | M-7.1 | tests/ui/dashboard.test.ts | PASSING |
| R-45 | Dashboard channel bindings, masked | M-7.1 | tests/ui/dashboard.test.ts | PASSING |
| R-46 | Flow editor with validation + versions | M-7.2 | tests/ui/flow-editor.test.ts | PASSING |
| R-47 | Sandbox usable from dashboard | M-7.3 | tests/ui/ops.test.ts | PASSING |
| R-48 | Analytics dashboards | M-7.3 | tests/ui/ops.test.ts | PASSING |
| R-49 | Handoff inbox in dashboard | M-7.3 | tests/ui/ops.test.ts | PASSING |
| R-50 | Dashboard auth + permissions | M-7.1 | tests/ui/dashboard.test.ts | PASSING |

## Documentation

| ID | Requirement (short) | Module | Test file | Status |
|------|---------------------|--------|-----------|--------|
| R-51 | API reference | M-7.4 | tests/unit/docs/docs.test.ts | PASSING |
| R-52 | Adapter developer guide | M-7.4 | tests/conformance/whatsapp-example.conformance.test.ts | PASSING |
| R-53 | Flow authoring guide | M-7.4 | tests/unit/docs/docs.test.ts | PASSING |
| R-54 | End-user dashboard guide | M-7.5 | tests/unit/docs/guides.test.ts | PASSING |
| R-55 | Ops/deployment guide | M-7.5 | tests/unit/docs/guides.test.ts | PASSING |

---

## Coverage summary

Update on each commit. This is your at-a-glance progress metric.

| | Count |
|---|---|
| Total requirements | 55 |
| PASSING | 55 |
| IN PROGRESS | 0 |
| TODO | 0 |
| WITHDRAWN | 0 |

**MVP boundary (end of Phase 3):** R-01 through R-25 — 25 requirements.
