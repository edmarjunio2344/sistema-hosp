-- ============================================================================
-- MIGRAÇÃO 014: HISTÓRICO COMPLETO DE MOVIMENTAÇÕES DOS PLANOS DE AÇÃO
-- (Tipo de evento + diff campo a campo em JSONB + backfill de criação)
-- ============================================================================

ALTER TABLE strategic_action_updates
  ADD COLUMN IF NOT EXISTS event_type VARCHAR(40) NOT NULL DEFAULT 'CHECKIN',
  ADD COLUMN IF NOT EXISTS changes_json JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Backfill de evento de criação para planos de ação já cadastrados
INSERT INTO strategic_action_updates (
  action_id,
  event_type,
  update_text,
  previous_status,
  new_status,
  previous_progress,
  new_progress,
  changes_json,
  created_by_id,
  created_at
)
SELECT
  sa.id,
  'CRIACAO',
  'Plano de ação criado.',
  NULL,
  sa.status,
  NULL,
  sa.progress_percent,
  '[]'::jsonb,
  sa.created_by_id,
  sa.created_at
FROM strategic_action_plans sa
WHERE NOT EXISTS (
  SELECT 1
  FROM strategic_action_updates su
  WHERE su.action_id = sa.id
    AND su.event_type = 'CRIACAO'
);
