CREATE TABLE IF NOT EXISTS voc_feedback_analysis (
  feedback_id text PRIMARY KEY REFERENCES voc_feedback_raw(id),
  model_preset text NOT NULL,
  prompt_version text NOT NULL,
  detected_lang text NOT NULL DEFAULT 'unknown',
  title_zh text NOT NULL,
  summary_zh text NOT NULL,
  sentiment text NOT NULL CHECK (sentiment IN ('positive', 'neutral', 'negative', 'mixed')),
  sentiment_score double precision NOT NULL,
  journey_stage text NOT NULL CHECK (journey_stage IN ('pre_purchase', 'post_purchase', 'general')),
  aspects_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  next_gen_requests_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  brand_pillars_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  competitor_gap_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  grounding_verified boolean NOT NULL DEFAULT false,
  analyzed_at timestamptz NOT NULL DEFAULT now()
);
