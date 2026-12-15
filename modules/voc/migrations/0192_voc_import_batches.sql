CREATE TABLE IF NOT EXISTS voc_import_batches (
  id text PRIMARY KEY,
  ingest_mode text NOT NULL CHECK (ingest_mode IN ('api', 'rss', 'firecrawl', 'ecom_export', 'manual_csv')),
  source_id text,
  operator text,
  file_name text,
  total_rows integer NOT NULL DEFAULT 0,
  inserted_rows integer NOT NULL DEFAULT 0,
  deduped_rows integer NOT NULL DEFAULT 0,
  pending_rows integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
