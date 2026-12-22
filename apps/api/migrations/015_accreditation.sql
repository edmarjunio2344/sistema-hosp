-- ============================================================================
-- MIGRAÇÃO 015: MÓDULO DE ACREDITAÇÃO (ONA / MANUAIS, REQUISITOS, PRÉ-AUDITORIA
-- E VÍNCULO UNIVERSAL DE EVIDÊNCIAS COM TODOS OS REGISTROS DO SISTEMA)
-- ============================================================================

CREATE TABLE IF NOT EXISTS accreditation_manual_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS accreditation_manuals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) NOT NULL UNIQUE,
  title VARCHAR(250) NOT NULL,
  standard_type VARCHAR(40) NOT NULL DEFAULT 'ONA' CHECK (
    standard_type IN ('ONA', 'ISO_9001', 'JCI', 'PALC', 'QMENTUM', 'OUTRO')
  ),
  version VARCHAR(60),
  target_level VARCHAR(100),
  status VARCHAR(30) NOT NULL DEFAULT 'EM_PREPARACAO' CHECK (
    status IN ('EM_PREPARACAO', 'EM_PRE_AUDITORIA', 'ACREDITADO', 'ARQUIVADO')
  ),
  audit_target_date TIMESTAMPTZ,
  responsible_user_id UUID REFERENCES users(id),
  description TEXT,
  created_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_accreditation_manuals_status ON accreditation_manuals(status);

CREATE TABLE IF NOT EXISTS accreditation_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  manual_id UUID NOT NULL REFERENCES accreditation_manuals(id) ON DELETE CASCADE,
  section_name VARCHAR(180),
  subsection_name VARCHAR(180),
  code VARCHAR(40) NOT NULL,
  title VARCHAR(300) NOT NULL,
  description TEXT,
  requirement_level VARCHAR(30) NOT NULL DEFAULT 'NIVEL_1' CHECK (
    requirement_level IN ('NIVEL_1', 'NIVEL_2', 'NIVEL_3', 'CORE', 'GERAL')
  ),
  is_core BOOLEAN NOT NULL DEFAULT false,
  process_id UUID REFERENCES quality_processes(id) ON DELETE SET NULL,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  compliance_status VARCHAR(30) NOT NULL DEFAULT 'NAO_AVALIADO' CHECK (
    compliance_status IN ('NAO_AVALIADO', 'CONFORME', 'PARCIALMENTE_CONFORME', 'NAO_CONFORME', 'NAO_APLICAVEL')
  ),
  pre_audit_notes TEXT,
  pre_audited_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  pre_audited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_accreditation_reqs_manual ON accreditation_requirements(manual_id);
CREATE INDEX IF NOT EXISTS idx_accreditation_reqs_process ON accreditation_requirements(process_id);
CREATE INDEX IF NOT EXISTS idx_accreditation_reqs_status ON accreditation_requirements(compliance_status);

CREATE TABLE IF NOT EXISTS accreditation_requirement_evidences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  manual_id UUID NOT NULL REFERENCES accreditation_manuals(id) ON DELETE CASCADE,
  requirement_id UUID NOT NULL REFERENCES accreditation_requirements(id) ON DELETE CASCADE,
  entity_type VARCHAR(40) NOT NULL CHECK (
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
      'EXTERNAL_LINK'
    )
  ),
  entity_id UUID,
  entity_code VARCHAR(80),
  entity_title VARCHAR(300) NOT NULL,
  entity_url VARCHAR(500),
  notes TEXT,
  linked_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_accreditation_evidences_req ON accreditation_requirement_evidences(requirement_id);
CREATE INDEX IF NOT EXISTS idx_accreditation_evidences_manual ON accreditation_requirement_evidences(manual_id);

CREATE TABLE IF NOT EXISTS accreditation_pre_audit_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_id UUID NOT NULL REFERENCES accreditation_requirements(id) ON DELETE CASCADE,
  previous_status VARCHAR(30),
  new_status VARCHAR(30) NOT NULL,
  notes TEXT,
  audited_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_accreditation_audit_hist_req
  ON accreditation_pre_audit_history(requirement_id, created_at DESC);
