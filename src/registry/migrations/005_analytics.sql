CREATE TABLE unmatched_inputs (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  bot_id    TEXT NOT NULL,
  channel   TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  node      TEXT NOT NULL,
  input     TEXT NOT NULL,
  timestamp TEXT NOT NULL
);
CREATE INDEX idx_unmatched_bot ON unmatched_inputs (bot_id);

CREATE TABLE flow_events (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  bot_id    TEXT NOT NULL,
  channel   TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  node      TEXT NOT NULL,
  event     TEXT NOT NULL CHECK (event IN ('enter', 'end')),
  timestamp TEXT NOT NULL
);
CREATE INDEX idx_flow_events_bot ON flow_events (bot_id, channel, sender_id);
