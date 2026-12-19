-- Dear Diary — Cloudflare D1 (SQLite) Relational Schema
-- Apply locally:  npx wrangler d1 migrations apply dear-diary-db --local
-- Apply remote:   npx wrangler d1 migrations apply dear-diary-db --remote

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  email TEXT UNIQUE,
  avatar_path TEXT,
  bio TEXT NOT NULL DEFAULT '',
  friends_only_sharing INTEGER NOT NULL DEFAULT 0 CHECK (friends_only_sharing IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower ON profiles (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_lower ON profiles (lower(email));

CREATE TABLE IF NOT EXISTS local_credentials (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reset_tokens_profile ON password_reset_tokens (profile_id);

CREATE TABLE IF NOT EXISTS friend_requests (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  receiver_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at TEXT NOT NULL,
  responded_at TEXT,
  CHECK (sender_id <> receiver_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_friend_requests_pending_pair
  ON friend_requests (sender_id, receiver_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_friend_requests_receiver_status ON friend_requests (receiver_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_requests_sender_status ON friend_requests (sender_id, status);

CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  CHECK (user_id <> friend_id),
  UNIQUE (user_id, friend_id)
);
CREATE INDEX IF NOT EXISTS idx_friendships_user_id ON friendships (user_id);

CREATE TABLE IF NOT EXISTS opinions (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  note_color TEXT NOT NULL DEFAULT '#B8FFF7',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared', 'public')),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_opinions_author_created ON opinions (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_opinions_status_published ON opinions (status, published_at DESC);

CREATE TABLE IF NOT EXISTS weekly_thoughts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  note_color TEXT NOT NULL DEFAULT '#C4FFF9',
  week_label TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared', 'public')),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_weekly_thoughts_author_created ON weekly_thoughts (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_weekly_thoughts_status_published ON weekly_thoughts (status, published_at DESC);

CREATE TABLE IF NOT EXISTS content_reactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('opinion', 'weekly_thought')),
  content_id TEXT NOT NULL,
  reaction TEXT NOT NULL CHECK (reaction IN ('resonate', 'insightful', 'heart')),
  created_at TEXT NOT NULL,
  UNIQUE (user_id, content_type, content_id, reaction)
);
CREATE INDEX IF NOT EXISTS idx_reactions_target ON content_reactions (content_type, content_id);

CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  cover_image TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared', 'public')),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stories_author_updated ON stories (author_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_public ON stories (status, visibility, published_at DESC);

CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  chapter_order INTEGER NOT NULL DEFAULT 0 CHECK (chapter_order >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chapters_story_order ON chapters (story_id, chapter_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS memory_pages (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  memory_date TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  paper_color TEXT NOT NULL DEFAULT '#3FA2FF',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared', 'public')),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pages_author_updated ON memory_pages (author_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_pages_public ON memory_pages (status, visibility, published_at DESC);

CREATE TABLE IF NOT EXISTS page_images (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES memory_pages(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0),
  caption TEXT NOT NULL DEFAULT '',
  image_order INTEGER NOT NULL DEFAULT 0 CHECK (image_order >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_page_images_page_order ON page_images (page_id, image_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS content_shares (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('story', 'page', 'opinion', 'weekly_thought')),
  content_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  CHECK (owner_id <> recipient_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_content_shares_active_unique
  ON content_shares (content_type, content_id, recipient_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shares_recipient_active ON content_shares (recipient_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_shares_owner_content ON content_shares (owner_id, content_type, content_id);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  sender_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  notification_type TEXT NOT NULL CHECK (
    notification_type IN (
      'friend_request', 'friend_accepted', 'story_shared', 'page_shared',
      'opinion_shared', 'weekly_thought_shared', 'invite_accepted'
    )
  ),
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  related_content_type TEXT,
  related_content_id TEXT,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created ON notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread ON notifications (recipient_id, is_read);

CREATE TABLE IF NOT EXISTS invite_links (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  inviter_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  used_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invite_links_token ON invite_links (token);
