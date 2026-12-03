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
