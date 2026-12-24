-- Store compliance: content reports (opinions & weekly thoughts) and user blocking.

CREATE TABLE IF NOT EXISTS content_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('opinion', 'weekly_thought')),
  content_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (
    reason IN ('harassment', 'hate_speech', 'spam', 'explicit', 'self_harm', 'other')
  ),
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique
  ON content_reports (reporter_id, content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_reports_status_created
  ON content_reports (status, created_at DESC);

CREATE TABLE IF NOT EXISTS user_blocks (
  id TEXT PRIMARY KEY,
  blocker_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  is_anonymous_block INTEGER NOT NULL DEFAULT 0 CHECK (is_anonymous_block IN (0, 1)),
  created_at TEXT NOT NULL,
  CHECK (blocker_id <> blocked_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_blocks_unique
  ON user_blocks (blocker_id, blocked_id);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker ON user_blocks (blocker_id);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks (blocked_id);
