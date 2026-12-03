-- ============================================================================
-- MIGRAÇÃO 002: BUSCA FULL-TEXT, TREINAMENTOS VERSIONADOS, NOTIFICAÇÕES E LGPD
-- ============================================================================

-- 1. Índices de Busca Full-Text e Trigram (tolerante a acentos e erros leves de digitação)
CREATE OR REPLACE FUNCTION f_unaccent(text)
RETURNS text
LANGUAGE sql
IMMUTABLE STRICT PARALLEL SAFE
AS $$
  SELECT unaccent($1)
$$;

CREATE INDEX IF NOT EXISTS idx_demands_fts_pt
  ON demands USING GIN (
    to_tsvector(
      'portuguese',
      f_unaccent(coalesce(code, '') || ' ' || coalesce(title, '') || ' ' || coalesce(description_plain, '') || ' ' || coalesce(origin_evidence, '') || ' ' || coalesce(tags::text, ''))
    )
  );

CREATE INDEX IF NOT EXISTS idx_demands_title_trgm
  ON demands USING GIN (f_unaccent(lower(title)) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_demand_comments_fts_pt
  ON demand_comments USING GIN (
    to_tsvector('portuguese', f_unaccent(coalesce(content_plain, '')))
  );

CREATE INDEX IF NOT EXISTS idx_attachments_name_trgm
  ON attachments USING GIN (f_unaccent(lower(original_name)) gin_trgm_ops);

-- 2. Buscas Salvas por Usuário
CREATE TABLE IF NOT EXISTS saved_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  name VARCHAR(120) NOT NULL,
  query_params JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_saved_searches_user ON saved_searches(user_id, created_at DESC);

-- 3. Módulo de Treinamentos e Tutoriais Versionados
CREATE TABLE IF NOT EXISTS training_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS trainings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(25) NOT NULL UNIQUE,
  system_id UUID REFERENCES systems(id),
  category_id UUID REFERENCES categories(id),
  process_name VARCHAR(200) NOT NULL,
  level VARCHAR(20) NOT NULL DEFAULT 'BASICO' CHECK (level IN ('BASICO', 'AVANCADO')),
  current_published_version_id UUID,
  created_by_id UUID NOT NULL REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  deleted_by_id UUID REFERENCES users(id),
  deletion_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chk_trainings_soft_delete_reason CHECK (
    deleted_at IS NULL OR (
      deleted_by_id IS NOT NULL AND length(trim(coalesce(deletion_reason, ''))) >= 5
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_trainings_system ON trainings(system_id) WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_no_physical_delete_trainings ON trainings;
CREATE TRIGGER trg_no_physical_delete_trainings
  BEFORE DELETE ON trainings
  FOR EACH ROW EXECUTE FUNCTION reject_physical_delete();

CREATE TABLE IF NOT EXISTS training_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  training_id UUID NOT NULL REFERENCES trainings(id),
  version_number INT NOT NULL,
  title VARCHAR(300) NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'RASCUNHO' CHECK (status IN ('RASCUNHO', 'EM_REVISAO', 'PUBLICADO', 'OBSOLETO')),
  changelog TEXT NOT NULL DEFAULT '',
  quiz_required BOOLEAN NOT NULL DEFAULT false,
  min_quiz_score INT NOT NULL DEFAULT 70 CHECK (min_quiz_score >= 0 AND min_quiz_score <= 100),
  author_id UUID NOT NULL REFERENCES users(id),
  reviewer_id UUID REFERENCES users(id),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (training_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_training_versions_training ON training_versions(training_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_training_versions_status ON training_versions(status);

-- Imutabilidade de versões já publicadas ou obsoletas (exceto transição PUBLICADO -> OBSOLETO)
CREATE OR REPLACE FUNCTION protect_published_training_version()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Versões de treinamento não podem ser apagadas fisicamente.';
  END IF;
  IF OLD.status IN ('PUBLICADO', 'OBSOLETO') THEN
    IF OLD.status = 'PUBLICADO' AND NEW.status = 'OBSOLETO'
       AND NEW.title = OLD.title
       AND NEW.summary = OLD.summary
       AND NEW.changelog = OLD.changelog THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Versão de treinamento já publicada/obsoleta é imutável. Crie uma nova versão.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_training_versions ON training_versions;
CREATE TRIGGER trg_protect_training_versions
  BEFORE UPDATE OR DELETE ON training_versions
  FOR EACH ROW EXECUTE FUNCTION protect_published_training_version();

CREATE TABLE IF NOT EXISTS training_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  training_version_id UUID NOT NULL REFERENCES training_versions(id),
  step_order INT NOT NULL,
  title VARCHAR(250) NOT NULL,
  content_html TEXT NOT NULL DEFAULT '',
  content_plain TEXT NOT NULL DEFAULT '',
  alert_box_text TEXT,
  alert_severity VARCHAR(20) CHECK (alert_severity IS NULL OR alert_severity IN ('INFO', 'ATENCAO', 'CRITICO')),
  video_url VARCHAR(500),
  image_attachment_id UUID REFERENCES attachments(id),
  image_highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_training_steps_version ON training_steps(training_version_id, step_order ASC);

CREATE TABLE IF NOT EXISTS training_quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  training_version_id UUID NOT NULL REFERENCES training_versions(id),
  question_order INT NOT NULL,
  question_text TEXT NOT NULL,
  options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_option_index INT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_training_quiz_version ON training_quiz_questions(training_version_id, question_order ASC);

-- Confirmação de Leitura ("Li e entendi") — Append-Only
CREATE TABLE IF NOT EXISTS training_acknowledgments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  training_version_id UUID NOT NULL REFERENCES training_versions(id),
  user_id UUID NOT NULL REFERENCES users(id),
  confirmed_read BOOLEAN NOT NULL DEFAULT true,
  quiz_score INT,
  quiz_passed BOOLEAN,
  ip_address VARCHAR(80) NOT NULL,
  user_agent TEXT NOT NULL,
  proof_hash CHAR(64) NOT NULL,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (training_version_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_training_ack_version ON training_acknowledgments(training_version_id);

DROP TRIGGER IF EXISTS trg_immutable_training_ack ON training_acknowledgments;
CREATE TRIGGER trg_immutable_training_ack
  BEFORE UPDATE OR DELETE ON training_acknowledgments
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

-- 4. Central de Notificações (Painel, Extensão e E-mail)
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  type VARCHAR(40) NOT NULL CHECK (type IN ('DUE_SOON', 'OVERDUE', 'ASSIGNED', 'COMMENTED', 'TRAINING_PUBLISHED')),
  title VARCHAR(250) NOT NULL,
  body TEXT NOT NULL,
  link_url VARCHAR(400),
  dedupe_key VARCHAR(200) UNIQUE,
  read_at TIMESTAMPTZ,
  emailed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

-- 5. Política de Retenção LGPD (com trava para registros sob auditoria)
CREATE TABLE IF NOT EXISTS retention_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_scope VARCHAR(50) NOT NULL UNIQUE,
  label VARCHAR(160) NOT NULL,
  retention_days INT NOT NULL CHECK (retention_days >= 30),
  auto_anonymize_enabled BOOLEAN NOT NULL DEFAULT false,
  block_under_audit_hold BOOLEAN NOT NULL DEFAULT true,
  updated_by_id UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

INSERT INTO retention_policies (entity_scope, label, retention_days, auto_anonymize_enabled, block_under_audit_hold)
VALUES
  ('DEMANDS_CLOSED', 'Demandas Concluídas ou Canceladas', 1825, false, true),
  ('DEMANDS_SOFT_DELETED', 'Demandas Excluídas Logicamente', 1825, false, true),
  ('AUDIT_LOGS', 'Trilha de Auditoria (Valor Probatório)', 3650, false, true),
  ('TRAINING_ACKS', 'Comprovantes de Leitura de Treinamentos', 1825, false, true)
ON CONFLICT (entity_scope) DO NOTHING;
