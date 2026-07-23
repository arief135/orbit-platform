CREATE TABLE sessions (
  bot_id     TEXT NOT NULL,
  channel    TEXT NOT NULL,
  sender_id  TEXT NOT NULL,
  state      TEXT NOT NULL DEFAULT '{}',
  expires_at INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (bot_id, channel, sender_id)
);
