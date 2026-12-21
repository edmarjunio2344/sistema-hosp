-- ============================================================================
-- MIGRAÇÃO 008: INDICADORES (KPIs) E POPs / DOCUMENTOS DO PROCESSO
-- ============================================================================

CREATE TABLE IF NOT EXISTS quality_process_indicators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL REFERENCES quality_processes(id) ON DELETE CASCADE,
  name VARCHAR(250) NOT NULL,
  description TEXT,
  formula TEXT,
  unit VARCHAR(40) NOT NULL DEFAULT '%',
  target_value DOUBLE PRECISION,
  polarity VARCHAR(25) NOT NULL DEFAULT 'HIGHER_IS_BETTER' CHECK (
    polarity IN ('HIGHER_IS_BETTER', 'LOWER_IS_BETTER')
  ),
  frequency VARCHAR(30) NOT NULL DEFAULT 'MENSAL' CHECK (
    frequency IN ('DIARIA', 'SEMANAL', 'QUINZENAL', 'MENSAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL')
  ),
  data_source VARCHAR(200),
  owner_user_id UUID REFERENCES users(id),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_process_indicators_process ON quality_process_indicators(process_id);

CREATE TABLE IF NOT EXISTS quality_indicator_measurements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  indicator_id UUID NOT NULL REFERENCES quality_process_indicators(id) ON DELETE CASCADE,
  process_id UUID NOT NULL REFERENCES quality_processes(id) ON DELETE CASCADE,
  period_label VARCHAR(40) NOT NULL,
  measured_value DOUBLE PRECISION NOT NULL,
  notes TEXT,
  recorded_by_id UUID REFERENCES users(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_indicator_measurements_indicator
  ON quality_indicator_measurements(indicator_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS quality_process_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL REFERENCES quality_processes(id) ON DELETE CASCADE,
  doc_type VARCHAR(40) NOT NULL DEFAULT 'POP' CHECK (
    doc_type IN ('POP', 'IT', 'CHECKLIST', 'FORMULARIO', 'POLITICA', 'OUTRO')
  ),
  doc_code VARCHAR(60),
  title VARCHAR(250) NOT NULL,
  version VARCHAR(20) NOT NULL DEFAULT '1.0',
  status VARCHAR(30) NOT NULL DEFAULT 'VIGENTE' CHECK (
    status IN ('RASCUNHO', 'EM_REVISAO', 'VIGENTE', 'OBSOLETO')
  ),
  review_due_date TIMESTAMPTZ,
  notes TEXT,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INT NOT NULL,
  storage_key TEXT NOT NULL,
  sha256_hash CHAR(64) NOT NULL,
  uploaded_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_process_documents_process
  ON quality_process_documents(process_id, created_at DESC);
