-- Each traveler has one current log. Key-based backups stay independent.
CREATE TABLE account_logs (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  log TEXT NOT NULL
);
