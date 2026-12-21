-- Multiple image attachments for Opinions and Weekly Thoughts sticky notes.
-- Binary bytes live in the existing chunked D1 `media_blobs` table (no R2 or payment required).

CREATE TABLE IF NOT EXISTS note_images (
  id TEXT PRIMARY KEY,
  note_type TEXT NOT NULL CHECK (note_type IN ('opinion', 'weekly_thought')),
  note_id TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0),
  image_order INTEGER NOT NULL DEFAULT 0 CHECK (image_order >= 0),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_note_images_lookup
  ON note_images (note_type, note_id, image_order ASC, created_at ASC);
