CREATE TABLE IF NOT EXISTS voc_model_catalog (
  id text PRIMARY KEY,
  brand text NOT NULL CHECK (brand IN ('ulefone', 'rugone', 'blackview', 'oukitel', 'doogee')),
  series text NOT NULL,
  model_name text NOT NULL,
  aliases_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  asin_map_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
