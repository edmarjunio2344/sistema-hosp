-- ============================================================================
-- MIGRAÇÃO 011: MÓDULO DE OUVIDORIA (MANIFESTAÇÕES DE PACIENTES)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ombudsman_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS quality_ombudsman_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(25) NOT NULL UNIQUE,
  title VARCHAR(300) NOT NULL,
  description TEXT NOT NULL,
  manifestation_type VARCHAR(30) NOT NULL DEFAULT 'RECLAMACAO' CHECK (
    manifestation_type IN ('RECLAMACAO', 'ELOGIO', 'SUGESTAO', 'DENUNCIA', 'SOLICITACAO')
  ),
  channel VARCHAR(30) NOT NULL DEFAULT 'PRESENCIAL' CHECK (
    channel IN ('PRESENCIAL', 'TELEFONE', 'WHATSAPP', 'EMAIL', 'URNA_PESQUISA', 'REDES_SOCIAIS', 'SITE')
  ),
  priority VARCHAR(20) NOT NULL DEFAULT 'MEDIA' CHECK (
    priority IN ('BAIXA', 'MEDIA', 'ALTA', 'CRITICA')
  ),
  stage VARCHAR(40) NOT NULL DEFAULT 'REGISTRADA' CHECK (
    stage IN (
      'REGISTRADA',
      'ENCAMINHADA_SETOR',
      'EM_ACAO',
      'AGUARDANDO_CONTATO_PACIENTE',
      'CONCLUIDA'
    )
  ),
  -- Dados do Paciente / Manifestante
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  patient_name VARCHAR(200) NOT NULL,
  patient_phone VARCHAR(60),
  patient_email VARCHAR(200),
  patient_record_code VARCHAR(80),

  -- Vínculo com Processo Mapeado e Setor de Análise
  process_id UUID REFERENCES quality_processes(id) ON DELETE SET NULL,
  department_id UUID REFERENCES departments(id),
  responsible_user_id UUID REFERENCES users(id),
  occurrence_date TIMESTAMPTZ,
  response_due_date TIMESTAMPTZ,

  -- Encaminhamento & Análise do Setor
  forwarding_notes TEXT,
  forwarded_by_id UUID REFERENCES users(id),
  forwarded_at TIMESTAMPTZ,
  sector_analysis TEXT,
  sector_analyzed_by_id UUID REFERENCES users(id),
  sector_analyzed_at TIMESTAMPTZ,

  -- Conclusão
  patient_satisfaction VARCHAR(30) CHECK (
    patient_satisfaction IS NULL OR patient_satisfaction IN (
      'SATISFEITO',
      'PARCIALMENTE_SATISFEITO',
      'INSATISFEITO',
      'NAO_INFORMADO'
    )
  ),
  closing_notes TEXT,
  closed_by_id UUID REFERENCES users(id),
  closed_at TIMESTAMPTZ,

  created_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_ombudsman_stage ON quality_ombudsman_records(stage);
CREATE INDEX IF NOT EXISTS idx_ombudsman_dept ON quality_ombudsman_records(department_id);
CREATE INDEX IF NOT EXISTS idx_ombudsman_process ON quality_ombudsman_records(process_id);
CREATE INDEX IF NOT EXISTS idx_ombudsman_created ON quality_ombudsman_records(created_at DESC);

CREATE TABLE IF NOT EXISTS quality_ombudsman_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ombudsman_id UUID NOT NULL REFERENCES quality_ombudsman_records(id) ON DELETE CASCADE,
  action_type VARCHAR(30) NOT NULL DEFAULT 'CORRETIVA' CHECK (
    action_type IN ('CORRETIVA', 'PREVENTIVA', 'TREINAMENTO', 'RECONHECIMENTO', 'MELHORIA_PROCESSO', 'OUTRA')
  ),
  title VARCHAR(250) NOT NULL,
  description TEXT,
  responsible_user_id UUID REFERENCES users(id),
  due_date TIMESTAMPTZ,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDENTE' CHECK (
    status IN ('PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDA')
  ),
  completion_notes TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_ombudsman_actions_rec ON quality_ombudsman_actions(ombudsman_id);

CREATE TABLE IF NOT EXISTS quality_ombudsman_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ombudsman_id UUID NOT NULL REFERENCES quality_ombudsman_records(id) ON DELETE CASCADE,
  contact_channel VARCHAR(30) NOT NULL DEFAULT 'TELEFONE' CHECK (
    contact_channel IN ('TELEFONE', 'WHATSAPP', 'EMAIL', 'PRESENCIAL', 'CARTA')
  ),
  contact_status VARCHAR(30) NOT NULL DEFAULT 'REALIZADO_SUCESSO' CHECK (
    contact_status IN ('REALIZADO_SUCESSO', 'SEM_ATENDIMENTO', 'RECADO_TERCEIROS', 'NAO_DESEJOU_RETORNO')
  ),
  contacted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  summary TEXT NOT NULL,
  patient_satisfaction VARCHAR(30) NOT NULL DEFAULT 'NAO_INFORMADO' CHECK (
    patient_satisfaction IN ('SATISFEITO', 'PARCIALMENTE_SATISFEITO', 'INSATISFEITO', 'NAO_INFORMADO')
  ),
  contacted_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_ombudsman_contacts_rec
  ON quality_ombudsman_contacts(ombudsman_id, contacted_at DESC);

CREATE TABLE IF NOT EXISTS quality_ombudsman_timeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ombudsman_id UUID NOT NULL REFERENCES quality_ombudsman_records(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id),
  actor_label VARCHAR(150) NOT NULL,
  action VARCHAR(60) NOT NULL,
  from_stage VARCHAR(40),
  to_stage VARCHAR(40),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_ombudsman_timeline_rec
  ON quality_ombudsman_timeline(ombudsman_id, created_at ASC);
