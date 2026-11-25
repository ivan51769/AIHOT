-- Ported from AIHOT 0193_job_runs_running: the few running jobs are found without scanning history.
CREATE INDEX CONCURRENTLY IF NOT EXISTS job_runs_running_idx ON job_runs (id) WHERE status = 'running';
