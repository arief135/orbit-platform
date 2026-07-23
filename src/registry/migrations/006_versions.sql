CREATE TABLE bot_versions (
  bot_id     TEXT NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
  version    INTEGER NOT NULL,
  config     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (bot_id, version)
);

ALTER TABLE bots ADD COLUMN published_version INTEGER;
