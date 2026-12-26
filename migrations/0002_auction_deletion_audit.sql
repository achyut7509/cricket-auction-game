CREATE TABLE IF NOT EXISTS entity_auctiondeletionaudit (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  created_date TEXT NOT NULL,
  updated_date TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS entity_auctiondeletionaudit_created_idx
  ON entity_auctiondeletionaudit(created_date);
