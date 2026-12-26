CREATE TABLE studio_agent_threads (
 id TEXT PRIMARY KEY,
 user_id TEXT UNIQUE,
 telegram_chat TEXT UNIQUE,
 history TEXT NOT NULL DEFAULT '[]',
 draft TEXT,
 updated_at TEXT NOT NULL
);

CREATE TABLE studio_agent_links (
 token TEXT PRIMARY KEY,
 thread_id TEXT NOT NULL REFERENCES studio_agent_threads(id) ON DELETE CASCADE,
 target TEXT NOT NULL CHECK (target IN ('web', 'telegram')),
 expires_at INTEGER NOT NULL,
 UNIQUE (thread_id, target)
);

CREATE TABLE studio_agent_leads (
 id TEXT PRIMARY KEY,
 url TEXT NOT NULL UNIQUE,
 title TEXT NOT NULL,
 summary TEXT NOT NULL,
 published TEXT NOT NULL,
 reply TEXT NOT NULL,
 found_at TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'archived')),
 notified INTEGER NOT NULL DEFAULT 0
);
