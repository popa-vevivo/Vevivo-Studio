CREATE TABLE studio_reviews (request_id TEXT PRIMARY KEY REFERENCES requests(id),rating INTEGER NOT NULL,body TEXT NOT NULL,approved INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
