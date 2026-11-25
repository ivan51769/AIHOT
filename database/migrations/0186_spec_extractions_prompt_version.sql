-- The extraction rules (prompt + its version hash) a spec_extractions row was read with. When the rules
-- change, editorial/specs.ts reads the article again; rows from before this column have NULL and are reread.
ALTER TABLE spec_extractions ADD COLUMN IF NOT EXISTS prompt_version text;
