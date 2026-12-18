-- ============================================================================
-- MIGRAÇÃO 005: MÓDULO DE QUALIDADE / NÃO CONFORMIDADES (RNC)
-- ============================================================================

CREATE TABLE IF NOT EXISTS nc_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS quality_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(25) NOT NULL UNIQUE,
  title VARCHAR(300) NOT NULL,
  description TEXT NOT NULL,
  occurrence_location VARCHAR(200),
  occurrence_date TIMESTAMPTZ,
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  reporter_id UUID REFERENCES users(id),
  stage VARCHAR(40) NOT NULL DEFAULT 'TRIAGEM_QUALIDADE' CHECK (
    stage IN (
      'TRIAGEM_QUALIDADE',
      'AGUARDANDO_ANALISE_SETOR',
      'AGUARDANDO_VALIDACAO_QUALIDADE',
      'DEVOLVIDA_AJUSTE',
      'EM_EXECUCAO',
      'VERIFICACAO_EFICACIA',
      'ENCERRADA'
    )
  ),
  -- Etapa 2: Triagem da Qualidade
  classification VARCHAR(40) CHECK (
    classification IS NULL OR classification IN (
      'NAO_CONFORMIDADE',
      'EVENTO_ADVERSO',
      'QUASE_ERRO',
      'SUGESTAO_MELHORIA',
      'DUVIDA_PROCESSO'
    )
  ),
  risk_level VARCHAR(20) CHECK (
    risk_level IS NULL OR risk_level IN ('BAIXO', 'MODERADO', 'ALTO', 'CRITICO')
  ),
  immediate_action TEXT,
  triage_notes TEXT,
  triaged_by_id UUID REFERENCES users(id),
  triaged_at TIMESTAMPTZ,
  target_department_id UUID REFERENCES departments(id),
  responsible_user_id UUID REFERENCES users(id),
  response_due_date TIMESTAMPTZ,

  -- Etapa 3: Análise de Causa Raiz (Setor / Responsável)
  root_cause_method VARCHAR(30) CHECK (
    root_cause_method IS NULL OR root_cause_method IN ('CINCO_PORQUES', 'ISHIKAWA', 'OUTRO')
  ),
  root_cause_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  root_cause_summary TEXT,
  analysis_submitted_at TIMESTAMPTZ,

  -- Etapa 4: Validação da Qualidade
  validation_notes TEXT,
  validated_by_id UUID REFERENCES users(id),
  validated_at TIMESTAMPTZ,

  -- Etapas 5 e 6: Execução e Verificação de Eficácia
  execution_notes TEXT,
  execution_completed_at TIMESTAMPTZ,
  effectiveness_due_date TIMESTAMPTZ,
  effectiveness_result VARCHAR(20) CHECK (
    effectiveness_result IS NULL OR effectiveness_result IN ('EFICAZ', 'INEFICAZ')
  ),
  effectiveness_notes TEXT,
  effectiveness_checked_by_id UUID REFERENCES users(id),
  effectiveness_checked_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_quality_records_stage ON quality_records(stage);
CREATE INDEX IF NOT EXISTS idx_quality_records_target_dept ON quality_records(target_department_id);
CREATE INDEX IF NOT EXISTS idx_quality_records_responsible ON quality_records(responsible_user_id);
CREATE INDEX IF NOT EXISTS idx_quality_records_created_at ON quality_records(created_at DESC);

CREATE TABLE IF NOT EXISTS quality_action_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quality_record_id UUID NOT NULL REFERENCES quality_records(id) ON DELETE CASCADE,
  what_action TEXT NOT NULL,
  why_reason TEXT,
  where_location VARCHAR(200),
  how_method TEXT,
  who_user_id UUID REFERENCES users(id),
  who_name VARCHAR(150),
  when_due_date TIMESTAMPTZ,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDENTE' CHECK (
    status IN ('PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDA')
  ),
  evidence_notes TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_quality_action_plans_record ON quality_action_plans(quality_record_id);

CREATE TABLE IF NOT EXISTS quality_evidences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quality_record_id UUID NOT NULL REFERENCES quality_records(id) ON DELETE CASCADE,
  action_plan_id UUID REFERENCES quality_action_plans(id) ON DELETE SET NULL,
  stage VARCHAR(40) NOT NULL CHECK (stage IN ('ABERTURA', 'CONTENCAO', 'EXECUCAO', 'EFICACIA')),
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INT NOT NULL,
  storage_key TEXT NOT NULL,
  uploaded_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_quality_evidences_record ON quality_evidences(quality_record_id);

CREATE TABLE IF NOT EXISTS quality_timeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quality_record_id UUID NOT NULL REFERENCES quality_records(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id),
  actor_label VARCHAR(150) NOT NULL,
  action VARCHAR(60) NOT NULL,
  from_stage VARCHAR(40),
  to_stage VARCHAR(40),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_quality_timeline_record ON quality_timeline(quality_record_id, created_at ASC);
