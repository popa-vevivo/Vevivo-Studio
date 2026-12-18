CREATE TABLE studio_project_notes (
 request_id TEXT PRIMARY KEY REFERENCES requests(id) ON DELETE CASCADE,
 body TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL
);
CREATE TABLE studio_design_versions (
 id TEXT PRIMARY KEY,
 request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
 file_id TEXT NOT NULL REFERENCES studio_files(id) ON DELETE CASCADE,
 version INTEGER NOT NULL,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','revision')),
 feedback TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 decided_at TEXT,
 UNIQUE(request_id,version)
);
CREATE UNIQUE INDEX studio_design_one_pending ON studio_design_versions(request_id) WHERE state='pending';
