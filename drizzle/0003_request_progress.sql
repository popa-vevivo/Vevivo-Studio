ALTER TABLE requests ADD COLUMN progress INTEGER CHECK (progress IS NULL OR (progress >= 0 AND progress <= 100));
