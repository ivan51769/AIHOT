-- Ported from AIHOT 0192_fetch_runs_running: the few running fetches are found without scanning history.
CREATE INDEX CONCURRENTLY IF NOT EXISTS fetch_runs_running_idx ON fetch_runs (id) WHERE status = 'running';
