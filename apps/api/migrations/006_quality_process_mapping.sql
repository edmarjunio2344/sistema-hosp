
-- ============================================================================
-- MIGRAÇÃO 006: MAPEAMENTO DE PROCESSOS POR SETOR, FLUXOGRAMA, ATIVIDADES E RISCOS
-- ============================================================================

CREATE TABLE IF NOT EXISTS process_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS quality_processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(25) NOT NULL UNIQUE,
  name VARCHAR(250) NOT NULL,
  objective TEXT,
  department_id UUID NOT NULL REFERENCES departments(id),
  owner_user_id UUID REFERENCES users(id),
  status VARCHAR(30) NOT NULL DEFAULT 'RASCUNHO' CHECK (
    status IN ('RASCUNHO', 'EM_REVISAO', 'ATIVO', 'OBSOLETO')
  ),
  version VARCHAR(20) NOT NULL DEFAULT '1.0',
  flowchart_json JSONB NOT NULL DEFAULT '{"nodes":[],"edges":[]}'::jsonb,
  created_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_quality_processes_dept ON quality_processes(department_id);
CREATE INDEX IF NOT EXISTS idx_quality_processes_status ON quality_processes(status);

CREATE TABLE IF NOT EXISTS quality_process_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL REFERENCES quality_processes(id) ON DELETE CASCADE,
  flowchart_node_id VARCHAR(80),
  step_order INT NOT NULL DEFAULT 1,
  title VARCHAR(250) NOT NULL,
  description TEXT,
  responsible_user_id UUID REFERENCES users(id),
  responsible_role VARCHAR(150),
  system_id UUID REFERENCES systems(id),
  inputs TEXT,
  outputs TEXT,
  sla_hours INT,
  status VARCHAR(30) NOT NULL DEFAULT 'MAPEADA' CHECK (
    status IN ('MAPEADA', 'EM_EXECUCAO', 'EM_REVISAO', 'CONCLUIDA', 'BLOQUEADA')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_process_activities_process ON quality_process_activities(process_id, step_order ASC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_process_activities_node_unique
  ON quality_process_activities(process_id, flowchart_node_id)
  WHERE flowchart_node_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS quality_activity_risks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id UUID NOT NULL REFERENCES quality_process_activities(id) ON DELETE CASCADE,
  process_id UUID NOT NULL REFERENCES quality_processes(id) ON DELETE CASCADE,
  title VARCHAR(250) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'OPERACIONAL' CHECK (
    category IN ('OPERACIONAL', 'CLINICO', 'SEGURANCA_PACIENTE', 'FINANCEIRO', 'LEGAL_LGPD', 'TECNOLOGICO')
  ),
  cause TEXT,
  consequence TEXT,
  probability INT NOT NULL DEFAULT 3 CHECK (probability BETWEEN 1 AND 5),
  impact INT NOT NULL DEFAULT 3 CHECK (impact BETWEEN 1 AND 5),
  risk_score INT NOT NULL DEFAULT 9,
  risk_level VARCHAR(20) NOT NULL DEFAULT 'MODERADO' CHECK (
    risk_level IN ('BAIXO', 'MODERADO', 'ALTO', 'CRITICO')
  ),
  existing_controls TEXT,
  mitigation_plan TEXT,
  owner_user_id UUID REFERENCES users(id),
  status VARCHAR(30) NOT NULL DEFAULT 'IDENTIFICADO' CHECK (
    status IN ('IDENTIFICADO', 'EM_MITIGACAO', 'CONTROLADO', 'ACEITO')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_activity_risks_process ON quality_activity_risks(process_id);
CREATE INDEX IF NOT EXISTS idx_activity_risks_activity ON quality_activity_risks(activity_id);
CREATE INDEX IF NOT EXISTS idx_activity_risks_level ON quality_activity_risks(risk_level);
