CREATE TABLE IF NOT EXISTS voc_reports (
  id text PRIMARY KEY,
  period_type text NOT NULL CHECK (period_type IN ('daily', 'weekly', 'monthly')),
  period_key text NOT NULL,
  date_from date NOT NULL,
  date_to date NOT NULL,
  sample_count integer NOT NULL DEFAULT 0,
  low_sample boolean NOT NULL DEFAULT true,
  title text NOT NULL,
  summary_md text NOT NULL,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  feishu_pushed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
