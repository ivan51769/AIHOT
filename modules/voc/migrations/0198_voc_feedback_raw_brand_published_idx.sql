CREATE INDEX CONCURRENTLY IF NOT EXISTS voc_feedback_raw_brand_published_idx ON voc_feedback_raw (brand, published_at DESC);
