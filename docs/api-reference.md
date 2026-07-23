# Orbit Management API Reference

Base URL: your deployment root. Every `/api/*` route requires a bearer key:

```
Authorization: Bearer <api-key>
```

Keys are either **bootstrap admin keys** (`ORBIT_API_KEYS` env) or managed keys
minted via `POST /api/keys` with a role — `admin` (everything), `editor`
(read/write, optionally scoped to specific bots), `viewer` (read-only). A
missing/unknown key → `401 {"error":"unauthorized"}`; a key without permission
→ `403 {"error":"forbidden"}`. Validation failures → `400` with an `error`
message; missing resources → `404`.

A test (`tests/unit/docs/docs.test.ts`) asserts every registered route appears
in this file — keep it in sync (R-51).

## Identity and keys

- `GET /api/me` — the caller's principal: `{ "role": "editor", "bot_ids": ["…"] | null }`.
- `POST /api/keys` — admin only. Body `{ "key": "<min 16 chars>", "role": "admin"|"editor"|"viewer", "bot_ids": ["<bot-id>"] | null }`. Stores only a SHA-256 hash. → `201 { "id": "…" }`.

## Bots

- `POST /api/bots` — create. Body `{ "name": string, "type": "flow"|"webhook", "config"?: object }` → `201` bot.
- `GET /api/bots` — list (filtered to the caller's bot scope).
- `GET /api/bots/:id` — one bot. `config` is the **draft**; live behavior comes from the published version.
- `PATCH /api/bots/:id` — update `name`, `type`, and/or `config` (the draft).
- `DELETE /api/bots/:id` — delete (cascades bindings/versions) → `204`.

Bot shape: `{ id, name, type, config, published_version, created_at, updated_at }`.
Flow bots keep their flow definition at `config.flow`; webhook bots keep
`config.webhook = { url, secret, timeout_ms?, fallback_text? }`.

## Versioning

- `POST /api/bots/:id/publish` — validate the draft (flow definitions run the full validator; invalid drafts → `400` with the specific error and nothing changes), snapshot it as the next version, and make it live → `{ "version": n, "created_at": … }`.
- `POST /api/bots/:id/rollback` — body `{ "version"?: n }` (default: previous) → `{ "version": n }`.
- `GET /api/bots/:id/versions` — `[{ "version": n, "created_at": … }]`.

## Channel bindings

- `PUT /api/bots/:id/channels/:channel` — bind/replace credentials for `telegram|whatsapp|slack|web`. Body `{ "credentials": { "<name>": "<value>", … } }`. Credentials are AES-256-GCM encrypted at rest and **always returned masked** (`"****last4"`).
- `GET /api/bots/:id/channels` — list bindings (masked).
- `DELETE /api/bots/:id/channels/:channel` — unbind → `204`.

## Analytics

- `GET /api/analytics/:botId/summary` — `{ total, inbound, outbound, by_channel: { <channel>: { inbound, outbound } } }`.
- `GET /api/analytics/:botId/dropoff` — `[{ node, count }]`: conversations whose latest flow event is a node entry (never reached an end).
- `GET /api/analytics/:botId/unmatched` — `[{ channel, sender_id, node, input, timestamp }]`.

## Sandbox

- `POST /api/sandbox/:botId/messages` — body `{ "sender": string, "text"?: string, "button_id"?: string }` (one of `text`/`button_id` required). Runs the real router with no channel; returns the outbound `{ type, payload, render_hints }`, or `202` when the message was consumed (duplicate or human-controlled conversation).

## Handoff inbox

- `GET /api/handoffs` — open handoffs.
- `GET /api/handoffs/:id` — handoff + `transcript` (messages captured while under human control).
- `POST /api/handoffs/:id/reply` — body `{ "text": string }`; delivers to the user through the original channel.
- `POST /api/handoffs/:id/return` — close the handoff and return control to the bot → `204`.

## Operations

- `GET /api/metrics` — counter snapshot: `{ received, processed, deduped, rate_limited, intercepted, failed, dead_lettered }`.
