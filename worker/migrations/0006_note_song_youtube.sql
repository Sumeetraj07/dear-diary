-- Add optional YouTube video ID for full-song Instagram-style 15s/30s clip selection.

ALTER TABLE opinions ADD COLUMN song_youtube_id TEXT;
ALTER TABLE weekly_thoughts ADD COLUMN song_youtube_id TEXT;
