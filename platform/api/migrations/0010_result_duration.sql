-- Older results and producers have no measured duration.
ALTER TABLE results ADD COLUMN duration_ms bigint CHECK (duration_ms >= 0);
