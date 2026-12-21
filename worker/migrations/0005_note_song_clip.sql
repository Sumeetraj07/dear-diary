-- Optional clip start/end (seconds within the 30s preview) for attached songs.

ALTER TABLE opinions ADD COLUMN song_start_sec REAL;
ALTER TABLE opinions ADD COLUMN song_end_sec REAL;

ALTER TABLE weekly_thoughts ADD COLUMN song_start_sec REAL;
ALTER TABLE weekly_thoughts ADD COLUMN song_end_sec REAL;
