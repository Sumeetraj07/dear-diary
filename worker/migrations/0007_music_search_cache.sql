-- Cache YouTube music search results in D1 to save daily YouTube Data API v3 quota.

CREATE TABLE IF NOT EXISTS music_search_cache (
  cache_key TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  results_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_music_search_cache_expires ON music_search_cache(expires_at);
