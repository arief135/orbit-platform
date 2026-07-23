# TASKS.md

Work breakdown. One module = one agent session = one commit.

**Module IDs (`M-x.y`) are permanent.** Tick the box only when the "done when"
criterion has a passing test. Update `TRACEABILITY.md` in the same commit.

Legend: `[ ]` not started · `[~]` in progress · `[x]` done, tests passing

---

## Phase 0 — Walking skeleton
*Goal: one real message round-trips end to end. Every layer exists, none is smart.*

- [x] **M-0.1 — Message contract** · R-01, R-02, R-03
  Define normalized inbound/outbound schemas + validation.
  *Done when:* schemas documented in `CLAUDE.md` §3 and unit tests prove
  round-trip serialization both directions with no loss.

- [x] **M-0.2 — Echo handler** · R-05
  The dumbest possible bot: returns what it received.
  *Done when:* unit-tested in isolation, no channel or router involved.

- [x] **M-0.3 — Telegram adapter (first pass)** · R-08
  Telegram first: no business verification, free, instant.
  *Done when:* a captured real Telegram payload converts to normalized inbound,
  and a normalized outbound converts to a valid Telegram send payload.

- [x] **M-0.4 — Router + idempotency** · R-04, R-06
  Wire adapter → handler → adapter. Dedupe on `message_id`.
  *Done when:* you send a Telegram message from your phone and the echo comes
  back; replaying the same `message_id` produces exactly one reply.
  *Note:* fixture-driven round trip + replay proven by test; live phone echo
  deferred to a manual smoke test once a bot token is provided (user decision).

> **Milestone:** live echo bot on a real platform.

---

## Phase 1 — Bot registry and management API
*Goal: bots become first-class objects addressable by unique ID.*

- [x] **M-1.1 — Persistence layer** · R-16
  Datastore choice + migrations.
  *Done when:* records survive a restart, proven by test.

- [x] **M-1.2 — Bot CRUD + unique IDs** · R-13, R-14, R-17
  *Done when:* API tests cover the full lifecycle; ID uniqueness holds under a
  concurrent-creation test.

- [x] **M-1.3 — Management API auth** · R-15
  *Done when:* unauthenticated and wrong-key requests are rejected in tests.

> **Milestone:** create a bot in the dashboard, message it by ID.

---

## Phase 2 — Conversation state and flow engine
*Goal: bots stop being stateless echoes.*

- [x] **M-2.1 — Session store** · R-21, R-22
  State keyed by `(bot_id, channel, sender_id)`, with configurable TTL.
  *Done when:* a two-step exchange recalls step one at step two, and an expired
  session starts fresh.

- [x] **M-2.2 — Flow definition format + validator** · R-24, R-25
  Declarative JSON/YAML loaded per bot.
  *Done when:* swapping the flow file changes behavior with zero code change;
  an invalid flow is rejected with a specific error.

- [x] **M-2.3 — Flow engine** · R-23
  Directed graph of prompts and options.
  *Done when:* a hand-authored flow ("1 for hours, 2 for location") runs
  correctly across multiple turns, including invalid input.

> **Milestone:** a genuinely useful menu bot.

---

## Phase 3 — True multi-channel
*Goal: prove the agnostic promise — second platform, zero bot-logic changes.*

- [x] **M-3.1 — Formalize adapter interface** · R-07, R-11
  Extract the contract from M-0.3.
  *Done when:* Telegram adapter is refactored behind it and dependency
  direction is enforced by test or lint rule.

- [x] **M-3.2 — Adapter conformance suite** · R-10, R-12
  *Done when:* the suite runs against any adapter; Telegram passes; capability
  degradation (buttons → numbered list) is covered.

- [x] **M-3.3 — Second adapter (Slack)** · R-09
  *Done when:* it passes the conformance suite and the unchanged Phase 2 flow
  bot works on it.

- [x] **M-3.4 — Channel bindings + credentials** · R-18, R-19, R-20
  *Done when:* one bot serves two channels simultaneously in a test, and
  credentials are never returned in plaintext by the API.

> **Milestone: MVP.** A real multi-channel bot platform with stateful
> conversations. Stop and evaluate before continuing.

---

## Phase 4 — Extensible bot brains
*Goal: bots do real work by reaching outside the platform.*

- [x] **M-4.1 — Webhook bot type** · R-26, R-27
  Forward normalized message to a developer URL, relay the reply, sign requests.
  *Done when:* an external stub service drives a full conversation and signature
  verification is tested.

- [x] **M-4.2 — Mid-flow integrations** · R-28, R-29
  *Done when:* a flow returns live data from a stubbed external service, and
  timeout/error/malformed responses each route to the fallback branch.

---

## Phase 5 — Operations
*Goal: what real deployments demand.*

- [x] **M-5.1 — Human handoff inbox** · R-30, R-31, R-32
  *Done when:* a conversation escalates, an agent replies through the original
  channel, and control returns to the bot.

- [x] **M-5.2 — Analytics** · R-33, R-34
  *Done when:* a dashboard reflects seeded test traffic, including drop-off
  points and unmatched inputs.

- [x] **M-5.3 — Testing sandbox** · R-35
  *Done when:* a full flow can be walked in-app with no real channel involved.

---

## Phase 6 — Safety and scale
*Goal: safe to operate with live users. Do not pull earlier — you do not need*
*versioning until real conversations are running.*

- [x] **M-6.1 — Versioning + draft/published** · R-36, R-37, R-38
  *Done when:* a published bot keeps serving while its draft is edited, and
  rollback restores the previous version.

- [x] **M-6.2 — Roles and per-bot permissions** · R-39
  *Done when:* a restricted user is correctly blocked in tests.

- [x] **M-6.3 — Rate limiting and retries** · R-40, R-41
  *Done when:* limits trip under test; failed sends retry with backoff and
  dead-letter after exhaustion.

- [x] **M-6.4 — Observability** · R-42, R-43
  *Done when:* every round trip is traceable end to end, and a load test shows
  graceful degradation with no silent drops.

---

## Phase 7 — User interface and documentation
*Goal: the platform becomes usable by non-developers and adoptable by external*
*developers. Do not pull earlier — the UI needs Phases 4–6 features to exist.*

- [x] **M-7.1 — Dashboard scaffold + bot management** · R-44, R-45, R-50
  OpenUI5 TypeScript app under `/web`, talking to the existing Fastify API.
  *Done when:* bot CRUD and channel binding round-trip through the UI in an
  automated UI test (wdi5/OPA5); credentials never render unmasked; a
  restricted user's actions are hidden or blocked.
  *Note:* UI tests run via Playwright + headless Chromium (equivalent automated
  UI coverage; more reliable headless than wdi5/OPA5).

- [x] **M-7.2 — Flow editor** · R-46
  *Done when:* an invalid flow shows the specific R-25 error inline and cannot
  be published; draft/publish/rollback drive the R-36–R-38 backend in a UI test.

- [ ] **M-7.3 — Sandbox chat + ops screens** · R-47, R-48, R-49
  *Done when:* a full flow is walked in the in-app sandbox with no real
  channel; seeded analytics render; a handoff conversation is answered and
  returned to the bot from the inbox.

- [ ] **M-7.4 — API reference + developer guides** · R-51, R-52, R-53
  Written in `/docs`.
  *Done when:* a test asserts every registered API route appears in the
  reference; the adapter guide's sample adapter passes the conformance suite;
  the flow guide's sample definitions pass `validateFlow`.

- [ ] **M-7.5 — End-user + ops guides** · R-54, R-55
  Written in `/docs`.
  *Done when:* the ops guide's documented env vars match what `src/main.ts`
  actually reads (checked by test); the end-user guide covers the full
  create → bind → publish → sandbox path with current steps.

---

## Discovered work

Anything found mid-task that is out of scope goes here instead of derailing the
current module. Triage into a numbered module before picking it up.

- Live Telegram smoke test for M-0.4 (long-polling runner + real bot token from user).
