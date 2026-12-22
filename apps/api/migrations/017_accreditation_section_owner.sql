-- ============================================================================
-- MIGRAÇÃO 017: RESPONSÁVEL ATRIBUÍDO À SEÇÃO DE ACREDITAÇÃO (NÃO AO REQUISITO)
-- ============================================================================

ALTER TABLE accreditation_sections
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_accreditation_sections_owner
  ON accreditation_sections(owner_user_id);

-- Preserva eventual responsável já atribuído a requisitos migrando-o para a respectiva seção
UPDATE accreditation_sections s
SET owner_user_id = sub.owner_user_id
FROM (
  SELECT DISTINCT ON (r.section_id)
    r.section_id,
    r.owner_user_id
  FROM accreditation_requirements r
  WHERE r.section_id IS NOT NULL
    AND r.owner_user_id IS NOT NULL
  ORDER BY r.section_id, r.updated_at DESC
) sub
WHERE s.id = sub.section_id
  AND s.owner_user_id IS NULL;
