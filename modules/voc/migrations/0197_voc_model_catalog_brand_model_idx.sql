CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS voc_model_catalog_brand_model_idx ON voc_model_catalog (brand, lower(model_name));
