-- Free-tier binary image storage inside Cloudflare D1 (no R2 or payment required).
-- Images are stored as chunked raw binary BLOBs (512 KB per chunk) so D1 stays well below row limits.

CREATE TABLE IF NOT EXISTS media_blobs (
  storage_path TEXT NOT NULL,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (storage_path, chunk_index)
);
