CREATE TABLE IF NOT EXISTS voc_feedback_tags (
  id bigserial PRIMARY KEY,
  feedback_id text NOT NULL REFERENCES voc_feedback_raw(id),
  tag_type text NOT NULL CHECK (tag_type IN ('aspect', 'next_gen', 'brand_pillar', 'competitor_gap')),
  dimension text,
  action_or_pillar text,
  issue_key text NOT NULL,
  polarity text,
  label_zh text NOT NULL,
  evidence_quote text NOT NULL,
  brand text,
  model_id text,
  country_code text NOT NULL DEFAULT 'UNKNOWN',
  channel_category text NOT NULL,
  published_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
