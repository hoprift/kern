-- One immutable export per world revision. Ordinary Studio edits reuse the pin.
CREATE TABLE studio_islands (
    project text NOT NULL REFERENCES studio_projects ON DELETE CASCADE,
    hash text NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    namespace text NOT NULL,
    archive text NOT NULL,
    checksum text NOT NULL,
    files jsonb NOT NULL,
    PRIMARY KEY (project, hash),
    UNIQUE (project, revision)
);
