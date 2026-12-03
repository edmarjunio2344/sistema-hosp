import {
  DemandPriority,
  DemandRelationType,
  DemandStatus,
  OriginChannel,
  TrainingLevel,
  TrainingVersionStatus,
  UserRole,
} from './enums';

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrador',
  GESTOR: 'Coordenador',
  FUNCIONARIO: 'Colaborador',
  AUDITOR: 'Consulta / Qualidade (Leitura)',
};

export const PRIORITY_LABELS: Record<DemandPriority, string> = {
  BAIXA: 'Informativo',
  MEDIA: 'Normal',
  ALTA: 'Importante',
  CRITICA: 'Essencial',
};

export const STATUS_LABELS: Record<DemandStatus, string> = {
  ABERTA: 'Registrada',
  EM_ANDAMENTO: 'Em revisão',
  AGUARDANDO_TERCEIROS: 'Aguardando confirmação',
  CONCLUIDA: 'Em vigor',
  CANCELADA: 'Desativada',
};

export const CHANNEL_LABELS: Record<OriginChannel, string> = {
  EMAIL: 'E-mail',
  WHATSAPP: 'WhatsApp',
  REUNIAO: 'Reunião',
  PRESENCIAL: 'Presencial',
  CHAMADO: 'Sistema / Chamado',
};

export const RELATION_LABELS: Record<DemandRelationType, string> = {
  RELACIONADA: 'Relacionada a',
  BLOQUEIA: 'Impacta / Condiciona',
  DUPLICADA: 'Duplicada de',
  DERIVADA: 'Originada de',
};

export const TRAINING_LEVEL_LABELS: Record<TrainingLevel, string> = {
  BASICO: 'Básico',
  AVANCADO: 'Avançado',
};

export const TRAINING_STATUS_LABELS: Record<TrainingVersionStatus, string> = {
  RASCUNHO: 'Rascunho',
  EM_REVISAO: 'Em Revisão',
  PUBLICADO: 'Publicado',
  OBSOLETO: 'Obsoleto',
};
