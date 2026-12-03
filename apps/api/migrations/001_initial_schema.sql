-- ============================================================================
-- MIGRAÇÃO 001: ESQUEMA FUNDACIONAL, GATILHOS DE IMUTABILIDADE E ÍNDICES
-- ============================================================================

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS unaccent;
EXCEPTION WHEN OTHERS THEN
  CREATE OR REPLACE FUNCTION unaccent(text)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE STRICT PARALLEL SAFE
  AS $func$
    SELECT translate(
      $1,
      'áàâãäåāăąÁÀÂÃÄÅĀĂĄéèêëēĕėęěÉÈÊËĒĔĖĘĚíìîïĩīĭįİÍÌÎÏĨĪĬĮóòôõöøōŏőÓÒÔÕÖØŌŎŐúùûüũūŭůűųÚÙÛÜŨŪŬŮŰŲçćĉċčÇĆĈĊČñńņňÑŃŅŇýÿŷÝŸŶ',
      'aaaaaaaaaAAAAAAAAAeeeeeeeeeEEEEEEEEEiiiiiiiiiIIIIIIIIoooooooooOOOOOOOOOuuuuuuuuuuUUUUUUUUUUcccccCCCCCnnnnNNNNyyyYYY'
    );
  $func$;
END
$$;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(100) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- 1. Catálogos Corporativos
CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL UNIQUE,
  code VARCHAR(40) NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS systems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL UNIQUE,
  slug VARCHAR(80) NOT NULL UNIQUE,
  mapped_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  scope VARCHAR(20) NOT NULL DEFAULT 'BOTH' CHECK (scope IN ('DEMAND', 'TRAINING', 'BOTH')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (name, scope)
);

-- 2. Usuários e Sessões
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(180) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT,
  google_sub VARCHAR(255) UNIQUE,
  role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'GESTOR', 'FUNCIONARIO', 'AUDITOR')),
  department_id UUID REFERENCES departments(id),
  two_factor_enabled BOOLEAN NOT NULL DEFAULT false,
  two_factor_secret_enc TEXT,
  two_factor_recovery_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  token_hash CHAR(64) NOT NULL UNIQUE,
  ip_address VARCHAR(80),
  user_agent TEXT,
  origin_surface VARCHAR(20) NOT NULL DEFAULT 'WEB',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);

-- 3. Contadores Anuais Atômicos
CREATE TABLE IF NOT EXISTS demand_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

-- 4. Gestão de Demandas
CREATE TABLE IF NOT EXISTS demands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(25) NOT NULL UNIQUE,
  title VARCHAR(300) NOT NULL,
  description_html TEXT NOT NULL,
  description_plain TEXT NOT NULL,
  origin_evidence TEXT NOT NULL,
  origin_channel VARCHAR(30) NOT NULL CHECK (origin_channel IN ('EMAIL', 'WHATSAPP', 'REUNIAO', 'PRESENCIAL', 'CHAMADO')),
  priority VARCHAR(20) NOT NULL CHECK (priority IN ('BAIXA', 'MEDIA', 'ALTA', 'CRITICA')),
  status VARCHAR(30) NOT NULL DEFAULT 'ABERTA' CHECK (status IN ('ABERTA', 'EM_ANDAMENTO', 'AGUARDANDO_TERCEIROS', 'CONCLUIDA', 'CANCELADA')),
  requester_id UUID NOT NULL REFERENCES users(id),
  assignee_id UUID REFERENCES users(id),
  created_by_id UUID NOT NULL REFERENCES users(id),
  department_id UUID NOT NULL REFERENCES departments(id),
  system_id UUID REFERENCES systems(id),
  category_id UUID REFERENCES categories(id),
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  due_date TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  under_audit_hold BOOLEAN NOT NULL DEFAULT false,
  audit_hold_reason TEXT,
  deleted_at TIMESTAMPTZ,
  deleted_by_id UUID REFERENCES users(id),
  deletion_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chk_demands_soft_delete_reason CHECK (
    deleted_at IS NULL OR (
      deleted_by_id IS NOT NULL AND length(trim(coalesce(deletion_reason, ''))) >= 5
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_demands_status ON demands(status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_demands_department ON demands(department_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_demands_assignee ON demands(assignee_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_demands_requester ON demands(requester_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_demands_due_date ON demands(due_date) WHERE deleted_at IS NULL;

-- 5. Demandas Relacionadas (exclusão apenas lógica)
CREATE TABLE IF NOT EXISTS demand_relations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_demand_id UUID NOT NULL REFERENCES demands(id),
  target_demand_id UUID NOT NULL REFERENCES demands(id),
  relation_type VARCHAR(30) NOT NULL CHECK (relation_type IN ('RELACIONADA', 'BLOQUEIA', 'DUPLICADA', 'DERIVADA')),
  created_by_id UUID NOT NULL REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  deleted_by_id UUID REFERENCES users(id),
  deletion_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chk_demand_relations_not_self CHECK (source_demand_id <> target_demand_id)
);

CREATE INDEX IF NOT EXISTS idx_demand_relations_source ON demand_relations(source_demand_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_demand_relations_target ON demand_relations(target_demand_id) WHERE deleted_at IS NULL;

-- 6. Linha do Tempo de Comentários e Retificações (Append-Only)
CREATE TABLE IF NOT EXISTS demand_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  demand_id UUID NOT NULL REFERENCES demands(id),
  author_id UUID NOT NULL REFERENCES users(id),
  event_type VARCHAR(25) NOT NULL DEFAULT 'COMMENT' CHECK (event_type IN ('COMMENT', 'CORRECTION', 'STATUS_NOTE')),
  content_html TEXT NOT NULL,
  content_plain TEXT NOT NULL,
  corrects_comment_id UUID REFERENCES demand_comments(id),
  origin_surface VARCHAR(20) NOT NULL DEFAULT 'WEB' CHECK (origin_surface IN ('WEB', 'EXTENSION', 'SYSTEM')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_demand_comments_demand_id ON demand_comments(demand_id, created_at ASC);

-- 7. Anexos Imutáveis com Hash SHA-256 (Append-Only)
CREATE TABLE IF NOT EXISTS attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  demand_id UUID REFERENCES demands(id),
  comment_id UUID REFERENCES demand_comments(id),
  training_step_id UUID,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes BIGINT NOT NULL,
  storage_key VARCHAR(400) NOT NULL UNIQUE,
  sha256_hash CHAR(64) NOT NULL,
  replaces_attachment_id UUID REFERENCES attachments(id),
  annotations_json JSONB,
  uploaded_by_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_attachments_demand_id ON attachments(demand_id);

-- 8. Trilha de Auditoria Imutável com Encadeamento de Hashes (Hash Chain)
CREATE TABLE IF NOT EXISTS audit_logs (
  seq_id BIGINT PRIMARY KEY,
  id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  occurred_at TIMESTAMPTZ NOT NULL,
  actor_id UUID REFERENCES users(id),
  actor_email_snapshot VARCHAR(255) NOT NULL,
  actor_role_snapshot VARCHAR(30) NOT NULL,
  ip_address VARCHAR(80) NOT NULL,
  user_agent TEXT NOT NULL,
  origin_surface VARCHAR(20) NOT NULL DEFAULT 'WEB',
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  action VARCHAR(80) NOT NULL,
  previous_values JSONB,
  new_values JSONB,
  reason TEXT,
  prev_hash CHAR(64) NOT NULL,
  entry_hash CHAR(64) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id, seq_id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id, seq_id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_occurred_at ON audit_logs(occurred_at DESC);

-- ============================================================================
-- TRIGGERS DE VALOR PROBATÓRIO E BLOQUEIO DE EXCLUSÃO FÍSICA
-- ============================================================================

CREATE OR REPLACE FUNCTION reject_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Imutabilidade crítica violada na tabela %: registros são append-only e não admitem %.', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON audit_logs;
CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

DROP TRIGGER IF EXISTS trg_immutable_demand_comments ON demand_comments;
CREATE TRIGGER trg_immutable_demand_comments
  BEFORE UPDATE OR DELETE ON demand_comments
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

DROP TRIGGER IF EXISTS trg_immutable_attachments ON attachments;
CREATE TRIGGER trg_immutable_attachments
  BEFORE UPDATE OR DELETE ON attachments
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

CREATE OR REPLACE FUNCTION reject_physical_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Exclusão física proibida na tabela %: utilize exclusão lógica (soft delete) com justificativa.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_no_physical_delete_demands ON demands;
CREATE TRIGGER trg_no_physical_delete_demands
  BEFORE DELETE ON demands
  FOR EACH ROW EXECUTE FUNCTION reject_physical_delete();

DROP TRIGGER IF EXISTS trg_no_physical_delete_demand_relations ON demand_relations;
CREATE TRIGGER trg_no_physical_delete_demand_relations
  BEFORE DELETE ON demand_relations
  FOR EACH ROW EXECUTE FUNCTION reject_physical_delete();

DROP TRIGGER IF EXISTS trg_no_physical_delete_users ON users;
CREATE TRIGGER trg_no_physical_delete_users
  BEFORE DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION reject_physical_delete();
