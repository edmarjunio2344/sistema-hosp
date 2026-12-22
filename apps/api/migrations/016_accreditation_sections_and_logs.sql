-- ============================================================================
-- MIGRAÇÃO 016: SEÇÕES DE ACREDITAÇÃO + LOGS E LINHA DO TEMPO POR SEÇÃO
-- ============================================================================

CREATE TABLE IF NOT EXISTS accreditation_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  manual_id UUID NOT NULL REFERENCES accreditation_manuals(id) ON DELETE CASCADE,
  code VARCHAR(40),
  title VARCHAR(250) NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  created_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_accreditation_sections_manual
  ON accreditation_sections(manual_id, sort_order ASC, created_at ASC);

ALTER TABLE accreditation_requirements
  ADD COLUMN IF NOT EXISTS section_id UUID REFERENCES accreditation_sections(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_accreditation_reqs_section
  ON accreditation_requirements(section_id);

-- Migra automaticamente eventuais section_name já preenchidos para accreditation_sections
INSERT INTO accreditation_sections (manual_id, title, sort_order)
SELECT DISTINCT r.manual_id, trim(r.section_name), 0
FROM accreditation_requirements r
WHERE r.section_name IS NOT NULL
  AND length(trim(r.section_name)) > 0
  AND NOT EXISTS (
    SELECT 1
    FROM accreditation_sections s
    WHERE s.manual_id = r.manual_id
      AND LOWER(s.title) = LOWER(trim(r.section_name))
  );

UPDATE accreditation_requirements r
SET section_id = s.id
FROM accreditation_sections s
WHERE r.section_id IS NULL
  AND r.section_name IS NOT NULL
  AND s.manual_id = r.manual_id
  AND LOWER(s.title) = LOWER(trim(r.section_name));

-- Tabela completa de logs / linha do tempo de atualizações da acreditação (global e por seção)
CREATE TABLE IF NOT EXISTS accreditation_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  manual_id UUID NOT NULL REFERENCES accreditation_manuals(id) ON DELETE CASCADE,
  section_id UUID REFERENCES accreditation_sections(id) ON DELETE SET NULL,
  section_title_snapshot VARCHAR(250),
  requirement_id UUID REFERENCES accreditation_requirements(id) ON DELETE SET NULL,
  requirement_code_snapshot VARCHAR(60),
  requirement_title_snapshot VARCHAR(300),
  event_type VARCHAR(50) NOT NULL CHECK (
    event_type IN (
      'MANUAL_CRIADO',
      'MANUAL_EDITADO',
      'SECAO_CRIADA',
      'SECAO_EDITADA',
      'SECAO_EXCLUIDA',
      'REQUISITO_CRIADO',
      'REQUISITO_EDITADO',
      'REQUISITO_EXCLUIDO',
      'PRE_AUDITORIA_AVALIADA',
      'EVIDENCIA_VINCULADA',
      'EVIDENCIA_REMOVIDA'
    )
  ),
  summary TEXT NOT NULL,
  changes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name_snapshot VARCHAR(180),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_accreditation_logs_manual
  ON accreditation_activity_logs(manual_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_accreditation_logs_section
  ON accreditation_activity_logs(section_id, created_at DESC);

-- Backfill de logs iniciais para manuais, seções e requisitos já existentes
INSERT INTO accreditation_activity_logs (
  manual_id, event_type, summary, actor_id, actor_name_snapshot, created_at
)
SELECT
  m.id,
  'MANUAL_CRIADO',
  'Manual de acreditação ' || m.code || ' criado.',
  m.created_by_id,
  u.name,
  m.created_at
FROM accreditation_manuals m
LEFT JOIN users u ON u.id = m.created_by_id
WHERE NOT EXISTS (
  SELECT 1 FROM accreditation_activity_logs l
  WHERE l.manual_id = m.id AND l.event_type = 'MANUAL_CRIADO'
);

INSERT INTO accreditation_activity_logs (
  manual_id, section_id, section_title_snapshot, event_type, summary, actor_id, actor_name_snapshot, created_at
)
SELECT
  s.manual_id,
  s.id,
  s.title,
  'SECAO_CRIADA',
  'Seção "' || s.title || '" criada.',
  s.created_by_id,
  u.name,
  s.created_at
FROM accreditation_sections s
LEFT JOIN users u ON u.id = s.created_by_id
WHERE NOT EXISTS (
  SELECT 1 FROM accreditation_activity_logs l
  WHERE l.section_id = s.id AND l.event_type = 'SECAO_CRIADA'
);

INSERT INTO accreditation_activity_logs (
  manual_id, section_id, section_title_snapshot, requirement_id, requirement_code_snapshot, requirement_title_snapshot,
  event_type, summary, created_at
)
SELECT
  r.manual_id,
  r.section_id,
  COALESCE(s.title, r.section_name),
  r.id,
  r.code,
  r.title,
  'REQUISITO_CRIADO',
  'Requisito ' || r.code || ' cadastrado: "' || r.title || '".',
  r.created_at
FROM accreditation_requirements r
LEFT JOIN accreditation_sections s ON s.id = r.section_id
WHERE NOT EXISTS (
  SELECT 1 FROM accreditation_activity_logs l
  WHERE l.requirement_id = r.id AND l.event_type = 'REQUISITO_CRIADO'
);
