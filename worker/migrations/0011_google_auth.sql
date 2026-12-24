-- Link Google Sign-In identities to Dear Diary profiles.

ALTER TABLE profiles ADD COLUMN google_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_google_sub
  ON profiles (google_sub) WHERE google_sub IS NOT NULL;
