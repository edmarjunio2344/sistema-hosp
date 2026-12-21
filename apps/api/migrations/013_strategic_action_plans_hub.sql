-- ============================================================================
-- MIGRAÇÃO 013: CENTRAL DE GESTÃO E MONITORAMENTO DE PLANOS DE AÇÃO
-- (Planos de Ação Estratégicos e Avulsos + Histórico de Acompanhamentos)
-- ============================================================================

CREATE TABLE IF NOT EXISTS strategic_action_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

-- Permitir planos de ação independentes (além dos vinculados a um planejamento/objetivo)
ALTER TABLE strategic_action_plans
  ALTER COLUMN plan_id DROP NOT NULL,
  ALTER COLUMN objective_id DROP NOT NULL;

ALTER TABLE strategic_action_plans
  ADD COLUMN IF NOT EXISTS code VARCHAR(30),
  ADD COLUMN IF NOT EXISTS origin_type VARCHAR(40) NOT NULL DEFAULT 'PLANEJAMENTO_ESTRATEGICO',
  ADD COLUMN IF NOT EXISTS priority VARCHAR(20) NOT NULL DEFAULT 'MEDIA',
  ADD COLUMN IF NOT EXISTS where_location VARCHAR(200),
  ADD COLUMN IF NOT EXISTS created_by_id UUID REFERENCES users(id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_strategic_actions_code
  ON strategic_action_plans(code)
  WHERE code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_strategic_actions_status ON strategic_action_plans(status);
CREATE INDEX IF NOT EXISTS idx_strategic_actions_due ON strategic_action_plans(due_date);

-- Histórico de acompanhamentos / check-ins de monitoramento
CREATE TABLE IF NOT EXISTS strategic_action_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id UUID NOT NULL REFERENCES strategic_action_plans(id) ON DELETE CASCADE,
  update_text TEXT NOT NULL,
  previous_status VARCHAR(30),
  new_status VARCHAR(30),
  previous_progress INT,
  new_progress INT,
  created_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_strategic_action_updates_action
  ON strategic_action_updates(action_id, created_at DESC);
