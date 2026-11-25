-- Device specs the model read out of an article (editorial/specs.ts), one row per article; a row with no
-- devices still records that this revision was read, so it is not asked again. The /specs table reads it
-- through publication/specs.ts.
CREATE TABLE IF NOT EXISTS spec_extractions (
  article_id text PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  devices jsonb NOT NULL DEFAULT '[]',
  receipt_id bigint,
  model text,
  extracted_at timestamptz NOT NULL DEFAULT now()
);
