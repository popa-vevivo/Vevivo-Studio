CREATE TABLE daily_page_views (
  day TEXT PRIMARY KEY,
  views INTEGER NOT NULL DEFAULT 0 CHECK(views >= 0)
);
