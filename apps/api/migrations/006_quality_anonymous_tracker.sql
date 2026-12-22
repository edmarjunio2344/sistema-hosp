-- ============================================================================
-- MIGRAÇÃO 006: RASTREIO PRIVADO DE RNC ANÔNIMA PARA O AUTOR ACOMPANHAR EVOLUÇÃO
-- ============================================================================

ALTER TABLE quality_records
  ADD COLUMN IF NOT EXISTS anonymous_creator_id UUID REFERENCES users(id);

CREATE INDEX IF NOT EXISTS idx_quality_records_anon_creator
  ON quality_records(anonymous_creator_id);
