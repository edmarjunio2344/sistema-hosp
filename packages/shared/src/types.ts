import {
  AccreditationComplianceStatus,
  AccreditationEvidenceEntityType,
  AccreditationLogEventType,
  AccreditationManualStatus,
  AccreditationRequirementLevel,
  AccreditationStandardType,
  ActivityRiskCategory,
  ActivityRiskStatus,
  BscPerspective,
  CategoryScope,
  CommentEventType,
  DemandPriority,
  DemandRelationType,
  DemandStatus,
  FlowchartNodeType,
  IndicatorFrequency,
  IndicatorPolarity,
  MeetingLinkEntityType,
  MeetingMinuteStatus,
  MeetingMinuteType,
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
  OriginSurface,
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
  TaskPriority,
  TaskRulerStage,
  TaskStatus,
  TaskUpdateEventType,
  TrainingLevel,
  TrainingVersionStatus,
  UserRole,
} from './enums';

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentId: string | null;
  departmentName?: string | null;
  allowedDepartmentIds?: string[];
  allowedDepartmentNames?: string[];
  twoFactorEnabled: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface UserInviteDto {
  id: string;
  token: string;
  departmentId: string;
  departmentName: string;
  role: UserRole;
  createdByName: string;
  emailHint: string | null;
  maxUses: number;
  usesCount: number;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface DepartmentDto {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
}

export interface SystemDto {
  id: string;
  name: string;
  slug: string;
  mappedDomains: string[];
  description: string | null;
  isActive: boolean;
}

export interface CategoryDto {
  id: string;
  name: string;
  scope: CategoryScope;
  isActive: boolean;
}

export interface DemandRelationDto {
  id: string;
  relationType: DemandRelationType;
  direction: 'OUTGOING' | 'INCOMING';
  relatedDemandId: string;
  relatedDemandCode: string;
  relatedDemandTitle: string;
  relatedDemandStatus: DemandStatus;
  createdAt: string;
}

export interface DemandCommentDto {
  id: string;
  demandId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  eventType: CommentEventType;
  contentHtml: string;
  contentPlain: string;
  correctsCommentId: string | null;
  correctedByIds: string[];
  originSurface: OriginSurface;
  createdAt: string;
}

export interface AttachmentDto {
  id: string;
  demandId: string | null;
  commentId: string | null;
  trainingStepId: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  replacesAttachmentId: string | null;
  uploadedById: string;
  uploadedByName: string;
  createdAt: string;
}

export interface DemandSummaryDto {
  id: string;
  code: string;
  title: string;
  priority: DemandPriority;
  status: DemandStatus;
  originChannel: OriginChannel;
  originEvidence: string;
  requesterId: string;
  requesterName: string;
  assigneeId: string | null;
  assigneeName: string | null;
  departmentId: string;
  departmentName: string;
  systemId: string | null;
  systemName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  tags: string[];
  requestedAt: string;
  dueDate: string | null;
  completedAt: string | null;
  underAuditHold: boolean;
  deletedAt: string | null;
  deletionReason: string | null;
  commentsCount: number;
  attachmentsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DemandDetailDto extends DemandSummaryDto {
  descriptionHtml: string;
  descriptionPlain: string;
  createdById: string;
  createdByName: string;
  deletedByName: string | null;
  comments: DemandCommentDto[];
  attachments: AttachmentDto[];
  relations: DemandRelationDto[];
}

export interface AuditLogDto {
  seqId: number;
  id: string;
  occurredAt: string;
  actorId: string | null;
  actorName: string | null;
  actorEmailSnapshot: string;
  actorRoleSnapshot: string;
  ipAddress: string;
  userAgent: string;
  originSurface: OriginSurface;
  entityType: string;
  entityId: string;
  action: string;
  previousValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  reason: string | null;
  prevHash: string;
  entryHash: string;
}

export interface IntegrityIssueDto {
  seqId: number;
  auditId?: string;
  issueType: 'SEQUENCE_GAP' | 'PREV_HASH_MISMATCH' | 'ENTRY_HASH_TAMPERED';
  details: string;
  expectedHash?: string;
  actualHash?: string;
}

export interface IntegrityVerificationReportDto {
  valid: boolean;
  verifiedAt: string;
  totalEntriesChecked: number;
  firstEntryAt: string | null;
  lastEntryAt: string | null;
  lastEntryHash: string | null;
  issues: IntegrityIssueDto[];
}

export interface AttachmentVerifyDto {
  attachmentId: string;
  originalName: string;
  expectedSha256: string;
  actualSha256: string;
  valid: boolean;
  verifiedAt: string;
}

export interface SearchDemandItemDto extends DemandSummaryDto {
  relevanceScore: number;
  headlineTitle: string;
  headlineSnippet: string;
  matchedIn: string[];
}

export interface SearchDemandsResponseDto {
  items: SearchDemandItemDto[];
  total: number;
  page: number;
  pageSize: number;
  tookMs: number;
}

export interface SavedSearchDto {
  id: string;
  name: string;
  queryParams: Record<string, string>;
  createdAt: string;
}

export interface ImageHighlightAnnotation {
  id: string;
  type: 'rect' | 'arrow' | 'badge' | 'blur';
  x: number;
  y: number;
  w: number;
  h: number;
  color?: string;
  label?: string;
}

export interface TrainingStepDto {
  id: string;
  stepOrder: number;
  title: string;
  contentHtml: string;
  contentPlain: string;
  alertBoxText: string | null;
  alertSeverity: 'INFO' | 'ATENCAO' | 'CRITICO' | null;
  videoUrl: string | null;
  imageAttachmentId: string | null;
  imageOriginalName?: string | null;
  imageSha256?: string | null;
  imageHighlights: ImageHighlightAnnotation[];
}

export interface TrainingQuizQuestionDto {
  id: string;
  questionOrder: number;
  questionText: string;
  options: string[];
  correctOptionIndex?: number;
}

export interface TrainingVersionDto {
  id: string;
  trainingId: string;
  versionNumber: number;
  title: string;
  summary: string;
  status: TrainingVersionStatus;
  changelog: string;
  quizRequired: boolean;
  minQuizScore: number;
  authorId: string;
  authorName: string;
  reviewerName: string | null;
  publishedAt: string | null;
  createdAt: string;
  steps?: TrainingStepDto[];
  quizQuestions?: TrainingQuizQuestionDto[];
  myAcknowledgment?: TrainingAcknowledgmentDto | null;
}

export interface TrainingSummaryDto {
  id: string;
  code: string;
  systemId: string | null;
  systemName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  processName: string;
  level: TrainingLevel;
  currentPublishedVersionId: string | null;
  latestVersionId: string;
  latestVersionNumber: number;
  latestTitle: string;
  latestSummary: string;
  latestStatus: TrainingVersionStatus;
  publishedVersionNumber: number | null;
  publishedTitle: string | null;
  acknowledgmentsCount: number;
  acknowledgedByMe: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TrainingDetailDto extends TrainingSummaryDto {
  versions: TrainingVersionDto[];
  activeVersion: TrainingVersionDto;
}

export interface TrainingAcknowledgmentDto {
  id: string;
  trainingVersionId: string;
  versionNumber?: number;
  userId: string;
  userName: string;
  userEmail: string;
  departmentName: string | null;
  confirmedRead: boolean;
  quizScore: number | null;
  quizPassed: boolean | null;
  ipAddress: string;
  proofHash: string;
  acknowledgedAt: string;
}

export interface NotificationDto {
  id: string;
  type:
    | 'DUE_SOON'
    | 'OVERDUE'
    | 'ASSIGNED'
    | 'COMMENTED'
    | 'TRAINING_PUBLISHED'
    | 'TASK_DELEGATED'
    | 'TASK_DUE_48H'
    | 'TASK_DUE_TODAY'
    | 'TASK_OVERDUE_1D'
    | 'TASK_OVERDUE_3D'
    | 'TASK_VALIDATION_REQUESTED'
    | 'TASK_DAILY_DIGEST';
  title: string;
  body: string;
  linkUrl: string | null;
  readAt: string | null;
  emailedAt: string | null;
  createdAt: string;
}

export interface PendingQualityAlertItemDto {
  kind: 'RNC' | 'OMBUDSMAN' | 'TASK';
  id: string;
  code: string;
  title: string;
  stage: string;
  stageLabel: string;
  departmentName: string | null;
  dueDate: string | null;
  linkUrl: string;
  createdAt: string;
}

export interface PendingNotificationsSummaryDto {
  totalPending: number;
  pendingRncCount: number;
  pendingOmbudsmanCount: number;
  pendingTasksCount: number;
  items: PendingQualityAlertItemDto[];
}

export interface RetentionPolicyDto {
  id: string;
  entityScope: string;
  label: string;
  retentionDays: number;
  autoAnonymizeEnabled: boolean;
  blockUnderAuditHold: boolean;
  updatedAt: string;
}

export interface ReportsOverviewDto {
  generatedAt: string;
  totals: {
    activeDemands: number;
    openDemands: number;
    completedDemands: number;
    overdueDemands: number;
    softDeletedDemands: number;
    underAuditHold: number;
    publishedTrainings: number;
    totalAcknowledgments: number;
  };
  byStatus: Array<{ status: DemandStatus; count: number }>;
  byPriority: Array<{ priority: DemandPriority; count: number }>;
  byDepartment: Array<{ departmentName: string; total: number; open: number; overdue: number }>;
  bySystem: Array<{ systemName: string; total: number; open: number }>;
  byPerson: Array<{ userId: string; userName: string; assignedTotal: number; completedTotal: number; requestedTotal: number }>;
  byMonth: Array<{ month: string; created: number; completed: number }>;
  trainingCompliance: Array<{
    trainingId: string;
    code: string;
    title: string;
    versionNumber: number;
    acknowledgmentsCount: number;
    activeUsersCount: number;
  }>;
}

// ============================================================================
// MÓDULO DE QUALIDADE / NÃO CONFORMIDADES (RNC)
// ============================================================================
export interface QualityActionPlanDto {
  id: string;
  qualityRecordId: string;
  whatAction: string;
  whyReason: string | null;
  whereLocation: string | null;
  howMethod: string | null;
  whoUserId: string | null;
  whoName: string | null;
  whenDueDate: string | null;
  status: NcActionStatus;
  evidenceNotes: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface QualityEvidenceDto {
  id: string;
  qualityRecordId: string;
  actionPlanId: string | null;
  stage: 'ABERTURA' | 'CONTENCAO' | 'EXECUCAO' | 'EFICACIA';
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByName: string | null;
  createdAt: string;
}

export interface QualityTimelineDto {
  id: string;
  actorLabel: string;
  action: string;
  fromStage: NcStage | null;
  toStage: NcStage | null;
  notes: string | null;
  createdAt: string;
}

export interface QualityRecordSummaryDto {
  id: string;
  code: string;
  title: string;
  occurrenceLocation: string | null;
  occurrenceDate: string | null;
  isAnonymous: boolean;
  reporterName: string | null;
  stage: NcStage;
  classification: NcClassification | null;
  riskLevel: NcRiskLevel | null;
  targetDepartmentId: string | null;
  targetDepartmentName: string | null;
  responsibleUserId: string | null;
  responsibleUserName: string | null;
  responseDueDate: string | null;
  effectivenessDueDate: string | null;
  effectivenessResult: NcEffectivenessResult | null;
  actionPlansCount: number;
  actionPlansCompleted: number;
  createdAt: string;
  updatedAt: string;
}

export interface QualityRecordDetailDto extends QualityRecordSummaryDto {
  description: string;
  immediateAction: string | null;
  triageNotes: string | null;
  triagedByName: string | null;
  triagedAt: string | null;
  rootCauseMethod: NcRootCauseMethod | null;
  rootCauseData: Record<string, any>;
  rootCauseSummary: string | null;
  analysisSubmittedAt: string | null;
  validationNotes: string | null;
  validatedByName: string | null;
  validatedAt: string | null;
  executionNotes: string | null;
  executionCompletedAt: string | null;
  effectivenessNotes: string | null;
  effectivenessCheckedByName: string | null;
  effectivenessCheckedAt: string | null;
  isQualityMember: boolean;
  actionPlans: QualityActionPlanDto[];
  evidences: QualityEvidenceDto[];
  timeline: QualityTimelineDto[];
}

// ============================================================================
// MÓDULO DE QUALIDADE — MAPEAMENTO DE PROCESSOS, FLUXOGRAMA, ATIVIDADES E RISCOS
// ============================================================================
export interface FlowchartNodeDto {
  id: string;
  type: FlowchartNodeType;
  label: string;
  description?: string;
  responsibleRole?: string;
  x: number;
  y: number;
}

export interface FlowchartEdgeDto {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface FlowchartDataDto {
  nodes: FlowchartNodeDto[];
  edges: FlowchartEdgeDto[];
}

export interface SipocDataDto {
  suppliers: string[];
  inputs: string[];
  processSteps: string[];
  outputs: string[];
  customers: string[];
  requirements?: string;
}

export interface ActivityRiskDto {
  id: string;
  activityId: string;
  activityTitle?: string;
  processId: string;
  title: string;
  category: ActivityRiskCategory;
  cause: string | null;
  consequence: string | null;
  probability: number;
  impact: number;
  riskScore: number;
  riskLevel: NcRiskLevel;
  existingControls: string | null;
  mitigationPlan: string | null;
  ownerUserId: string | null;
  ownerUserName: string | null;
  status: ActivityRiskStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessActivityDto {
  id: string;
  processId: string;
  flowchartNodeId: string | null;
  stepOrder: number;
  title: string;
  description: string | null;
  responsibleUserId: string | null;
  responsibleUserName: string | null;
  responsibleRole: string | null;
  systemId: string | null;
  systemName: string | null;
  inputs: string | null;
  outputs: string | null;
  slaHours: number | null;
  status: ProcessActivityStatus;
  risks: ActivityRiskDto[];
  createdAt: string;
  updatedAt: string;
}

export interface QualityProcessSummaryDto {
  id: string;
  code: string;
  name: string;
  objective: string | null;
  departmentId: string;
  departmentName: string;
  ownerUserId: string | null;
  ownerUserName: string | null;
  status: ProcessStatus;
  version: string;
  hasSipoc: boolean;
  nodesCount: number;
  activitiesCount: number;
  risksCount: number;
  indicatorsCount: number;
  documentsCount: number;
  highestRiskLevel: NcRiskLevel | null;
  createdAt: string;
  updatedAt: string;
}

export interface IndicatorMeasurementDto {
  id: string;
  indicatorId: string;
  processId: string;
  periodLabel: string;
  measuredValue: number;
  notes: string | null;
  cause: string | null;
  actionSuggestion: string | null;
  analystUserId: string | null;
  analystUserName: string | null;
  recordedById: string | null;
  recordedByName: string | null;
  recordedAt: string;
}

export interface ProcessIndicatorDto {
  id: string;
  processId: string;
  name: string;
  description: string | null;
  formula: string | null;
  unit: string;
  targetValue: number | null;
  polarity: IndicatorPolarity;
  frequency: IndicatorFrequency;
  dataSource: string | null;
  ownerUserId: string | null;
  ownerUserName: string | null;
  isActive: boolean;
  measurements: IndicatorMeasurementDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ProcessDocumentDto {
  id: string;
  processId: string | null;
  processCode?: string | null;
  processName?: string | null;
  departmentId: string | null;
  departmentName?: string | null;
  appliesToAllDepartments: boolean;
  docType: ProcessDocType;
  docCode: string | null;
  title: string;
  version: string;
  status: ProcessDocStatus;
  reviewCycleMonths: number | null;
  reviewDueDate: string | null;
  notes: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  uploadedById: string | null;
  uploadedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QualityProcessDetailDto extends QualityProcessSummaryDto {
  sipoc: SipocDataDto;
  flowchart: FlowchartDataDto;
  activities: ProcessActivityDto[];
  risks: ActivityRiskDto[];
  indicators: ProcessIndicatorDto[];
  documents: ProcessDocumentDto[];
}

// ============================================================================
// MÓDULO DE QUALIDADE — OUVIDORIA (MANIFESTAÇÕES DE PACIENTES)
// ============================================================================
export interface OmbudsmanActionDto {
  id: string;
  ombudsmanId: string;
  actionType: OmbudsmanActionType;
  title: string;
  description: string | null;
  responsibleUserId: string | null;
  responsibleUserName: string | null;
  dueDate: string | null;
  status: NcActionStatus;
  completionNotes: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OmbudsmanContactDto {
  id: string;
  ombudsmanId: string;
  contactChannel: OmbudsmanContactChannel;
  contactStatus: OmbudsmanContactStatus;
  contactedAt: string;
  summary: string;
  patientSatisfaction: OmbudsmanSatisfaction;
  contactedById: string | null;
  contactedByName: string | null;
  createdAt: string;
}

export interface OmbudsmanTimelineDto {
  id: string;
  actorLabel: string;
  action: string;
  fromStage: OmbudsmanStage | null;
  toStage: OmbudsmanStage | null;
  notes: string | null;
  createdAt: string;
}

export interface OmbudsmanSummaryDto {
  id: string;
  code: string;
  title: string;
  manifestationType: OmbudsmanType;
  channel: OmbudsmanChannel;
  priority: DemandPriority;
  stage: OmbudsmanStage;
  patientName: string;
  patientPhone: string | null;
  patientEmail: string | null;
  patientRecordCode: string | null;
  isAnonymous: boolean;
  processId: string | null;
  processCode: string | null;
  processName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  responsibleUserId: string | null;
  responsibleUserName: string | null;
  occurrenceDate: string | null;
  responseDueDate: string | null;
  actionsCount: number;
  actionsCompletedCount: number;
  contactsCount: number;
  hasSuccessfulContact: boolean;
  patientSatisfaction: OmbudsmanSatisfaction | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OmbudsmanDetailDto extends OmbudsmanSummaryDto {
  description: string;
  forwardingNotes: string | null;
  forwardedAt: string | null;
  sectorAnalysis: string | null;
  sectorAnalyzedAt: string | null;
  closingNotes: string | null;
  createdByName: string | null;
  closedByName: string | null;
  isQualityMember: boolean;
  actions: OmbudsmanActionDto[];
  contacts: OmbudsmanContactDto[];
  timeline: OmbudsmanTimelineDto[];
}

// ============================================================================
// MÓDULO DE PLANEJAMENTO ESTRATÉGICO (PARTICIPANTES, SWOT, OBJETIVOS BSC, AÇÕES)
// ============================================================================
export interface StrategicParticipantDto {
  id: string;
  planId: string;
  userId: string | null;
  name: string;
  roleInPlan: string;
  departmentId: string | null;
  departmentName: string | null;
  email: string | null;
  notes: string | null;
  createdAt: string;
}

export interface StrategicSwotItemDto {
  id: string;
  planId: string;
  quadrant: SwotQuadrant;
  title: string;
  description: string | null;
  impactLevel: NcRiskLevel;
  departmentId: string | null;
  departmentName: string | null;
  createdAt: string;
}

export interface StrategicActionFieldChangeDto {
  field: string;
  label: string;
  from: string | null;
  to: string | null;
}

export interface StrategicActionUpdateDto {
  id: string;
  actionId: string;
  eventType: StrategicActionEventType;
  updateText: string;
  previousStatus: StrategicActionStatus | null;
  newStatus: StrategicActionStatus | null;
  previousProgress: number | null;
  newProgress: number | null;
  changes: StrategicActionFieldChangeDto[];
  createdById: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface StrategicActionPlanDto {
  id: string;
  code: string | null;
  planId: string | null;
  planCode?: string | null;
  planTitle?: string | null;
  objectiveId: string | null;
  objectiveCode?: string | null;
  objectiveTitle?: string | null;
  bscPerspective?: BscPerspective | null;
  originType: StrategicActionOrigin;
  priority: DemandPriority;
  whereLocation: string | null;
  title: string;
  howMethod: string | null;
  whyReason: string | null;
  responsibleUserId: string | null;
  responsibleUserName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  startDate: string | null;
  dueDate: string | null;
  estimatedCost: string | null;
  progressPercent: number;
  status: StrategicActionStatus;
  evidenceNotes: string | null;
  completedAt: string | null;
  updatesCount?: number;
  lastUpdateAt?: string | null;
  updates?: StrategicActionUpdateDto[];
  createdAt: string;
  updatedAt: string;
}

export interface StrategicObjectiveDto {
  id: string;
  planId: string;
  code: string | null;
  bscPerspective: BscPerspective;
  title: string;
  description: string | null;
  indicatorName: string | null;
  targetDescription: string | null;
  ownerUserId: string | null;
  ownerUserName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  dueDate: string | null;
  progressPercent: number;
  status: StrategicObjectiveStatus;
  actionsCount: number;
  actionsCompletedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StrategicPlanSummaryDto {
  id: string;
  code: string;
  title: string;
  cycleLabel: string | null;
  startDate: string | null;
  endDate: string | null;
  status: StrategicPlanStatus;
  sponsorUserId: string | null;
  sponsorUserName: string | null;
  participantsCount: number;
  swotCount: number;
  objectivesCount: number;
  actionsCount: number;
  actionsCompletedCount: number;
  overallProgress: number;
  createdAt: string;
  updatedAt: string;
}

export interface StrategicPlanDetailDto extends StrategicPlanSummaryDto {
  mission: string | null;
  vision: string | null;
  valuesText: string | null;
  description: string | null;
  createdByName: string | null;
  participants: StrategicParticipantDto[];
  swotItems: StrategicSwotItemDto[];
  objectives: StrategicObjectiveDto[];
  actionPlans: StrategicActionPlanDto[];
}

// ============================================================================
// MÓDULO DE ACREDITAÇÃO (MANUAIS ONA/NORMAS, REQUISITOS, PRÉ-AUDITORIA, EVIDÊNCIAS)
// ============================================================================
export interface AccreditationEvidenceDto {
  id: string;
  manualId: string;
  requirementId: string;
  requirementCode?: string;
  requirementTitle?: string;
  entityType: AccreditationEvidenceEntityType;
  entityId: string | null;
  entityCode: string | null;
  entityTitle: string;
  entityUrl: string | null;
  notes: string | null;
  linkedById: string | null;
  linkedByName: string | null;
  createdAt: string;
}

export interface AccreditationPreAuditHistoryDto {
  id: string;
  requirementId: string;
  previousStatus: AccreditationComplianceStatus | null;
  newStatus: AccreditationComplianceStatus;
  notes: string | null;
  auditedById: string | null;
  auditedByName: string | null;
  createdAt: string;
}

export interface AccreditationSectionDto {
  id: string;
  manualId: string;
  code: string | null;
  title: string;
  description: string | null;
  ownerUserId: string | null;
  ownerUserName: string | null;
  sortOrder: number;
  requirementsCount: number;
  conformeCount: number;
  parcialCount: number;
  naoConformeCount: number;
  naoAplicavelCount: number;
  evidencesCount: number;
  compliancePercent: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccreditationActivityLogDto {
  id: string;
  manualId: string;
  sectionId: string | null;
  sectionTitle: string | null;
  requirementId: string | null;
  requirementCode: string | null;
  requirementTitle: string | null;
  eventType: AccreditationLogEventType;
  summary: string;
  changes: StrategicActionFieldChangeDto[];
  actorId: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface AccreditationRequirementDto {
  id: string;
  manualId: string;
  sectionId: string | null;
  sectionName: string | null;
  subsectionName: string | null;
  code: string;
  title: string;
  description: string | null;
  requirementLevel: AccreditationRequirementLevel;
  isCore: boolean;
  processId: string | null;
  processCode: string | null;
  processName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  complianceStatus: AccreditationComplianceStatus;
  preAuditNotes: string | null;
  preAuditedById: string | null;
  preAuditedByName: string | null;
  preAuditedAt: string | null;
  evidences: AccreditationEvidenceDto[];
  auditHistory?: AccreditationPreAuditHistoryDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AccreditationManualSummaryDto {
  id: string;
  code: string;
  title: string;
  standardType: AccreditationStandardType;
  version: string | null;
  targetLevel: string | null;
  status: AccreditationManualStatus;
  auditTargetDate: string | null;
  responsibleUserId: string | null;
  responsibleUserName: string | null;
  sectionsCount?: number;
  requirementsCount: number;
  conformeCount: number;
  parcialCount: number;
  naoConformeCount: number;
  naoAvaliadoCount: number;
  naoAplicavelCount: number;
  evidencesCount: number;
  compliancePercent: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccreditationManualDetailDto extends AccreditationManualSummaryDto {
  description: string | null;
  createdByName: string | null;
  sections: AccreditationSectionDto[];
  requirements: AccreditationRequirementDto[];
  activityLogs: AccreditationActivityLogDto[];
}

export interface AccreditationEvidenceCatalogItemDto {
  entityType: AccreditationEvidenceEntityType;
  entityId: string;
  entityCode: string | null;
  entityTitle: string;
  subtitle: string | null;
  entityUrl: string;
}

// ============================================================================
// MÓDULO DE ACREDITAÇÃO — ATAS DE REUNIÃO E VÍNCULOS COM O SISTEMA
// ============================================================================
export interface MeetingParticipantItemDto {
  userId?: string | null;
  name: string;
  role?: string | null;
  present: boolean;
}

export interface MeetingMinuteLinkDto {
  id: string;
  minuteId: string;
  entityType: MeetingLinkEntityType;
  entityId: string;
  entityCode: string | null;
  entityTitle: string;
  entityUrl: string | null;
  notes: string | null;
  linkedById: string | null;
  linkedByName: string | null;
  createdAt: string;
}

export interface MeetingMinuteDto {
  id: string;
  code: string;
  title: string;
  meetingType: MeetingMinuteType;
  status: MeetingMinuteStatus;
  meetingDate: string;
  location: string | null;
  departmentId: string | null;
  departmentName: string | null;
  coordinatorUserId: string | null;
  coordinatorUserName: string | null;
  participants: MeetingParticipantItemDto[];
  agenda: string | null;
  summary: string | null;
  decisions: string | null;
  nextMeetingDate: string | null;
  links: MeetingMinuteLinkDto[];
  createdById: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingLinkCatalogItemDto {
  entityType: MeetingLinkEntityType;
  entityId: string;
  entityCode: string | null;
  entityTitle: string;
  subtitle: string | null;
  entityUrl: string;
}

// ============================================================================
// MÓDULO DE TAREFAS (DELEGAÇÃO, RÉGUA AUTOMÁTICA DE COBRANÇA E RESUMO 7H)
// ============================================================================
export interface TaskSummaryDto {
  id: string;
  code: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  progressPercent: number;
  targetScope: 'SECTOR' | 'USER';
  departmentId: string | null;
  departmentName: string | null;
  requesterId: string;
  requesterName: string;
  assigneeId: string | null;
  assigneeName: string | null;
  handledById: string | null;
  handledByName: string | null;
  superiorManagerId: string | null;
  superiorManagerName: string | null;
  dueDate: string;
  deliveredAt: string | null;
  deliveryNotes: string | null;
  validatedAt: string | null;
  validatedById: string | null;
  validatedByName: string | null;
  validationNotes: string | null;
  isOverdue: boolean;
  overdueDays: number;
  isDueToday: boolean;
  isDueSoon48h: boolean;
  updatesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskUpdateDto {
  id: string;
  taskId: string;
  eventType: TaskUpdateEventType;
  authorId: string | null;
  authorName: string;
  message: string;
  previousStatus: TaskStatus | null;
  newStatus: TaskStatus | null;
  progressPercent: number | null;
  rulerStage: TaskRulerStage | null;
  createdAt: string;
}

export interface TaskDetailDto extends TaskSummaryDto {
  updates: TaskUpdateDto[];
  triggeredRulerStages: TaskRulerStage[];
}

export interface TaskExecutiveSummaryDto {
  generatedAt: string;
  scheduledDigestHour: string;
  totalActive: number;
  overdueCount: number;
  criticalCount: number;
  dueTodayCount: number;
  awaitingValidationCount: number;
  completedCount: number;
  overdueTasks: TaskSummaryDto[];
  criticalTasks: TaskSummaryDto[];
  dueTodayTasks: TaskSummaryDto[];
  awaitingValidationTasks: TaskSummaryDto[];
  recentRulerEvents: Array<TaskUpdateDto & { taskCode: string; taskTitle: string }>;
}

