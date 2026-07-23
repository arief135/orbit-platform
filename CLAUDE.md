# CLAUDE.md

Read this first, every session. It is the stable context for this repo.
Keep it lean — it is loaded into every session, so every line costs tokens.

---

## 1. What we are building

A **platform-agnostic chatbot management platform**. Users create bots in a
dashboard; each bot gets a unique ID. The same bot runs unchanged on WhatsApp,
Telegram, Slack, a web widget, or any future channel.

**The central idea:** bot identity and logic are separated from the channel.
A *channel adapter* layer normalizes every platform's message format into one
internal shape. Adding a new platform = writing one new adapter. No bot logic
changes.

---

## 2. Architecture

```
Platform (Telegram/WhatsApp/...)
        │  platform-native payload
        ▼
   Channel Adapter          ← one per platform, implements AdapterInterface
        │  NormalizedInbound
        ▼
      Router               ← resolves bot_id, loads session, dispatches
        │
        ▼
    Bot Handler            ← flow engine  OR  webhook (BYO-logic)
        │  NormalizedOutbound
        ▼
   Channel Adapter          ← renders back to platform-native
        │
        ▼
     Platform
```

Supporting services: **Bot Registry** (bot CRUD + config), **Session Store**
(conversation state), **Handoff Inbox** (human agents), **Analytics**.

---

## 3. The message contract — MOST IMPORTANT ARTIFACT

Everything depends on this. **Treat any change to it as a breaking change**:
it requires a version bump and updates to every adapter.

### NormalizedInbound

| Field        | Type      | Notes                                              |
|--------------|-----------|----------------------------------------------------|
| `bot_id`     | string    | Which bot this is addressed to                      |
| `channel`    | enum      | `telegram` \| `whatsapp` \| `slack` \| `web`        |
| `sender_id`  | string    | Namespaced per channel: `telegram:12345`            |
| `type`       | enum      | `text` \| `image` \| `button` \| `location` \| `file` |
| `payload`    | object    | Shape depends on `type`                             |
| `timestamp`  | ISO-8601  | UTC                                                 |
| `message_id` | string    | Idempotency key — dedupe redelivered webhooks       |

### NormalizedOutbound

Mirror of the above, plus `render_hints` (object) for channel-specific
capabilities (e.g. quick replies vs. numbered list fallback).

**Rule:** adapters never leak platform-native fields past the adapter boundary.
If the engine needs a platform concept, it gets normalized or it goes in
`render_hints`.

---

## 4. Stack and commands

<!-- FILL IN once chosen, then delete this comment. Agents must not guess. -->

- Language / runtime: TypeScript (strict, ESM) on Node.js ≥ 20
- Framework: Fastify (HTTP), zod (all schema validation)
- Datastore: SQLite via `better-sqlite3` (`:memory:` in tests)
- Test runner: vitest

```bash
# install
npm install

# run all tests   ← the definition of "done"
npm test

# run one test file
npx vitest run tests/unit/contracts/messages.test.ts

# lint + typecheck
npm run lint && npm run typecheck

# run locally
npm run dev
```

---

## 5. Directory layout

```
/src
  /contracts      message schemas + validation   (the contract, §3)
  /adapters       one subdir per channel; all implement AdapterInterface
  /router         dispatch: adapter → handler → adapter
  /registry       bot CRUD, IDs, channel bindings
  /sessions       conversation state + expiry
  /engine         flow engine, flow definition loader
  /handlers       echo, flow, webhook bot types
  /integrations   outbound API calls from flow steps
  /ops            handoff inbox, analytics, sandbox
/tests
  /unit           mirrors /src
  /conformance    adapter conformance suite — every adapter must pass
  /integration    end-to-end round trips
/web              UI5 dashboard (Phase 7)
/docs             API reference, developer guides, end-user + ops guides (Phase 7)
```

---

## 6. Conventions

- Every module is independently testable; no module imports another's internals.
- Adapters depend on `/contracts` only — never on `/engine` or `/registry`.
- `sender_id` is always channel-namespaced. Never assume global uniqueness.
- All inbound handling is idempotent, keyed on `message_id`.
- Secrets (bot tokens, API keys) come from env/secret store — never in code,
  never in flow definitions, never in test fixtures.
- Errors: fail closed. An integration timeout falls back to a flow branch,
  never crashes the conversation.

---

## 7. How agents work in this repo

1. **One module per session.** Work only the task assigned. Do not start the
   next one.
2. **Read only what you need.** The task names the files to touch. Do not
   scan the whole repo for orientation — this file is the orientation.
3. **Tests are the contract.** A task is done when its "done when" criterion
   in `TASKS.md` has a passing test. Your own assessment is not the gate.
4. **Update `TRACEABILITY.md`** in the same commit: fill in module, test file,
   and status for each requirement ID the task covers.
5. **Tick the box in `TASKS.md`** in the same commit.
6. **Commit message format:** `[M-x.y] short description (R-nn, R-nn)`
7. **Do not expand scope.** Found something broken or missing? Add it to
   `TASKS.md` under "Discovered work" and keep going.
8. **Write code, not prose.** No summary essays, no narrating what you are
   about to do. Diff + passing tests is the deliverable.
