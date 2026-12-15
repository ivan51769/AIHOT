CREATE INDEX CONCURRENTLY IF NOT EXISTS voc_daily_metrics_date_brand_idx ON voc_daily_metrics (metric_date DESC, brand, channel_category);
