CREATE TABLE handoffs (
  id        TEXT PRIMARY KEY,
  bot_id    TEXT NOT NULL,
  channel   TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  status    TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  opened_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX idx_handoffs_key ON handoffs (bot_id, channel, sender_id, status);

CREATE TABLE message_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  bot_id     TEXT NOT NULL,
  channel    TEXT NOT NULL,
  sender_id  TEXT NOT NULL,
  direction  TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  type       TEXT NOT NULL,
  payload    TEXT NOT NULL,
  message_id TEXT NOT NULL,
  timestamp  TEXT NOT NULL
);
CREATE INDEX idx_message_log_key ON message_log (bot_id, channel, sender_id);
