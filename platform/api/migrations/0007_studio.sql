CREATE TABLE studio_projects (
    id text PRIMARY KEY,
    player text NOT NULL REFERENCES profiles ON DELETE CASCADE,
    head bigint NOT NULL CHECK (head > 0),
    deleted boolean NOT NULL DEFAULT false
);
CREATE INDEX ON studio_projects(player) WHERE NOT deleted;

CREATE TABLE studio_versions (
    project text REFERENCES studio_projects ON DELETE CASCADE,
    version bigint CHECK (version > 0),
    saved bigint NOT NULL,
    snapshot jsonb NOT NULL,
    PRIMARY KEY(project, version)
);

-- Receipts point to immutable results so deleting snapshots also removes their contents.
CREATE TABLE studio_requests (
    player text REFERENCES profiles ON DELETE CASCADE,
    request_id text,
    fingerprint bytea NOT NULL,
    project text NOT NULL REFERENCES studio_projects ON DELETE CASCADE,
    version bigint,
    PRIMARY KEY(player, request_id)
);

-- Written by the trusted artifact producer, never by the project JSON endpoint.
CREATE TABLE studio_files (
    id text PRIMARY KEY,
    player text NOT NULL REFERENCES profiles ON DELETE CASCADE,
    content bytea NOT NULL
);
CREATE INDEX ON studio_files(player);

CREATE TABLE credit_reservations (
    job text PRIMARY KEY,
    player text NOT NULL REFERENCES profiles ON DELETE CASCADE,
    amount integer NOT NULL CHECK (amount > 0),
    expires timestamptz NOT NULL,
    state text NOT NULL DEFAULT 'held' CHECK (state IN ('held','released','settled')),
    charged integer CHECK (charged BETWEEN 1 AND amount),
    CHECK ((state='settled') = (charged IS NOT NULL))
);
CREATE INDEX ON credit_reservations(player,expires) WHERE state='held';

CREATE FUNCTION available_credits(owner_id text) RETURNS bigint LANGUAGE sql STABLE AS $$
    SELECT coalesce((SELECT sum(delta) FROM ledger WHERE player=owner_id),0)
         - coalesce((SELECT sum(amount) FROM credit_reservations
                     WHERE player=owner_id AND state='held' AND expires>statement_timestamp()),0)
$$;
