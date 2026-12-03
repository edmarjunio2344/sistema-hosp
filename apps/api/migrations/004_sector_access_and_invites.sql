-- Fase 6: Acesso granular por setor por usuário + Links de convite para colaboradores

CREATE TABLE IF NOT EXISTS user_department_access (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  granted_by_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, department_id)
);

CREATE INDEX IF NOT EXISTS idx_user_dept_access_user ON user_department_access (user_id);

CREATE TABLE IF NOT EXISTS user_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token VARCHAR(128) NOT NULL UNIQUE,
  department_id UUID NOT NULL REFERENCES departments(id),
  role VARCHAR(30) NOT NULL DEFAULT 'FUNCIONARIO',
  created_by_id UUID NOT NULL REFERENCES users(id),
  email_hint VARCHAR(255),
  max_uses INTEGER NOT NULL DEFAULT 10,
  uses_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_user_invites_token ON user_invites (token);
