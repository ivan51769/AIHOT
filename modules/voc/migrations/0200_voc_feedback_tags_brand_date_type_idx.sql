CREATE INDEX CONCURRENTLY IF NOT EXISTS voc_feedback_tags_brand_date_type_idx ON voc_feedback_tags (brand, published_date DESC, tag_type, issue_key);
