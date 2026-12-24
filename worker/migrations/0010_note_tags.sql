-- Friend tagging (@mentions) on Opinions and Weekly Thoughts + tag notifications.

CREATE TABLE IF NOT EXISTS note_tags (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL CHECK (content_type IN ('opinion', 'weekly_thought')),
  content_id TEXT NOT NULL,
  tagged_user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  notified_at TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_note_tags_unique
  ON note_tags (content_type, content_id, tagged_user_id);
CREATE INDEX IF NOT EXISTS idx_note_tags_note
  ON note_tags (content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_note_tags_user
  ON note_tags (tagged_user_id);

-- Extend notifications.notification_type CHECK constraint to allow opinion_tagged and weekly_thought_tagged.
PRAGMA foreign_keys = OFF;

CREATE TABLE notifications_new (
  id TEXT PRIMARY KEY,
  recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  sender_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  notification_type TEXT NOT NULL CHECK (
    notification_type IN (
      'friend_request', 'friend_accepted', 'story_shared', 'page_shared',
      'opinion_shared', 'weekly_thought_shared', 'invite_accepted',
      'opinion_tagged', 'weekly_thought_tagged'
    )
  ),
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  related_content_type TEXT,
  related_content_id TEXT,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL
);

INSERT INTO notifications_new
  (id, recipient_id, sender_id, notification_type, title, message, related_content_type, related_content_id, is_read, created_at)
SELECT
  id, recipient_id, sender_id, notification_type, title, message, related_content_type, related_content_id, is_read, created_at
FROM notifications;

DROP TABLE notifications;
ALTER TABLE notifications_new RENAME TO notifications;

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created ON notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread ON notifications (recipient_id, is_read);

PRAGMA foreign_keys = ON;
