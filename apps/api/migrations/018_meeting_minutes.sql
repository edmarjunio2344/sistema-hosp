-- ============================================================================
-- MIGRAÇÃO 018: ATAS DE REUNIÃO (SUBSEÇÃO DE ACREDITAÇÃO + VÍNCULOS UNIVERSAIS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS meeting_minute_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS meeting_minutes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) NOT NULL UNIQUE,
  title VARCHAR(250) NOT NULL,
  meeting_type VARCHAR(40) NOT NULL DEFAULT 'COMISSAO' CHECK (
    meeting_type IN ('COMISSAO', 'DIRETORIA', 'QUALIDADE', 'SETORIAL', 'PRE_AUDITORIA', 'PLANEJAMENTO', 'OUTRA')
  ),
  status VARCHAR(30) NOT NULL DEFAULT 'RASCUNHO' CHECK (
    status IN ('RASCUNHO', 'FINALIZADA', 'APROVADA', 'ARQUIVADA')
  ),
  meeting_date TIMESTAMPTZ NOT NULL,
  location VARCHAR(200),
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  coordinator_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  participants_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  agenda TEXT,
  summary TEXT,
  decisions TEXT,
  next_meeting_date TIMESTAMPTZ,
  created_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_meeting_minutes_date ON meeting_minutes(meeting_date DESC);
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_status ON meeting_minutes(status);

CREATE TABLE IF NOT EXISTS meeting_minute_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  minute_id UUID NOT NULL REFERENCES meeting_minutes(id) ON DELETE CASCADE,
  entity_type VARCHAR(40) NOT NULL CHECK (
    entity_type IN (
      'ACCREDITATION_REQUIREMENT',
      'STRATEGIC_PLAN',
      'ACTION_PLAN',
      'RNC',
      'PROCESS',
      'OMBUDSMAN',
      'DOCUMENT',
      'INDICATOR',
      'TRAINING',
      'DEMAND'
    )
  ),
  entity_id UUID NOT NULL,
  entity_code VARCHAR(80),
  entity_title VARCHAR(300) NOT NULL,
  entity_url VARCHAR(500),
  notes TEXT,
  linked_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_meeting_minute_links_minute ON meeting_minute_links(minute_id);
CREATE INDEX IF NOT EXISTS idx_meeting_minute_links_entity ON meeting_minute_links(entity_type, entity_id);

-- Permitir 'MEETING_MINUTE' como tipo de evidência nos requisitos de acreditação
ALTER TABLE accreditation_requirement_evidences
  DROP CONSTRAINT IF EXISTS accreditation_requirement_evidences_entity_type_check;

ALTER TABLE accreditation_requirement_evidences
  ADD CONSTRAINT accreditation_requirement_evidences_entity_type_check CHECK (
    entity_type IN (
      'PROCESS',
      'DOCUMENT',
      'INDICATOR',
      'RNC',
      'OMBUDSMAN',
      'STRATEGIC_PLAN',
      'ACTION_PLAN',
      'TRAINING',
      'DEMAND',
      'MEETING_MINUTE',
      'EXTERNAL_LINK'
    )
  );
