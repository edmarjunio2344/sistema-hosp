-- ============================================================================
-- MIGRAÇÃO 020: TAREFAS POR SETOR VS USUÁRIO ESPECÍFICO + USUÁRIO TRATADOR
-- ============================================================================

-- Permite tarefas destinadas a um setor inteiro (assignee_id NULL)
ALTER TABLE tasks
  ALTER COLUMN assignee_id DROP NOT NULL;

-- Usuário que assumiu / está tratando a tarefa
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS handled_by_id UUID REFERENCES users(id) ON DELETE SET NULL;

-- Preenche handled_by_id nas tarefas já existentes direcionadas a usuário específico
UPDATE tasks
SET handled_by_id = assignee_id
WHERE handled_by_id IS NULL AND assignee_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_handled_by ON tasks(handled_by_id);

-- Adiciona tipo de evento 'ASSUMIDA' no histórico da tarefa
ALTER TABLE task_updates
  DROP CONSTRAINT IF EXISTS task_updates_event_type_check;

ALTER TABLE task_updates
  ADD CONSTRAINT task_updates_event_type_check CHECK (
    event_type IN (
      'CRIACAO',
      'ASSUMIDA',
      'COMENTARIO',
      'STATUS_ALTERADO',
      'PROGRESSO_ALTERADO',
      'ENTREGA',
      'VALIDACAO_APROVADA',
      'VALIDACAO_DEVOLVIDA',
      'REATRIBUICAO',
      'COBRANCA_AUTOMATICA'
    )
  );
