-- ============================================================================
-- MIGRAÇÃO 003: CADASTRO OFICIAL DOS 19 SETORES DA OPERAÇÃO
-- ============================================================================

INSERT INTO departments (name, code, is_active) VALUES
  ('Equipamentos', 'EQP', true),
  ('Infraestrutura', 'INF', true),
  ('Suporte TI', 'STI', true),
  ('Departamento pessoal', 'DP', true),
  ('Recepção', 'REC', true),
  ('Autorização', 'AUT', true),
  ('Qualidade', 'QUA', true),
  ('Faturamento', 'FAT', true),
  ('Financeiro', 'FIN', true),
  ('Demonstrativo e glosas', 'GLO', true),
  ('Central de relacionamento com o cliente', 'CRC', true),
  ('Diagnóstico', 'DIA', true),
  ('Bloco cirúrgico', 'BLC', true),
  ('Orientação cirúrgica', 'ORC', true),
  ('Laudos', 'LAU', true),
  ('Farmácia', 'FAR', true),
  ('Lentes', 'LEN', true),
  ('Suprimentos', 'SUP', true),
  ('Credenciamento', 'CRE', true)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, is_active = true;
