# Orbit — Operations & Deployment Guide

## Running

```bash
npm install
npm run web:build                     # compiles the dashboard to web/dist
ORBIT_API_KEYS=<key1,key2> ORBIT_CREDENTIAL_SECRET=<secret> npm run dev
```

The server refuses to start without keys and a credential secret (fail closed).
A test (`tests/unit/docs/guides.test.ts`) asserts this section matches what
`src/main.ts` actually reads.

## Environment variables

| Variable | Required | Meaning |
|----------|----------|---------|
| `ORBIT_API_KEYS` | yes | Comma-separated bootstrap **admin** keys for the management API. Mint scoped keys via `POST /api/keys` instead of adding more here. |
| `ORBIT_CREDENTIAL_SECRET` | yes | Passphrase for AES-256-GCM encryption of channel credentials at rest. Rotating it invalidates stored bindings — re-bind after rotation. |
| `ORBIT_DB_PATH` | no (default `orbit.db`) | SQLite database file. |
| `PORT` | no (default `3000`) | HTTP port; the server binds `127.0.0.1` — put a TLS proxy in front. |

The Telegram smoke runner (`npm run smoke:telegram`) additionally reads
`TELEGRAM_BOT_TOKEN` and `TELEGRAM_SMOKE_MODE` (set to `flow` for the demo
flow instead of echo), from env or a local `.env`.

## Secrets

All secrets come from env or your secret store — never code, flow definitions,
or fixtures (CLAUDE.md §6). API keys are stored as SHA-256 hashes; channel
credentials are AES-256-GCM encrypted and only ever returned masked.

## Datastore

SQLite in WAL mode; migrations in `src/registry/migrations/` apply
automatically and idempotently at startup. Back up by copying the `.db` file
plus its `-wal`/`-shm` sidecars while the process is stopped, or use
`sqlite3 orbit.db ".backup orbit-backup.db"` live.

## Rate limits, retries, dead letters

Inbound traffic is token-bucket limited per bot and per (bot, channel); an
over-limit message is rejected explicitly and counted (`rate_limited`), never
dropped silently. Outbound sends retry with exponential backoff and land in the
`dead_letters` table after exhaustion — monitor it; rows there are messages
your users never received.

## Observability

- **Logs**: structured JSON (pino), one line per event, correlated by
  `trace_id` across a message's full round trip.
- **Metrics**: `GET /api/metrics` — `received`, `processed`, `deduped`,
  `rate_limited`, `intercepted`, `failed`, `dead_lettered`. The invariant to
  alert on: `received == processed + deduped + rate_limited + failed`.
- Session expiry is observable via the store's `onExpire` hook; sweep with
  `sweepExpired()` from a periodic job if you need eager cleanup.
