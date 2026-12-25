-- Existing backup owners are 64-character hashes. Account shares use
-- their own namespace and never adopt a browser's access-key links.
CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL
);

CREATE TABLE identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, subject)
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires);

CREATE TABLE login_attempts (
  browser_hash TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  state TEXT NOT NULL,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX login_expiry ON login_attempts(expires);

CREATE TRIGGER remove_account_share AFTER DELETE ON users
BEGIN
  DELETE FROM itineraries WHERE owner = 'account:' || OLD.id;
END;

-- A share request authorized just before deletion cannot recreate a link.
CREATE TRIGGER require_account BEFORE INSERT ON itineraries
WHEN NEW.owner LIKE 'account:%' AND NOT EXISTS (
  SELECT 1 FROM users WHERE id = substr(NEW.owner, 9)
)
BEGIN
  SELECT RAISE(ABORT, 'Missing account');
END;
