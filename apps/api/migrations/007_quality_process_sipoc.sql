-- ============================================================================
-- MIGRAÇÃO 007: VISÃO MACRO SIPOC NO MAPEAMENTO DE PROCESSOS
-- ============================================================================

ALTER TABLE quality_processes
  ADD COLUMN IF NOT EXISTS sipoc_json JSONB NOT NULL DEFAULT '{"suppliers":[],"inputs":[],"processSteps":[],"outputs":[],"customers":[]}'::jsonb;
