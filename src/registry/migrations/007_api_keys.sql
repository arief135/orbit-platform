CREATE TABLE api_keys (
  id         TEXT PRIMARY KEY,
  key_hash   TEXT NOT NULL UNIQUE,
  role       TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
  bot_ids    TEXT,
  created_at TEXT NOT NULL
);
