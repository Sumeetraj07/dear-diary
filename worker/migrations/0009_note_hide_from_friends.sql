-- Allow users to post Opinions / Weekly Thoughts completely anonymously (hidden from accepted friends too).

ALTER TABLE opinions ADD COLUMN hide_from_friends INTEGER NOT NULL DEFAULT 0 CHECK (hide_from_friends IN (0, 1));
ALTER TABLE weekly_thoughts ADD COLUMN hide_from_friends INTEGER NOT NULL DEFAULT 0 CHECK (hide_from_friends IN (0, 1));
