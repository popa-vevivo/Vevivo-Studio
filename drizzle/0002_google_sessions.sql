CREATE TABLE IF NOT EXISTS google_sessions (
  session_hash TEXT PRIMARY KEY,
  nonce_hash TEXT NOT NULL UNIQUE,
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);
