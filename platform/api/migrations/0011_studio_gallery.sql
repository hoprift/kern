ALTER TABLE studio_projects ADD COLUMN published_version bigint;
CREATE INDEX studio_published ON studio_projects (id, published_version)
    WHERE published_version IS NOT NULL AND NOT deleted;
