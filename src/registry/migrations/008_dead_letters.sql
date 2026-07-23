CREATE TABLE dead_letters (
  id         TEXT PRIMARY KEY,
  bot_id     TEXT NOT NULL,
  channel    TEXT NOT NULL,
  sender_id  TEXT NOT NULL,
  message_id TEXT NOT NULL,
  outbound   TEXT NOT NULL,
  attempts   INTEGER NOT NULL,
  last_error TEXT NOT NULL,
  created_at TEXT NOT NULL
);
