CREATE INDEX CONCURRENTLY IF NOT EXISTS voc_feedback_raw_attribution_idx ON voc_feedback_raw (attribution_level, published_at DESC);
