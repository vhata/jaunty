-- Existing logs are server-readable. Never relabel them as private.
ALTER TABLE account_logs ADD COLUMN mode TEXT NOT NULL DEFAULT 'standard'
  CHECK (mode IN ('standard', 'private'));

-- Prevent an older Worker from saving plaintext over a private log.
ALTER TABLE account_logs ADD COLUMN write_hash TEXT
  CHECK (
    (mode = 'standard' AND write_hash IS NULL) OR
    (mode = 'private' AND write_hash IS NOT NULL AND length(write_hash) = 64
      AND json_type(log, '$.ciphertext') IS 'text'
      AND json_type(log, '$.history') IS NULL AND json_type(log, '$.plans') IS NULL)
  );

-- Owners could publish before their first save. Keep those links revocable.
INSERT INTO account_logs (user_id, revision, log)
SELECT users.id, 1, '{"history":[],"plans":[]}'
FROM users JOIN itineraries ON itineraries.owner = 'account:' || users.id
WHERE NOT EXISTS (SELECT 1 FROM account_logs WHERE user_id = users.id);

-- Even during a rollback, only standard accounts can publish new links.
CREATE TRIGGER require_standard_log BEFORE INSERT ON itineraries
WHEN NEW.owner LIKE 'account:%' AND NOT EXISTS (
  SELECT 1 FROM account_logs WHERE user_id = substr(NEW.owner, 9) AND mode = 'standard'
)
BEGIN
  SELECT RAISE(ABORT, 'Sharing requires a standard log');
END;
