CREATE TABLE IF NOT EXISTS entity_auctionplayersnapshot (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_date TEXT NOT NULL, updated_date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS entity_auctionpursetransaction (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_date TEXT NOT NULL, updated_date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS entity_auctionresult (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_date TEXT NOT NULL, updated_date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS entity_auctionsetting (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_date TEXT NOT NULL, updated_date TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS entity_auctionplayersnapshot_created_idx ON entity_auctionplayersnapshot(created_date);
CREATE INDEX IF NOT EXISTS entity_auctionpursetransaction_created_idx ON entity_auctionpursetransaction(created_date);
CREATE INDEX IF NOT EXISTS entity_auctionresult_created_idx ON entity_auctionresult(created_date);
CREATE INDEX IF NOT EXISTS entity_auctionsetting_created_idx ON entity_auctionsetting(created_date);
