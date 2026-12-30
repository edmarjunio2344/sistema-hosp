-- ============================================================================
-- MIGRAÇÃO 019: MÓDULO DE TAREFAS + RÉGUA AUTOMÁTICA DE COBRANÇA + RESUMO 7H
-- ============================================================================

CREATE TABLE IF NOT EXISTS task_counters (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) NOT NULL UNIQUE,
  title VARCHAR(250) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority VARCHAR(20) NOT NULL DEFAULT 'MEDIA' CHECK (
    priority IN ('BAIXA', 'MEDIA', 'ALTA', 'CRITICA')
  ),
  status VARCHAR(30) NOT NULL DEFAULT 'ABERTA' CHECK (
    status IN ('ABERTA', 'EM_ANDAMENTO', 'AGUARDANDO_VALIDACAO', 'CONCLUIDA', 'CANCELADA')
  ),
  progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  requester_id UUID NOT NULL REFERENCES users(id),
  assignee_id UUID NOT NULL REFERENCES users(id),
  superior_manager_id UUID REFERENCES users(id) ON DELETE SET NULL,
  due_date TIMESTAMPTZ NOT NULL,
  delivered_at TIMESTAMPTZ,
  delivery_notes TEXT,
  validated_at TIMESTAMPTZ,
  validated_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  validation_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_requester ON tasks(requester_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_department ON tasks(department_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date) WHERE status IN ('ABERTA', 'EM_ANDAMENTO');
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, created_at DESC);

CREATE TABLE IF NOT EXISTS task_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL CHECK (
    event_type IN (
      'CRIACAO',
      'COMENTARIO',
      'STATUS_ALTERADO',
      'PROGRESSO_ALTERADO',
      'ENTREGA',
      'VALIDACAO_APROVADA',
      'VALIDACAO_DEVOLVIDA',
      'REATRIBUICAO',
      'COBRANCA_AUTOMATICA'
    )
  ),
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  author_name VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  previous_status VARCHAR(30),
  new_status VARCHAR(30),
  progress_percent INT,
  ruler_stage VARCHAR(40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_task_updates_task ON task_updates(task_id, created_at DESC);

-- Expansão da constraint de tipos de notificação para suportar a régua de cobrança e o resumo diário
ALTER TABLE notifications
  DROP CONSTRAINT IF EXISTS notifications_type_check;

ALTER TABLE notifications
  ADD CONSTRAINT notifications_type_check CHECK (
    type IN (
      'DUE_SOON',
      'OVERDUE',
      'ASSIGNED',
      'COMMENTED',
      'TRAINING_PUBLISHED',
      'TASK_DELEGATED',
      'TASK_DUE_48H',
      'TASK_DUE_TODAY',
      'TASK_OVERDUE_1D',
      'TASK_OVERDUE_3D',
      'TASK_VALIDATION_REQUESTED',
      'TASK_DAILY_DIGEST'
    )
  );
