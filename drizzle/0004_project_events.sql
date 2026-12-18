CREATE TABLE project_events (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id),
  kind TEXT NOT NULL CHECK(kind IN ('created','status','message')),
  actor_role TEXT NOT NULL CHECK(actor_role IN ('client','admin')),
  body TEXT NOT NULL DEFAULT '',
  status TEXT,
  progress INTEGER,
  created_at TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0 CHECK(seen IN (0,1))
);
