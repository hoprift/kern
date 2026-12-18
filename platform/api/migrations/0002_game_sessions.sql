CREATE TABLE game_sessions (
    digest bytea PRIMARY KEY,
    sid text NOT NULL REFERENCES "session" ON DELETE CASCADE,
    game text NOT NULL REFERENCES games,
    expires timestamptz NOT NULL
);
CREATE INDEX ON game_sessions(expires);
