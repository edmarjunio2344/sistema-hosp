-- ============================================================================
-- MIGRAÇÃO 009: ANÁLISE COMPLETA DAS MEDIÇÕES DE INDICADORES
-- (Causa, Sugestão para Manter / Ações de Recuperação e Responsável da Análise)
-- ============================================================================

ALTER TABLE quality_indicator_measurements
  ADD COLUMN IF NOT EXISTS cause TEXT,
  ADD COLUMN IF NOT EXISTS action_suggestion TEXT,
  ADD COLUMN IF NOT EXISTS analyst_user_id UUID REFERENCES users(id);
