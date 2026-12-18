CREATE TABLE telegram_outbox (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('created','message')),
 project_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL DEFAULT 0,
 error_code TEXT NOT NULL DEFAULT '', receipt INTEGER
);
CREATE INDEX telegram_outbox_ready ON telegram_outbox(state,next_attempt,created_at);
ALTER TABLE notification_log ADD COLUMN receipt INTEGER;
