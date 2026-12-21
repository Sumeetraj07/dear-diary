-- Optional Instagram/Spotify-style song attachment on Opinions and Weekly Thoughts.

ALTER TABLE opinions ADD COLUMN song_title TEXT;
ALTER TABLE opinions ADD COLUMN song_artist TEXT;
ALTER TABLE opinions ADD COLUMN song_cover_url TEXT;
ALTER TABLE opinions ADD COLUMN song_preview_url TEXT;
ALTER TABLE opinions ADD COLUMN song_link_url TEXT;

ALTER TABLE weekly_thoughts ADD COLUMN song_title TEXT;
ALTER TABLE weekly_thoughts ADD COLUMN song_artist TEXT;
ALTER TABLE weekly_thoughts ADD COLUMN song_cover_url TEXT;
ALTER TABLE weekly_thoughts ADD COLUMN song_preview_url TEXT;
ALTER TABLE weekly_thoughts ADD COLUMN song_link_url TEXT;
