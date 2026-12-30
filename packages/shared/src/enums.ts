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

// Módulo de Qualidade — Mapeamento de Processos, Fluxograma, Atividades e Riscos
export const PROCESS_STATUSES = ['RASCUNHO', 'EM_REVISAO', 'ATIVO', 'OBSOLETO'] as const;
export type ProcessStatus = (typeof PROCESS_STATUSES)[number];

export const FLOWCHART_NODE_TYPES = ['START', 'STEP', 'DECISION', 'DOCUMENT', 'END'] as const;
export type FlowchartNodeType = (typeof FLOWCHART_NODE_TYPES)[number];

export const PROCESS_ACTIVITY_STATUSES = [
  'MAPEADA',
  'EM_EXECUCAO',
  'EM_REVISAO',
  'CONCLUIDA',
  'BLOQUEADA',
] as const;
export type ProcessActivityStatus = (typeof PROCESS_ACTIVITY_STATUSES)[number];

export const ACTIVITY_RISK_CATEGORIES = [
  'OPERACIONAL',
  'CLINICO',
  'SEGURANCA_PACIENTE',
  'FINANCEIRO',
  'LEGAL_LGPD',
  'TECNOLOGICO',
] as const;
export type ActivityRiskCategory = (typeof ACTIVITY_RISK_CATEGORIES)[number];

export const ACTIVITY_RISK_STATUSES = [
  'IDENTIFICADO',
  'EM_MITIGACAO',
  'CONTROLADO',
  'ACEITO',
] as const;
export type ActivityRiskStatus = (typeof ACTIVITY_RISK_STATUSES)[number];

export const INDICATOR_POLARITIES = ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER'] as const;
export type IndicatorPolarity = (typeof INDICATOR_POLARITIES)[number];

export const INDICATOR_FREQUENCIES = [
  'DIARIA',
  'SEMANAL',
  'QUINZENAL',
  'MENSAL',
  'TRIMESTRAL',
  'SEMESTRAL',
  'ANUAL',
] as const;
export type IndicatorFrequency = (typeof INDICATOR_FREQUENCIES)[number];

export const PROCESS_DOC_TYPES = [
  'POP',
  'IT',
  'MANUAL',
  'POLITICA',
  'PROTOCOLO',
  'REGIMENTO',
  'CHECKLIST',
  'FORMULARIO',
  'OUTRO',
] as const;
export type ProcessDocType = (typeof PROCESS_DOC_TYPES)[number];

export const PROCESS_DOC_STATUSES = [
  'RASCUNHO',
  'EM_REVISAO',
  'VIGENTE',
  'OBSOLETO',
] as const;
export type ProcessDocStatus = (typeof PROCESS_DOC_STATUSES)[number];

// Módulo de Qualidade — Ouvidoria (Manifestações de Pacientes)
export const OMBUDSMAN_STAGES = [
  'REGISTRADA',
  'ENCAMINHADA_SETOR',
  'EM_ACAO',
  'AGUARDANDO_CONTATO_PACIENTE',
  'CONCLUIDA',
] as const;
export type OmbudsmanStage = (typeof OMBUDSMAN_STAGES)[number];

export const OMBUDSMAN_TYPES = [
  'RECLAMACAO',
  'ELOGIO',
  'SUGESTAO',
  'DENUNCIA',
  'SOLICITACAO',
] as const;
export type OmbudsmanType = (typeof OMBUDSMAN_TYPES)[number];

export const OMBUDSMAN_CHANNELS = [
  'PRESENCIAL',
  'TELEFONE',
  'WHATSAPP',
  'EMAIL',
  'URNA_PESQUISA',
  'REDES_SOCIAIS',
  'SITE',
] as const;
export type OmbudsmanChannel = (typeof OMBUDSMAN_CHANNELS)[number];

export const OMBUDSMAN_ACTION_TYPES = [
  'CORRETIVA',
  'PREVENTIVA',
  'TREINAMENTO',
  'RECONHECIMENTO',
  'MELHORIA_PROCESSO',
  'OUTRA',
] as const;
export type OmbudsmanActionType = (typeof OMBUDSMAN_ACTION_TYPES)[number];

export const OMBUDSMAN_CONTACT_CHANNELS = [
  'TELEFONE',
  'WHATSAPP',
  'EMAIL',
  'PRESENCIAL',
  'CARTA',
] as const;
export type OmbudsmanContactChannel = (typeof OMBUDSMAN_CONTACT_CHANNELS)[number];

export const OMBUDSMAN_CONTACT_STATUSES = [
  'REALIZADO_SUCESSO',
  'SEM_ATENDIMENTO',
  'RECADO_TERCEIROS',
  'NAO_DESEJOU_RETORNO',
] as const;
export type OmbudsmanContactStatus = (typeof OMBUDSMAN_CONTACT_STATUSES)[number];

export const OMBUDSMAN_SATISFACTIONS = [
  'SATISFEITO',
  'PARCIALMENTE_SATISFEITO',
  'INSATISFEITO',
  'NAO_INFORMADO',
] as const;
export type OmbudsmanSatisfaction = (typeof OMBUDSMAN_SATISFACTIONS)[number];

// Módulo de Planejamento Estratégico (SWOT + BSC + Planos de Ação)
export const STRATEGIC_PLAN_STATUSES = [
  'EM_ELABORACAO',
  'ATIVO',
  'EM_REVISAO',
  'CONCLUIDO',
  'ARQUIVADO',
] as const;
export type StrategicPlanStatus = (typeof STRATEGIC_PLAN_STATUSES)[number];

export const SWOT_QUADRANTS = [
  'STRENGTH',
  'WEAKNESS',
  'OPPORTUNITY',
  'THREAT',
] as const;
export type SwotQuadrant = (typeof SWOT_QUADRANTS)[number];

export const BSC_PERSPECTIVES = [
  'FINANCEIRA',
  'CLIENTES',
  'PROCESSOS_INTERNOS',
  'APRENDIZADO_CRESCIMENTO',
] as const;
export type BscPerspective = (typeof BSC_PERSPECTIVES)[number];

export const STRATEGIC_OBJECTIVE_STATUSES = [
  'NAO_INICIADO',
  'EM_ANDAMENTO',
  'EM_RISCO',
  'CONCLUIDO',
  'CANCELADO',
] as const;
export type StrategicObjectiveStatus = (typeof STRATEGIC_OBJECTIVE_STATUSES)[number];

export const STRATEGIC_ACTION_STATUSES = [
  'PENDENTE',
  'EM_ANDAMENTO',
  'CONCLUIDA',
  'ATRASADA',
  'CANCELADA',
] as const;
export type StrategicActionStatus = (typeof STRATEGIC_ACTION_STATUSES)[number];

export const STRATEGIC_ACTION_ORIGINS = [
  'PLANEJAMENTO_ESTRATEGICO',
  'MELHORIA_CONTINUA',
  'AUDITORIA',
  'PROJETO_SETORIAL',
  'REUNIAO_DIRETORIA',
  'OUTRO',
] as const;
export type StrategicActionOrigin = (typeof STRATEGIC_ACTION_ORIGINS)[number];

export const STRATEGIC_ACTION_EVENT_TYPES = [
  'CRIACAO',
  'CHECKIN',
  'STATUS_ALTERADO',
  'PROGRESSO_ALTERADO',
  'EDICAO',
] as const;
export type StrategicActionEventType = (typeof STRATEGIC_ACTION_EVENT_TYPES)[number];

// ============================================================================
// MÓDULO DE ACREDITAÇÃO (ONA, ISO, JCI, PRÉ-AUDITORIA E EVIDÊNCIAS)
// ============================================================================
export const ACCREDITATION_STANDARD_TYPES = [
  'ONA',
  'ISO_9001',
  'JCI',
  'PALC',
  'QMENTUM',
  'OUTRO',
] as const;
export type AccreditationStandardType = (typeof ACCREDITATION_STANDARD_TYPES)[number];

export const ACCREDITATION_MANUAL_STATUSES = [
  'EM_PREPARACAO',
  'EM_PRE_AUDITORIA',
  'ACREDITADO',
  'ARQUIVADO',
] as const;
export type AccreditationManualStatus = (typeof ACCREDITATION_MANUAL_STATUSES)[number];

export const ACCREDITATION_REQUIREMENT_LEVELS = [
  'NIVEL_1',
  'NIVEL_2',
  'NIVEL_3',
  'CORE',
  'GERAL',
] as const;
export type AccreditationRequirementLevel = (typeof ACCREDITATION_REQUIREMENT_LEVELS)[number];

export const ACCREDITATION_COMPLIANCE_STATUSES = [
  'NAO_AVALIADO',
  'CONFORME',
  'PARCIALMENTE_CONFORME',
  'NAO_CONFORME',
  'NAO_APLICAVEL',
] as const;
export type AccreditationComplianceStatus = (typeof ACCREDITATION_COMPLIANCE_STATUSES)[number];

export const ACCREDITATION_EVIDENCE_ENTITY_TYPES = [
  'PROCESS',
  'DOCUMENT',
  'INDICATOR',
  'RNC',
  'OMBUDSMAN',
  'STRATEGIC_PLAN',
  'ACTION_PLAN',
  'TRAINING',
  'DEMAND',
  'MEETING_MINUTE',
  'EXTERNAL_LINK',
] as const;
export type AccreditationEvidenceEntityType = (typeof ACCREDITATION_EVIDENCE_ENTITY_TYPES)[number];

export const MEETING_MINUTE_TYPES = [
  'COMISSAO',
  'DIRETORIA',
  'QUALIDADE',
  'SETORIAL',
  'PRE_AUDITORIA',
  'PLANEJAMENTO',
  'OUTRA',
] as const;
export type MeetingMinuteType = (typeof MEETING_MINUTE_TYPES)[number];

export const MEETING_MINUTE_STATUSES = [
  'RASCUNHO',
  'FINALIZADA',
  'APROVADA',
  'ARQUIVADA',
] as const;
export type MeetingMinuteStatus = (typeof MEETING_MINUTE_STATUSES)[number];

export const MEETING_LINK_ENTITY_TYPES = [
  'ACCREDITATION_REQUIREMENT',
  'STRATEGIC_PLAN',
  'ACTION_PLAN',
  'RNC',
  'PROCESS',
  'OMBUDSMAN',
  'DOCUMENT',
  'INDICATOR',
  'TRAINING',
  'DEMAND',
] as const;
export type MeetingLinkEntityType = (typeof MEETING_LINK_ENTITY_TYPES)[number];

export const ACCREDITATION_LOG_EVENT_TYPES = [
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
  'EVIDENCIA_REMOVIDA',
] as const;
export type AccreditationLogEventType = (typeof ACCREDITATION_LOG_EVENT_TYPES)[number];

// ============================================================================
// MÓDULO DE TAREFAS (DELEGAÇÃO, ACOMPANHAMENTO, RÉGUA DE COBRANÇA E VALIDAÇÃO)
// ============================================================================
export const TASK_PRIORITIES = ['BAIXA', 'MEDIA', 'ALTA', 'CRITICA'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = [
  'ABERTA',
  'EM_ANDAMENTO',
  'AGUARDANDO_VALIDACAO',
  'CONCLUIDA',
  'CANCELADA',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_UPDATE_EVENT_TYPES = [
  'CRIACAO',
  'ASSUMIDA',
  'COMENTARIO',
  'STATUS_ALTERADO',
  'PROGRESSO_ALTERADO',
  'ENTREGA',
  'VALIDACAO_APROVADA',
  'VALIDACAO_DEVOLVIDA',
  'REATRIBUICAO',
  'COBRANCA_AUTOMATICA',
] as const;
export type TaskUpdateEventType = (typeof TASK_UPDATE_EVENT_TYPES)[number];

export const TASK_RULER_STAGES = [
  'DELEGATED',
  'DUE_48H',
  'DUE_TODAY',
  'OVERDUE_1D',
  'OVERDUE_3D',
  'DELIVERED_VALIDATION',
] as const;
export type TaskRulerStage = (typeof TASK_RULER_STAGES)[number];
