export const USER_ROLES = ['ADMIN', 'GESTOR', 'FUNCIONARIO', 'AUDITOR'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DEMAND_PRIORITIES = ['BAIXA', 'MEDIA', 'ALTA', 'CRITICA'] as const;
export type DemandPriority = (typeof DEMAND_PRIORITIES)[number];

export const DEMAND_STATUSES = [
  'ABERTA',
  'EM_ANDAMENTO',
  'AGUARDANDO_TERCEIROS',
  'CONCLUIDA',
  'CANCELADA',
] as const;
export type DemandStatus = (typeof DEMAND_STATUSES)[number];

export const ORIGIN_CHANNELS = [
  'EMAIL',
  'WHATSAPP',
  'REUNIAO',
  'PRESENCIAL',
  'CHAMADO',
] as const;
export type OriginChannel = (typeof ORIGIN_CHANNELS)[number];

export const DEMAND_RELATION_TYPES = [
  'RELACIONADA',
  'BLOQUEIA',
  'DUPLICADA',
  'DERIVADA',
] as const;
export type DemandRelationType = (typeof DEMAND_RELATION_TYPES)[number];

export const COMMENT_EVENT_TYPES = ['COMMENT', 'CORRECTION', 'STATUS_NOTE'] as const;
export type CommentEventType = (typeof COMMENT_EVENT_TYPES)[number];

export const ORIGIN_SURFACES = ['WEB', 'EXTENSION', 'SYSTEM'] as const;
export type OriginSurface = (typeof ORIGIN_SURFACES)[number];

export const CATEGORY_SCOPES = ['DEMAND', 'TRAINING', 'BOTH'] as const;
export type CategoryScope = (typeof CATEGORY_SCOPES)[number];

export const TRAINING_LEVELS = ['BASICO', 'AVANCADO'] as const;
export type TrainingLevel = (typeof TRAINING_LEVELS)[number];

export const TRAINING_VERSION_STATUSES = [
  'RASCUNHO',
  'EM_REVISAO',
  'PUBLICADO',
  'OBSOLETO',
] as const;
export type TrainingVersionStatus = (typeof TRAINING_VERSION_STATUSES)[number];

// Módulo de Qualidade / Não Conformidades (RNC)
export const NC_STAGES = [
  'TRIAGEM_QUALIDADE',
  'AGUARDANDO_ANALISE_SETOR',
  'AGUARDANDO_VALIDACAO_QUALIDADE',
  'DEVOLVIDA_AJUSTE',
  'EM_EXECUCAO',
  'VERIFICACAO_EFICACIA',
  'ENCERRADA',
] as const;
export type NcStage = (typeof NC_STAGES)[number];

export const NC_CLASSIFICATIONS = [
  'NAO_CONFORMIDADE',
  'EVENTO_ADVERSO',
  'QUASE_ERRO',
  'SUGESTAO_MELHORIA',
  'DUVIDA_PROCESSO',
] as const;
export type NcClassification = (typeof NC_CLASSIFICATIONS)[number];

export const NC_RISK_LEVELS = ['BAIXO', 'MODERADO', 'ALTO', 'CRITICO'] as const;
export type NcRiskLevel = (typeof NC_RISK_LEVELS)[number];

export const NC_ROOT_CAUSE_METHODS = ['CINCO_PORQUES', 'ISHIKAWA', 'OUTRO'] as const;
export type NcRootCauseMethod = (typeof NC_ROOT_CAUSE_METHODS)[number];

export const NC_ACTION_STATUSES = ['PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDA'] as const;
export type NcActionStatus = (typeof NC_ACTION_STATUSES)[number];

export const NC_EFFECTIVENESS_RESULTS = ['EFICAZ', 'INEFICAZ'] as const;
export type NcEffectivenessResult = (typeof NC_EFFECTIVENESS_RESULTS)[number];
