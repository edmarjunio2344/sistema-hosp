-- ============================================================================
-- MIGRAÇÃO 012: MÓDULO DE PLANEJAMENTO ESTRATÉGICO
-- (Planejamentos, Participantes, Matriz SWOT, Objetivos BSC e Planos de Ação)
-- ============================================================================

CREATE TABLE IF NOT EXISTS strategic_plan_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS strategic_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(25) NOT NULL UNIQUE,
  title VARCHAR(250) NOT NULL,
  cycle_label VARCHAR(80),
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  mission TEXT,
  vision TEXT,
  values_text TEXT,
  description TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'EM_ELABORACAO' CHECK (
    status IN ('EM_ELABORACAO', 'ATIVO', 'EM_REVISAO', 'CONCLUIDO', 'ARQUIVADO')
  ),
  sponsor_user_id UUID REFERENCES users(id),
  created_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_strategic_plans_status ON strategic_plans(status);

CREATE TABLE IF NOT EXISTS strategic_plan_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES strategic_plans(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  name VARCHAR(180) NOT NULL,
  role_in_plan VARCHAR(120) NOT NULL DEFAULT 'Participante',
  department_id UUID REFERENCES departments(id),
  email VARCHAR(200),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_strategic_participants_plan ON strategic_plan_participants(plan_id);

CREATE TABLE IF NOT EXISTS strategic_swot_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES strategic_plans(id) ON DELETE CASCADE,
  quadrant VARCHAR(20) NOT NULL CHECK (
    quadrant IN ('STRENGTH', 'WEAKNESS', 'OPPORTUNITY', 'THREAT')
  ),
  title VARCHAR(250) NOT NULL,
  description TEXT,
  impact_level VARCHAR(20) NOT NULL DEFAULT 'MODERADO' CHECK (
    impact_level IN ('BAIXO', 'MODERADO', 'ALTO', 'CRITICO')
  ),
  department_id UUID REFERENCES departments(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_strategic_swot_plan ON strategic_swot_items(plan_id, quadrant);

CREATE TABLE IF NOT EXISTS strategic_objectives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES strategic_plans(id) ON DELETE CASCADE,
  code VARCHAR(30),
  bsc_perspective VARCHAR(30) NOT NULL CHECK (
    bsc_perspective IN ('FINANCEIRA', 'CLIENTES', 'PROCESSOS_INTERNOS', 'APRENDIZADO_CRESCIMENTO')
  ),
  title VARCHAR(250) NOT NULL,
  description TEXT,
  indicator_name VARCHAR(200),
  target_description VARCHAR(200),
  owner_user_id UUID REFERENCES users(id),
  department_id UUID REFERENCES departments(id),
  due_date TIMESTAMPTZ,
  progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  status VARCHAR(30) NOT NULL DEFAULT 'NAO_INICIADO' CHECK (
    status IN ('NAO_INICIADO', 'EM_ANDAMENTO', 'EM_RISCO', 'CONCLUIDO', 'CANCELADO')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_strategic_objectives_plan ON strategic_objectives(plan_id, bsc_perspective);

CREATE TABLE IF NOT EXISTS strategic_action_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES strategic_plans(id) ON DELETE CASCADE,
  objective_id UUID NOT NULL REFERENCES strategic_objectives(id) ON DELETE CASCADE,
  title VARCHAR(250) NOT NULL,
  how_method TEXT,
  why_reason TEXT,
  responsible_user_id UUID REFERENCES users(id),
  department_id UUID REFERENCES departments(id),
  start_date TIMESTAMPTZ,
  due_date TIMESTAMPTZ,
  estimated_cost VARCHAR(100),
  progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  status VARCHAR(30) NOT NULL DEFAULT 'PENDENTE' CHECK (
    status IN ('PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDA', 'ATRASADA', 'CANCELADA')
  ),
  evidence_notes TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_strategic_actions_plan ON strategic_action_plans(plan_id);
CREATE INDEX IF NOT EXISTS idx_strategic_actions_obj ON strategic_action_plans(objective_id);
