-- ============================================================================
-- MIGRAÇÃO 010: GESTÃO COMPLETA DE DOCUMENTOS DA QUALIDADE (LISTA MESTRA)
-- Unifica documentos institucionais/setoriais e documentos vinculados a processos
-- ============================================================================

ALTER TABLE quality_process_documents
  ALTER COLUMN process_id DROP NOT NULL;

ALTER TABLE quality_process_documents
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id),
  ADD COLUMN IF NOT EXISTS applies_to_all_departments BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_cycle_months INT;

-- Amplia a constraint de tipos de documento para incluir Manual, Protocolo e Regimento
ALTER TABLE quality_process_documents
  DROP CONSTRAINT IF EXISTS quality_process_documents_doc_type_check;

ALTER TABLE quality_process_documents
  ADD CONSTRAINT quality_process_documents_doc_type_check CHECK (
    doc_type IN (
      'POP',
      'IT',
      'MANUAL',
      'POLITICA',
      'PROTOCOLO',
      'REGIMENTO',
      'CHECKLIST',
      'FORMULARIO',
      'OUTRO'
    )
  );

-- Preenche department_id nos documentos já anexados a processos existentes
UPDATE quality_process_documents d
SET department_id = p.department_id
FROM quality_processes p
WHERE d.process_id = p.id
  AND d.department_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_quality_docs_department ON quality_process_documents(department_id);
CREATE INDEX IF NOT EXISTS idx_quality_docs_all_depts ON quality_process_documents(applies_to_all_departments);
CREATE INDEX IF NOT EXISTS idx_quality_docs_review_due ON quality_process_documents(review_due_date);
CREATE INDEX IF NOT EXISTS idx_quality_docs_type ON quality_process_documents(doc_type);
