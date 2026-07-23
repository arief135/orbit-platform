CREATE TABLE channel_bindings (
  bot_id      TEXT NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
  channel     TEXT NOT NULL CHECK (channel IN ('telegram', 'whatsapp', 'slack', 'web')),
  credentials TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (bot_id, channel)
);
