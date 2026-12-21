import {
  ActivityRiskCategory,
  ActivityRiskStatus,
  BscPerspective,
  DemandPriority,
  DemandRelationType,
  DemandStatus,
  FlowchartNodeType,
  IndicatorFrequency,
  IndicatorPolarity,
  NcActionStatus,
  NcClassification,
  NcEffectivenessResult,
  NcRiskLevel,
  NcRootCauseMethod,
  NcStage,
  OmbudsmanActionType,
  OmbudsmanChannel,
  OmbudsmanContactChannel,
  OmbudsmanContactStatus,
  OmbudsmanSatisfaction,
  OmbudsmanStage,
  OmbudsmanType,
  OriginChannel,
  ProcessActivityStatus,
  ProcessDocStatus,
  ProcessDocType,
  ProcessStatus,
  StrategicActionEventType,
  StrategicActionOrigin,
  StrategicActionStatus,
  StrategicObjectiveStatus,
  StrategicPlanStatus,
  SwotQuadrant,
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

export const NC_STAGE_LABELS: Record<NcStage, string> = {
  TRIAGEM_QUALIDADE: 'Triagem da Qualidade',
  AGUARDANDO_ANALISE_SETOR: 'Análise do Setor',
  AGUARDANDO_VALIDACAO_QUALIDADE: 'Validação da Qualidade',
  DEVOLVIDA_AJUSTE: 'Devolvida p/ Ajuste',
  EM_EXECUCAO: 'Em Execução',
  VERIFICACAO_EFICACIA: 'Verificação de Eficácia',
  ENCERRADA: 'Encerrada',
};

export const NC_CLASSIFICATION_LABELS: Record<NcClassification, string> = {
  NAO_CONFORMIDADE: 'Não Conformidade',
  EVENTO_ADVERSO: 'Evento Adverso',
  QUASE_ERRO: 'Quase Erro (Near Miss)',
  SUGESTAO_MELHORIA: 'Sugestão de Melhoria',
  DUVIDA_PROCESSO: 'Dúvida de Processo',
};

export const NC_RISK_LABELS: Record<NcRiskLevel, string> = {
  BAIXO: 'Baixo',
  MODERADO: 'Moderado',
  ALTO: 'Alto',
  CRITICO: 'Crítico',
};

export const NC_ROOT_CAUSE_METHOD_LABELS: Record<NcRootCauseMethod, string> = {
  CINCO_PORQUES: '5 Porquês',
  ISHIKAWA: 'Diagrama de Ishikawa (6M)',
  OUTRO: 'Análise Livre',
};

export const NC_ACTION_STATUS_LABELS: Record<NcActionStatus, string> = {
  PENDENTE: 'Pendente',
  EM_ANDAMENTO: 'Em Andamento',
  CONCLUIDA: 'Concluída',
};

export const NC_EFFECTIVENESS_LABELS: Record<NcEffectivenessResult, string> = {
  EFICAZ: 'Eficaz (Encerrada)',
  INEFICAZ: 'Ineficaz (Reaberta)',
};

export const PROCESS_STATUS_LABELS: Record<ProcessStatus, string> = {
  RASCUNHO: 'Rascunho',
  EM_REVISAO: 'Em Revisão',
  ATIVO: 'Ativo / Vigente',
  OBSOLETO: 'Obsoleto',
};

export const FLOWCHART_NODE_TYPE_LABELS: Record<FlowchartNodeType, string> = {
  START: 'Início',
  STEP: 'Etapa / Atividade',
  DECISION: 'Decisão',
  DOCUMENT: 'Documento / Registro',
  END: 'Fim',
};

export const PROCESS_ACTIVITY_STATUS_LABELS: Record<ProcessActivityStatus, string> = {
  MAPEADA: 'Mapeada',
  EM_EXECUCAO: 'Em Execução',
  EM_REVISAO: 'Em Revisão',
  CONCLUIDA: 'Concluída',
  BLOQUEADA: 'Bloqueada',
};

export const ACTIVITY_RISK_CATEGORY_LABELS: Record<ActivityRiskCategory, string> = {
  OPERACIONAL: 'Operacional',
  CLINICO: 'Clínico / Assistencial',
  SEGURANCA_PACIENTE: 'Segurança do Paciente',
  FINANCEIRO: 'Financeiro / Glosa',
  LEGAL_LGPD: 'Legal / LGPD',
  TECNOLOGICO: 'Tecnológico / TI',
};

export const ACTIVITY_RISK_STATUS_LABELS: Record<ActivityRiskStatus, string> = {
  IDENTIFICADO: 'Identificado',
  EM_MITIGACAO: 'Em Mitigação',
  CONTROLADO: 'Controlado',
  ACEITO: 'Aceito',
};

export const RISK_PROBABILITY_LABELS: Record<number, string> = {
  1: '1 - Rara',
  2: '2 - Improvável',
  3: '3 - Possível',
  4: '4 - Provável',
  5: '5 - Quase Certa',
};

export const RISK_IMPACT_LABELS: Record<number, string> = {
  1: '1 - Insignificante',
  2: '2 - Menor',
  3: '3 - Moderado',
  4: '4 - Maior',
  5: '5 - Catastrófico',
};

export const INDICATOR_POLARITY_LABELS: Record<IndicatorPolarity, string> = {
  HIGHER_IS_BETTER: 'Quanto maior, melhor (≥ meta)',
  LOWER_IS_BETTER: 'Quanto menor, melhor (≤ meta)',
};

export const INDICATOR_FREQUENCY_LABELS: Record<IndicatorFrequency, string> = {
  DIARIA: 'Diária',
  SEMANAL: 'Semanal',
  QUINZENAL: 'Quinzenal',
  MENSAL: 'Mensal',
  TRIMESTRAL: 'Trimestral',
  SEMESTRAL: 'Semestral',
  ANUAL: 'Anual',
};

export const PROCESS_DOC_TYPE_LABELS: Record<ProcessDocType, string> = {
  POP: 'POP (Procedimento Operacional Padrão)',
  IT: 'IT (Instrução de Trabalho)',
  MANUAL: 'Manual (ex.: Manual de Conduta / Qualidade)',
  POLITICA: 'Política / Norma',
  PROTOCOLO: 'Protocolo Clínico / Assistencial',
  REGIMENTO: 'Regimento / Regulamento',
  CHECKLIST: 'Checklist',
  FORMULARIO: 'Formulário / Registro',
  OUTRO: 'Outro Documento',
};

export const PROCESS_DOC_STATUS_LABELS: Record<ProcessDocStatus, string> = {
  RASCUNHO: 'Rascunho',
  EM_REVISAO: 'Em Revisão',
  VIGENTE: 'Vigente',
  OBSOLETO: 'Obsoleto',
};

export const OMBUDSMAN_STAGE_LABELS: Record<OmbudsmanStage, string> = {
  REGISTRADA: 'Registrada (Qualidade)',
  ENCAMINHADA_SETOR: 'Em Análise do Setor',
  EM_ACAO: 'Ações em Execução',
  AGUARDANDO_CONTATO_PACIENTE: 'Aguardando Contato c/ Paciente',
  CONCLUIDA: 'Concluída',
};

export const OMBUDSMAN_TYPE_LABELS: Record<OmbudsmanType, string> = {
  RECLAMACAO: 'Reclamação',
  ELOGIO: 'Elogio',
  SUGESTAO: 'Sugestão',
  DENUNCIA: 'Denúncia',
  SOLICITACAO: 'Dúvida / Solicitação',
};

export const OMBUDSMAN_CHANNEL_LABELS: Record<OmbudsmanChannel, string> = {
  PRESENCIAL: 'Presencial',
  TELEFONE: 'Telefone',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  URNA_PESQUISA: 'Urna / Pesquisa de Satisfação',
  REDES_SOCIAIS: 'Redes Sociais / Google',
  SITE: 'Site / Formulário',
};

export const OMBUDSMAN_ACTION_TYPE_LABELS: Record<OmbudsmanActionType, string> = {
  CORRETIVA: 'Ação Corretiva',
  PREVENTIVA: 'Ação Preventiva',
  TREINAMENTO: 'Orientação / Treinamento',
  RECONHECIMENTO: 'Reconhecimento / Feedback Positivo',
  MELHORIA_PROCESSO: 'Melhoria de Processo',
  OUTRA: 'Outra Ação',
};

export const OMBUDSMAN_CONTACT_CHANNEL_LABELS: Record<OmbudsmanContactChannel, string> = {
  TELEFONE: 'Ligação Telefônica',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  PRESENCIAL: 'Atendimento Presencial',
  CARTA: 'Carta / Correspondência',
};

export const OMBUDSMAN_CONTACT_STATUS_LABELS: Record<OmbudsmanContactStatus, string> = {
  REALIZADO_SUCESSO: 'Contato realizado com sucesso',
  SEM_ATENDIMENTO: 'Tentativa sem atendimento',
  RECADO_TERCEIROS: 'Recado deixado com familiar/terceiro',
  NAO_DESEJOU_RETORNO: 'Paciente informou não desejar retorno',
};

export const OMBUDSMAN_SATISFACTION_LABELS: Record<OmbudsmanSatisfaction, string> = {
  SATISFEITO: 'Satisfeito',
  PARCIALMENTE_SATISFEITO: 'Parcialmente Satisfeito',
  INSATISFEITO: 'Insatisfeito',
  NAO_INFORMADO: 'Não informado',
};

export const STRATEGIC_PLAN_STATUS_LABELS: Record<StrategicPlanStatus, string> = {
  EM_ELABORACAO: 'Em Elaboração',
  ATIVO: 'Ativo / Vigente',
  EM_REVISAO: 'Em Revisão',
  CONCLUIDO: 'Concluído',
  ARQUIVADO: 'Arquivado',
};

export const SWOT_QUADRANT_LABELS: Record<SwotQuadrant, string> = {
  STRENGTH: 'Forças (Strengths)',
  WEAKNESS: 'Fraquezas (Weaknesses)',
  OPPORTUNITY: 'Oportunidades (Opportunities)',
  THREAT: 'Ameaças (Threats)',
};

export const BSC_PERSPECTIVE_LABELS: Record<BscPerspective, string> = {
  FINANCEIRA: 'Financeira',
  CLIENTES: 'Clientes / Pacientes',
  PROCESSOS_INTERNOS: 'Processos Internos',
  APRENDIZADO_CRESCIMENTO: 'Aprendizado e Crescimento',
};

export const STRATEGIC_OBJECTIVE_STATUS_LABELS: Record<StrategicObjectiveStatus, string> = {
  NAO_INICIADO: 'Não Iniciado',
  EM_ANDAMENTO: 'Em Andamento',
  EM_RISCO: 'Em Risco / Atenção',
  CONCLUIDO: 'Concluído',
  CANCELADO: 'Cancelado',
};

export const STRATEGIC_ACTION_STATUS_LABELS: Record<StrategicActionStatus, string> = {
  PENDENTE: 'Pendente',
  EM_ANDAMENTO: 'Em Andamento',
  CONCLUIDA: 'Concluída',
  ATRASADA: 'Atrasada',
  CANCELADA: 'Cancelada',
};

export const STRATEGIC_ACTION_ORIGIN_LABELS: Record<StrategicActionOrigin, string> = {
  PLANEJAMENTO_ESTRATEGICO: 'Planejamento Estratégico',
  MELHORIA_CONTINUA: 'Melhoria Contínua',
  AUDITORIA: 'Auditoria / Acreditação',
  PROJETO_SETORIAL: 'Projeto Setorial',
  REUNIAO_DIRETORIA: 'Reunião de Diretoria',
  OUTRO: 'Outra Origem',
};

export const STRATEGIC_ACTION_EVENT_LABELS: Record<StrategicActionEventType, string> = {
  CRIACAO: 'Criação',
  CHECKIN: 'Acompanhamento',
  STATUS_ALTERADO: 'Mudança de Status',
  PROGRESSO_ALTERADO: 'Atualização de Progresso',
  EDICAO: 'Edição de Dados',
};
