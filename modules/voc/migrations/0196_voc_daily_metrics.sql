CREATE TABLE IF NOT EXISTS voc_daily_metrics (
  metric_date date NOT NULL,
  brand text NOT NULL,
  model_id text NOT NULL DEFAULT '',
  country_code text NOT NULL DEFAULT 'UNKNOWN',
  channel_category text NOT NULL,
  media_group text NOT NULL CHECK (media_group IN ('social', 'non_social')),
  mentions_cnt integer NOT NULL DEFAULT 0,
  unique_voices_cnt integer NOT NULL DEFAULT 0,
  reach_sum bigint NOT NULL DEFAULT 0,
  reach_measured_cnt integer NOT NULL DEFAULT 0,
  reach_actual_sum bigint NOT NULL DEFAULT 0,
  pos_cnt integer NOT NULL DEFAULT 0,
  neu_cnt integer NOT NULL DEFAULT 0,
  neg_cnt integer NOT NULL DEFAULT 0,
  mixed_cnt integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (metric_date, brand, model_id, country_code, channel_category, media_group)
);
