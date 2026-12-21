import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import * as path from 'node:path';
import {
  ACTIVITY_RISK_CATEGORIES,
  ACTIVITY_RISK_STATUSES,
  ActivityRiskCategory,
  ActivityRiskDto,
  ActivityRiskStatus,
  FLOWCHART_NODE_TYPES,
  FlowchartDataDto,
  FlowchartEdgeDto,
  FlowchartNodeDto,
  FlowchartNodeType,
  INDICATOR_FREQUENCIES,
  INDICATOR_POLARITIES,
  IndicatorFrequency,
  IndicatorMeasurementDto,
  IndicatorPolarity,
  NcRiskLevel,
  PROCESS_ACTIVITY_STATUSES,
  PROCESS_DOC_STATUSES,
  PROCESS_DOC_TYPES,
  PROCESS_STATUSES,
  ProcessActivityDto,
  ProcessActivityStatus,
  ProcessDocStatus,
  ProcessDocType,
  ProcessDocumentDto,
  ProcessIndicatorDto,
  ProcessStatus,
  QualityProcessDetailDto,
  QualityProcessSummaryDto,
  SipocDataDto,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { AttachmentsModule } from '../attachments/attachments.module';
import { StorageService } from '../attachments/storage.service';
import { AuthenticatedUser, CurrentUser, Roles } from '../../common/decorators';

const MAX_PROCESS_DOC_BYTES = 25 * 1024 * 1024;
const BLOCKED_DOC_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.msi',
  '.ps1',
  '.sh',
  '.vbs',
  '.scr',
  '.com',
  '.dll',
]);

const RISK_RANK: Record<NcRiskLevel, number> = {
  BAIXO: 1,
  MODERADO: 2,
  ALTO: 3,
  CRITICO: 4,
};

function computeRisk(probabilityRaw: unknown, impactRaw: unknown): {
  probability: number;
  impact: number;
  riskScore: number;
  riskLevel: NcRiskLevel;
} {
  const probability = Math.max(1, Math.min(5, Math.round(Number(probabilityRaw) || 3)));
  const impact = Math.max(1, Math.min(5, Math.round(Number(impactRaw) || 3)));
  const riskScore = probability * impact;
  let riskLevel: NcRiskLevel = 'BAIXO';
  if (riskScore >= 16) riskLevel = 'CRITICO';
  else if (riskScore >= 10) riskLevel = 'ALTO';
  else if (riskScore >= 5) riskLevel = 'MODERADO';
  return { probability, impact, riskScore, riskLevel };
}

function sanitizeFlowchart(input: any): FlowchartDataDto {
  const rawNodes = Array.isArray(input?.nodes) ? input.nodes : [];
  const rawEdges = Array.isArray(input?.edges) ? input.edges : [];

  const nodes: FlowchartNodeDto[] = rawNodes
    .filter((n: any) => n && typeof n.id === 'string' && n.id.trim().length > 0)
    .map((n: any) => {
      const type: FlowchartNodeType = FLOWCHART_NODE_TYPES.includes(n.type)
        ? n.type
        : 'STEP';
      return {
        id: String(n.id).trim().slice(0, 80),
        type,
        label: String(n.label || 'Etapa').trim().slice(0, 200),
        description: n.description ? String(n.description).trim().slice(0, 2000) : undefined,
        responsibleRole: n.responsibleRole
          ? String(n.responsibleRole).trim().slice(0, 150)
          : undefined,
        x: Number.isFinite(Number(n.x)) ? Math.round(Number(n.x)) : 80,
        y: Number.isFinite(Number(n.y)) ? Math.round(Number(n.y)) : 80,
      };
    });

  const validNodeIds = new Set(nodes.map((n) => n.id));
  const edges: FlowchartEdgeDto[] = rawEdges
    .filter(
      (e: any) =>
        e &&
        typeof e.id === 'string' &&
        validNodeIds.has(e.source) &&
        validNodeIds.has(e.target) &&
        e.source !== e.target,
    )
    .map((e: any) => ({
      id: String(e.id).trim().slice(0, 80),
      source: String(e.source).trim(),
      target: String(e.target).trim(),
      label: e.label ? String(e.label).trim().slice(0, 80) : undefined,
    }));

  return { nodes, edges };
}

function sanitizeStringList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => String(item ?? '').trim().slice(0, 220))
    .filter((item) => item.length > 0);
}

function sanitizeSipoc(input: any): SipocDataDto {
  const suppliers = sanitizeStringList(input?.suppliers);
  const inputs = sanitizeStringList(input?.inputs);
  const processSteps = sanitizeStringList(input?.processSteps);
  const outputs = sanitizeStringList(input?.outputs);
  const customers = sanitizeStringList(input?.customers);
  const requirements = input?.requirements
    ? String(input.requirements).trim().slice(0, 2000)
    : undefined;
  return {
    suppliers,
    inputs,
    processSteps,
    outputs,
    customers,
    ...(requirements ? { requirements } : {}),
  };
}

function hasSipocContent(sipoc: SipocDataDto): boolean {
  return (
    sipoc.suppliers.length > 0 ||
    sipoc.inputs.length > 0 ||
    sipoc.processSteps.length > 0 ||
    sipoc.outputs.length > 0 ||
    sipoc.customers.length > 0 ||
    Boolean(sipoc.requirements?.trim())
  );
}

function buildFlowchartFromSipocSteps(steps: string[]): FlowchartDataDto {
  const nodes: FlowchartNodeDto[] = [];
  const edges: FlowchartEdgeDto[] = [];

  const startId = 'node-start';
  nodes.push({
    id: startId,
    type: 'START',
    label: 'Início do Processo',
    x: 48,
    y: 128,
  });

  let prevId = startId;
  const colsPerRow = 4;

  steps.forEach((stepLabel, idx) => {
    const id = `node-sipoc-${idx + 1}`;
    const slot = idx + 1; // 0 é o início
    const row = Math.floor(slot / colsPerRow);
    const col = slot % colsPerRow;
    const x = 48 + col * 256;
    const y = 112 + row * 160;
    nodes.push({
      id,
      type: 'STEP',
      label: stepLabel,
      x,
      y,
    });
    edges.push({
      id: `edge-sipoc-${idx + 1}`,
      source: prevId,
      target: id,
    });
    prevId = id;
  });

  const endSlot = steps.length + 1;
  const endRow = Math.floor(endSlot / colsPerRow);
  const endCol = endSlot % colsPerRow;
  const endId = 'node-end';
  nodes.push({
    id: endId,
    type: 'END',
    label: 'Fim do Processo',
    x: 48 + endCol * 256,
    y: 128 + endRow * 160,
  });
  edges.push({
    id: 'edge-sipoc-end',
    source: prevId,
    target: endId,
  });

  return { nodes, edges };
}

function createStarterFlowchart(): FlowchartDataDto {
  return {
    nodes: [
      {
        id: 'node-start',
        type: 'START',
        label: 'Início do Processo',
        x: 64,
        y: 128,
      },
      {
        id: 'node-step-1',
        type: 'STEP',
        label: 'Receber solicitação / demanda',
        description: 'Conferir dados iniciais e registrar entrada no setor.',
        x: 288,
        y: 112,
      },
      {
        id: 'node-decision-1',
        type: 'DECISION',
        label: 'Documentação completa?',
        description: 'Validar requisitos obrigatórios antes de prosseguir.',
        x: 544,
        y: 112,
      },
      {
        id: 'node-step-2',
        type: 'STEP',
        label: 'Executar procedimento padrão',
        description: 'Realizar a entrega conforme protocolo do setor.',
        x: 800,
        y: 112,
      },
      {
        id: 'node-end',
        type: 'END',
        label: 'Fim do Processo',
        x: 1040,
        y: 128,
      },
    ],
    edges: [
      { id: 'edge-1', source: 'node-start', target: 'node-step-1' },
      { id: 'edge-2', source: 'node-step-1', target: 'node-decision-1' },
      { id: 'edge-3', source: 'node-decision-1', target: 'node-step-2', label: 'Sim' },
      { id: 'edge-4', source: 'node-step-2', target: 'node-end' },
    ],
  };
}

@Injectable()
export class ProcessMappingService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(StorageService) private readonly storageService: StorageService,
  ) {}

  private async nextCode(tx: any): Promise<string> {
    const year = new Date().getUTCFullYear();
    const res = await tx.query(
      `INSERT INTO process_counters (year, last_number) VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE SET last_number = process_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    return `PROC-${year}-${String(res.rows[0].last_number).padStart(4, '0')}`;
  }

  private mapRisk(r: any): ActivityRiskDto {
    return {
      id: r.id,
      activityId: r.activity_id,
      activityTitle: r.activity_title || undefined,
      processId: r.process_id,
      title: r.title,
      category: r.category as ActivityRiskCategory,
      cause: r.cause || null,
      consequence: r.consequence || null,
      probability: Number(r.probability),
      impact: Number(r.impact),
      riskScore: Number(r.risk_score),
      riskLevel: r.risk_level as NcRiskLevel,
      existingControls: r.existing_controls || null,
      mitigationPlan: r.mitigation_plan || null,
      ownerUserId: r.owner_user_id || null,
      ownerUserName: r.owner_user_name || null,
      status: r.status as ActivityRiskStatus,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  private mapSummary(r: any): QualityProcessSummaryDto {
    const flowchart = sanitizeFlowchart(r.flowchart_json);
    const sipoc = sanitizeSipoc(r.sipoc_json);
    const highestRiskLevel = (r.highest_risk_level || null) as NcRiskLevel | null;
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      objective: r.objective || null,
      departmentId: r.department_id,
      departmentName: r.department_name || '',
      ownerUserId: r.owner_user_id || null,
      ownerUserName: r.owner_user_name || null,
      status: r.status as ProcessStatus,
      version: r.version || '1.0',
      hasSipoc: hasSipocContent(sipoc),
      nodesCount: flowchart.nodes.length,
      activitiesCount: Number(r.activities_count || 0),
      risksCount: Number(r.risks_count || 0),
      indicatorsCount: Number(r.indicators_count || 0),
      documentsCount: Number(r.documents_count || 0),
      highestRiskLevel,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async list(filters: {
    departmentId?: string;
    status?: string;
    q?: string;
  }): Promise<QualityProcessSummaryDto[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.departmentId) {
      params.push(filters.departmentId);
      conditions.push(`p.department_id = $${params.length}`);
    }
    if (filters.status && PROCESS_STATUSES.includes(filters.status as ProcessStatus)) {
      params.push(filters.status);
      conditions.push(`p.status = $${params.length}`);
    }
    if (filters.q?.trim()) {
      params.push(`%${filters.q.trim()}%`);
      conditions.push(
        `(p.code ILIKE $${params.length} OR p.name ILIKE $${params.length} OR COALESCE(p.objective, '') ILIKE $${params.length} OR d.name ILIKE $${params.length})`,
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db.query<any>(
      `SELECT p.*,
              d.name AS department_name,
              ou.name AS owner_user_name,
              (SELECT COUNT(*) FROM quality_process_activities a WHERE a.process_id = p.id) AS activities_count,
              (SELECT COUNT(*) FROM quality_activity_risks rk WHERE rk.process_id = p.id) AS risks_count,
              (SELECT COUNT(*) FROM quality_process_indicators ind WHERE ind.process_id = p.id) AS indicators_count,
              (SELECT COUNT(*) FROM quality_process_documents doc WHERE doc.process_id = p.id) AS documents_count,
              (SELECT rk.risk_level
                 FROM quality_activity_risks rk
                 WHERE rk.process_id = p.id
                 ORDER BY CASE rk.risk_level
                   WHEN 'CRITICO' THEN 4
                   WHEN 'ALTO' THEN 3
                   WHEN 'MODERADO' THEN 2
                   ELSE 1
                 END DESC
                 LIMIT 1) AS highest_risk_level
       FROM quality_processes p
       JOIN departments d ON d.id = p.department_id
       LEFT JOIN users ou ON ou.id = p.owner_user_id
       ${where}
       ORDER BY d.name ASC, p.updated_at DESC`,
      params,
    );

    return res.rows.map((r) => this.mapSummary(r));
  }

  async getById(id: string): Promise<QualityProcessDetailDto> {
    const res = await this.db.query<any>(
      `SELECT p.*,
              d.name AS department_name,
              ou.name AS owner_user_name
       FROM quality_processes p
       JOIN departments d ON d.id = p.department_id
       LEFT JOIN users ou ON ou.id = p.owner_user_id
       WHERE p.id = $1
       LIMIT 1`,
      [id],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Processo não encontrado.');
    }
    const row = res.rows[0];
    const flowchart = sanitizeFlowchart(row.flowchart_json);
    const sipoc = sanitizeSipoc(row.sipoc_json);

    const [actRes, riskRes, indRes, measRes, docRes] = await Promise.all([
      this.db.query<any>(
        `SELECT a.*,
                ru.name AS responsible_user_name,
                s.name AS system_name
         FROM quality_process_activities a
         LEFT JOIN users ru ON ru.id = a.responsible_user_id
         LEFT JOIN systems s ON s.id = a.system_id
         WHERE a.process_id = $1
         ORDER BY a.step_order ASC, a.created_at ASC`,
        [id],
      ),
      this.db.query<any>(
        `SELECT rk.*,
                a.title AS activity_title,
                ou.name AS owner_user_name
         FROM quality_activity_risks rk
         JOIN quality_process_activities a ON a.id = rk.activity_id
         LEFT JOIN users ou ON ou.id = rk.owner_user_id
         WHERE rk.process_id = $1
         ORDER BY rk.risk_score DESC, rk.created_at DESC`,
        [id],
      ),
      this.db.query<any>(
        `SELECT ind.*, ou.name AS owner_user_name
         FROM quality_process_indicators ind
         LEFT JOIN users ou ON ou.id = ind.owner_user_id
         WHERE ind.process_id = $1
         ORDER BY ind.created_at ASC`,
        [id],
      ),
      this.db.query<any>(
        `SELECT m.*,
                u.name AS recorded_by_name,
                au.name AS analyst_user_name
         FROM quality_indicator_measurements m
         LEFT JOIN users u ON u.id = m.recorded_by_id
         LEFT JOIN users au ON au.id = m.analyst_user_id
         WHERE m.process_id = $1
         ORDER BY m.recorded_at ASC`,
        [id],
      ),
      this.db.query<any>(
        `SELECT doc.*,
                p.code AS process_code,
                p.name AS process_name,
                COALESCE(d.name, pd.name) AS department_name,
                COALESCE(doc.department_id, p.department_id) AS resolved_department_id,
                u.name AS uploaded_by_name
         FROM quality_process_documents doc
         LEFT JOIN quality_processes p ON p.id = doc.process_id
         LEFT JOIN departments d ON d.id = doc.department_id
         LEFT JOIN departments pd ON pd.id = p.department_id
         LEFT JOIN users u ON u.id = doc.uploaded_by_id
         WHERE doc.process_id = $1
         ORDER BY doc.created_at DESC`,
        [id],
      ),
    ]);

    const measByIndicator = new Map<string, IndicatorMeasurementDto[]>();
    for (const m of measRes.rows) {
      const dto: IndicatorMeasurementDto = {
        id: m.id,
        indicatorId: m.indicator_id,
        processId: m.process_id,
        periodLabel: m.period_label,
        measuredValue: Number(m.measured_value),
        notes: m.notes || null,
        cause: m.cause || null,
        actionSuggestion: m.action_suggestion || null,
        analystUserId: m.analyst_user_id || null,
        analystUserName: m.analyst_user_name || null,
        recordedById: m.recorded_by_id || null,
        recordedByName: m.recorded_by_name || null,
        recordedAt: new Date(m.recorded_at).toISOString(),
      };
      const list = measByIndicator.get(dto.indicatorId) || [];
      list.push(dto);
      measByIndicator.set(dto.indicatorId, list);
    }

    const indicators: ProcessIndicatorDto[] = indRes.rows.map((ind) => ({
      id: ind.id,
      processId: ind.process_id,
      name: ind.name,
      description: ind.description || null,
      formula: ind.formula || null,
      unit: ind.unit || '%',
      targetValue:
        ind.target_value !== null && ind.target_value !== undefined
          ? Number(ind.target_value)
          : null,
      polarity: ind.polarity as IndicatorPolarity,
      frequency: ind.frequency as IndicatorFrequency,
      dataSource: ind.data_source || null,
      ownerUserId: ind.owner_user_id || null,
      ownerUserName: ind.owner_user_name || null,
      isActive: Boolean(ind.is_active),
      measurements: measByIndicator.get(ind.id) || [],
      createdAt: new Date(ind.created_at).toISOString(),
      updatedAt: new Date(ind.updated_at).toISOString(),
    }));

    const documents: ProcessDocumentDto[] = docRes.rows.map((doc) => ({
      id: doc.id,
      processId: doc.process_id || null,
      processCode: doc.process_code || null,
      processName: doc.process_name || null,
      departmentId: doc.resolved_department_id || doc.department_id || null,
      departmentName: doc.department_name || null,
      appliesToAllDepartments: Boolean(doc.applies_to_all_departments),
      docType: doc.doc_type as ProcessDocType,
      docCode: doc.doc_code || null,
      title: doc.title,
      version: doc.version || '1.0',
      status: doc.status as ProcessDocStatus,
      reviewCycleMonths:
        doc.review_cycle_months !== null && doc.review_cycle_months !== undefined
          ? Number(doc.review_cycle_months)
          : null,
      reviewDueDate: doc.review_due_date ? new Date(doc.review_due_date).toISOString() : null,
      notes: doc.notes || null,
      originalName: doc.original_name,
      mimeType: doc.mime_type,
      sizeBytes: Number(doc.size_bytes),
      sha256Hash: doc.sha256_hash,
      uploadedById: doc.uploaded_by_id || null,
      uploadedByName: doc.uploaded_by_name || null,
      createdAt: new Date(doc.created_at).toISOString(),
      updatedAt: new Date(doc.updated_at).toISOString(),
    }));

    const risks = riskRes.rows.map((r) => this.mapRisk(r));
    const risksByActivity = new Map<string, ActivityRiskDto[]>();
    let highestRiskLevel: NcRiskLevel | null = null;
    for (const risk of risks) {
      const list = risksByActivity.get(risk.activityId) || [];
      list.push(risk);
      risksByActivity.set(risk.activityId, list);
      if (!highestRiskLevel || RISK_RANK[risk.riskLevel] > RISK_RANK[highestRiskLevel]) {
        highestRiskLevel = risk.riskLevel;
      }
    }

    const activities: ProcessActivityDto[] = actRes.rows.map((a) => ({
      id: a.id,
      processId: a.process_id,
      flowchartNodeId: a.flowchart_node_id || null,
      stepOrder: Number(a.step_order || 1),
      title: a.title,
      description: a.description || null,
      responsibleUserId: a.responsible_user_id || null,
      responsibleUserName: a.responsible_user_name || null,
      responsibleRole: a.responsible_role || null,
      systemId: a.system_id || null,
      systemName: a.system_name || null,
      inputs: a.inputs || null,
      outputs: a.outputs || null,
      slaHours: a.sla_hours !== null && a.sla_hours !== undefined ? Number(a.sla_hours) : null,
      status: a.status as ProcessActivityStatus,
      risks: risksByActivity.get(a.id) || [],
      createdAt: new Date(a.created_at).toISOString(),
      updatedAt: new Date(a.updated_at).toISOString(),
    }));

    return {
      id: row.id,
      code: row.code,
      name: row.name,
      objective: row.objective || null,
      departmentId: row.department_id,
      departmentName: row.department_name || '',
      ownerUserId: row.owner_user_id || null,
      ownerUserName: row.owner_user_name || null,
      status: row.status as ProcessStatus,
      version: row.version || '1.0',
      hasSipoc: hasSipocContent(sipoc),
      nodesCount: flowchart.nodes.length,
      activitiesCount: activities.length,
      risksCount: risks.length,
      indicatorsCount: indicators.length,
      documentsCount: documents.length,
      highestRiskLevel,
      sipoc,
      flowchart,
      activities,
      risks,
      indicators,
      documents,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async create(body: any, user: AuthenticatedUser): Promise<QualityProcessDetailDto> {
    const name = String(body?.name || '').trim();
    const departmentId = String(body?.departmentId || '').trim();
    if (name.length < 3) {
      throw new BadRequestException('Informe um nome com ao menos 3 caracteres para o processo.');
    }
    if (!departmentId) {
      throw new BadRequestException('Selecione o setor responsável pelo processo.');
    }

    const status: ProcessStatus = PROCESS_STATUSES.includes(body?.status)
      ? body.status
      : 'RASCUNHO';
    const version = String(body?.version || '1.0').trim().slice(0, 20) || '1.0';
    const objective = body?.objective ? String(body.objective).trim() : null;
    const ownerUserId = body?.ownerUserId ? String(body.ownerUserId).trim() : user.id;
    const sipoc = sanitizeSipoc(body?.sipoc);
    const useStarter = body?.useStarterFlowchart !== false;
    const flowchart = body?.flowchart
      ? sanitizeFlowchart(body.flowchart)
      : sipoc.processSteps.length > 0 && useStarter
        ? buildFlowchartFromSipocSteps(sipoc.processSteps)
        : useStarter
          ? createStarterFlowchart()
          : { nodes: [], edges: [] };

    const createdId = await this.db.transaction(async (tx) => {
      const code = await this.nextCode(tx);
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_processes
           (code, name, objective, department_id, owner_user_id, status, version, sipoc_json, flowchart_json, created_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)
         RETURNING id`,
        [
          code,
          name.slice(0, 250),
          objective,
          departmentId,
          ownerUserId || null,
          status,
          version,
          JSON.stringify(sipoc),
          JSON.stringify(flowchart),
          user.id,
        ],
      );
      const id = res.rows[0].id;
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS',
          entityId: id,
          action: 'CREATE',
          newValues: { code, name, departmentId, status, version },
        },
        tx,
      );
      return id;
    });

    return this.getById(createdId);
  }

  async update(id: string, body: any): Promise<QualityProcessDetailDto> {
    const current = await this.getById(id);

    const name =
      body?.name !== undefined ? String(body.name).trim() : current.name;
    if (name.length < 3) {
      throw new BadRequestException('Nome do processo inválido.');
    }
    const objective =
      body?.objective !== undefined
        ? body.objective
          ? String(body.objective).trim()
          : null
        : current.objective;
    const departmentId =
      body?.departmentId !== undefined
        ? String(body.departmentId).trim()
        : current.departmentId;
    const ownerUserId =
      body?.ownerUserId !== undefined
        ? body.ownerUserId
          ? String(body.ownerUserId).trim()
          : null
        : current.ownerUserId;
    const status: ProcessStatus =
      body?.status !== undefined && PROCESS_STATUSES.includes(body.status)
        ? body.status
        : current.status;
    const version =
      body?.version !== undefined
        ? String(body.version).trim().slice(0, 20) || current.version
        : current.version;
    const sipoc =
      body?.sipoc !== undefined ? sanitizeSipoc(body.sipoc) : current.sipoc;
    const flowchart =
      body?.flowchart !== undefined
        ? sanitizeFlowchart(body.flowchart)
        : current.flowchart;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_processes
         SET name = $1,
             objective = $2,
             department_id = $3,
             owner_user_id = $4,
             status = $5,
             version = $6,
             sipoc_json = $7::jsonb,
             flowchart_json = $8::jsonb,
             updated_at = clock_timestamp()
         WHERE id = $9`,
        [
          name.slice(0, 250),
          objective,
          departmentId,
          ownerUserId,
          status,
          version,
          JSON.stringify(sipoc),
          JSON.stringify(flowchart),
          id,
        ],
      );

      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS',
          entityId: id,
          action: 'UPDATE',
          previousValues: {
            name: current.name,
            status: current.status,
            version: current.version,
            nodesCount: current.nodesCount,
          },
          newValues: {
            name,
            status,
            version,
            nodesCount: flowchart.nodes.length,
          },
        },
        tx,
      );
    });

    return this.getById(id);
  }

  async deleteProcess(id: string): Promise<{ deleted: true }> {
    const current = await this.getById(id);
    await this.db.transaction(async (tx) => {
      await tx.query('DELETE FROM quality_processes WHERE id = $1', [id]);
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS',
          entityId: id,
          action: 'DELETE',
          previousValues: { code: current.code, name: current.name },
        },
        tx,
      );
    });
    return { deleted: true };
  }

  /**
   * Gera um esboço de fluxograma conectado a partir das Macroetapas (P) do SIPOC.
   */
  async generateFlowchartFromSipoc(
    processId: string,
    body?: { sipoc?: any },
  ): Promise<QualityProcessDetailDto> {
    let current = await this.getById(processId);
    if (body?.sipoc) {
      current = await this.update(processId, { sipoc: body.sipoc });
    }
    if (current.sipoc.processSteps.length === 0) {
      throw new BadRequestException(
        'Cadastre ao menos uma macroetapa na coluna "P - Processo" do SIPOC para gerar o fluxograma.',
      );
    }
    const flowchart = buildFlowchartFromSipocSteps(current.sipoc.processSteps);
    return this.update(processId, { flowchart });
  }

  /**
   * Gera atividades automaticamente a partir das etapas do fluxograma
   * (nós do tipo STEP, DECISION ou DOCUMENT; ou um nodeId específico).
   */
  async generateActivitiesFromFlowchart(
    processId: string,
    body?: { nodeId?: string; flowchart?: any },
  ): Promise<{ createdCount: number; updatedCount: number; process: QualityProcessDetailDto }> {
    let current = await this.getById(processId);
    if (body?.flowchart) {
      current = await this.update(processId, { flowchart: body.flowchart });
    }

    const actionableNodes = current.flowchart.nodes
      .filter((n) => {
        if (body?.nodeId) return n.id === body.nodeId;
        return n.type === 'STEP' || n.type === 'DECISION' || n.type === 'DOCUMENT';
      })
      .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));

    if (actionableNodes.length === 0) {
      throw new BadRequestException(
        'Adicione ao menos uma etapa (Etapa, Decisão ou Documento) no fluxograma para gerar atividades.',
      );
    }

    const existingByNode = new Map<string, ProcessActivityDto>();
    let maxOrder = 0;
    for (const act of current.activities) {
      if (act.stepOrder > maxOrder) maxOrder = act.stepOrder;
      if (act.flowchartNodeId) existingByNode.set(act.flowchartNodeId, act);
    }

    let createdCount = 0;
    let updatedCount = 0;

    await this.db.transaction(async (tx) => {
      for (const node of actionableNodes) {
        const existing = existingByNode.get(node.id);
        if (existing) {
          // Atualiza título/descrição/cargo caso o nó tenha mudado
          if (
            existing.title !== node.label ||
            (node.description && existing.description !== node.description) ||
            (node.responsibleRole && existing.responsibleRole !== node.responsibleRole)
          ) {
            await tx.query(
              `UPDATE quality_process_activities
               SET title = $1,
                   description = COALESCE($2, description),
                   responsible_role = COALESCE($3, responsible_role),
                   updated_at = clock_timestamp()
               WHERE id = $4`,
              [
                node.label.slice(0, 250),
                node.description || null,
                node.responsibleRole || null,
                existing.id,
              ],
            );
            updatedCount++;
          }
        } else {
          maxOrder += 1;
          await tx.query(
            `INSERT INTO quality_process_activities
               (process_id, flowchart_node_id, step_order, title, description, responsible_role, status)
             VALUES ($1, $2, $3, $4, $5, $6, 'MAPEADA')`,
            [
              processId,
              node.id,
              maxOrder,
              node.label.slice(0, 250),
              node.description || null,
              node.responsibleRole || null,
            ],
          );
          createdCount++;
        }
      }

      if (createdCount > 0 || updatedCount > 0) {
        await tx.query(
          'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
          [processId],
        );
        await this.auditService.record(
          {
            entityType: 'QUALITY_PROCESS',
            entityId: processId,
            action: 'GENERATE_ACTIVITIES',
            newValues: { createdCount, updatedCount, nodeId: body?.nodeId || null },
          },
          tx,
        );
      }
    });

    const refreshed = await this.getById(processId);
    return { createdCount, updatedCount, process: refreshed };
  }

  async createActivity(processId: string, body: any): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const title = String(body?.title || '').trim();
    if (title.length < 2) {
      throw new BadRequestException('Informe o título da atividade.');
    }

    const status: ProcessActivityStatus = PROCESS_ACTIVITY_STATUSES.includes(body?.status)
      ? body.status
      : 'MAPEADA';
    const nextOrder =
      body?.stepOrder !== undefined && Number.isFinite(Number(body.stepOrder))
        ? Math.max(1, Math.round(Number(body.stepOrder)))
        : current.activities.reduce((m, a) => Math.max(m, a.stepOrder), 0) + 1;

    await this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_process_activities
           (process_id, flowchart_node_id, step_order, title, description, responsible_user_id, responsible_role, system_id, inputs, outputs, sla_hours, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id`,
        [
          processId,
          body?.flowchartNodeId || null,
          nextOrder,
          title.slice(0, 250),
          body?.description ? String(body.description).trim() : null,
          body?.responsibleUserId || null,
          body?.responsibleRole ? String(body.responsibleRole).trim().slice(0, 150) : null,
          body?.systemId || null,
          body?.inputs ? String(body.inputs).trim() : null,
          body?.outputs ? String(body.outputs).trim() : null,
          body?.slaHours !== undefined && body?.slaHours !== '' && body?.slaHours !== null
            ? Math.max(0, Math.round(Number(body.slaHours)))
            : null,
          status,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_ACTIVITY',
          entityId: res.rows[0].id,
          action: 'CREATE',
          newValues: { processId, title, status },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async updateActivity(
    processId: string,
    activityId: string,
    body: any,
  ): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.activities.find((a) => a.id === activityId);
    if (!existing) {
      throw new NotFoundException('Atividade não encontrada neste processo.');
    }

    const title = body?.title !== undefined ? String(body.title).trim() : existing.title;
    if (title.length < 2) {
      throw new BadRequestException('Informe um título válido para a atividade.');
    }
    const status: ProcessActivityStatus =
      body?.status !== undefined && PROCESS_ACTIVITY_STATUSES.includes(body.status)
        ? body.status
        : existing.status;

    const stepOrder =
      body?.stepOrder !== undefined && Number.isFinite(Number(body.stepOrder))
        ? Math.max(1, Math.round(Number(body.stepOrder)))
        : existing.stepOrder;

    const slaHours =
      body?.slaHours !== undefined
        ? body.slaHours === '' || body.slaHours === null
          ? null
          : Math.max(0, Math.round(Number(body.slaHours)))
        : existing.slaHours;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_process_activities
         SET step_order = $1,
             title = $2,
             description = $3,
             responsible_user_id = $4,
             responsible_role = $5,
             system_id = $6,
             inputs = $7,
             outputs = $8,
             sla_hours = $9,
             status = $10,
             updated_at = clock_timestamp()
         WHERE id = $11 AND process_id = $12`,
        [
          stepOrder,
          title.slice(0, 250),
          body?.description !== undefined
            ? body.description
              ? String(body.description).trim()
              : null
            : existing.description,
          body?.responsibleUserId !== undefined
            ? body.responsibleUserId || null
            : existing.responsibleUserId,
          body?.responsibleRole !== undefined
            ? body.responsibleRole
              ? String(body.responsibleRole).trim().slice(0, 150)
              : null
            : existing.responsibleRole,
          body?.systemId !== undefined ? body.systemId || null : existing.systemId,
          body?.inputs !== undefined
            ? body.inputs
              ? String(body.inputs).trim()
              : null
            : existing.inputs,
          body?.outputs !== undefined
            ? body.outputs
              ? String(body.outputs).trim()
              : null
            : existing.outputs,
          slaHours,
          status,
          activityId,
          processId,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_ACTIVITY',
          entityId: activityId,
          action: 'UPDATE',
          previousValues: { title: existing.title, status: existing.status },
          newValues: { title, status },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async deleteActivity(processId: string, activityId: string): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.activities.find((a) => a.id === activityId);
    if (!existing) {
      throw new NotFoundException('Atividade não encontrada.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        'DELETE FROM quality_process_activities WHERE id = $1 AND process_id = $2',
        [activityId, processId],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_ACTIVITY',
          entityId: activityId,
          action: 'DELETE',
          previousValues: { processId, title: existing.title },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async createRisk(
    processId: string,
    activityId: string,
    body: any,
  ): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const act = current.activities.find((a) => a.id === activityId);
    if (!act) {
      throw new NotFoundException('Atividade não encontrada neste processo.');
    }

    const title = String(body?.title || '').trim();
    if (title.length < 3) {
      throw new BadRequestException('Descreva o risco com ao menos 3 caracteres.');
    }

    const category: ActivityRiskCategory = ACTIVITY_RISK_CATEGORIES.includes(body?.category)
      ? body.category
      : 'OPERACIONAL';
    const status: ActivityRiskStatus = ACTIVITY_RISK_STATUSES.includes(body?.status)
      ? body.status
      : 'IDENTIFICADO';
    const { probability, impact, riskScore, riskLevel } = computeRisk(
      body?.probability,
      body?.impact,
    );

    await this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_activity_risks
           (activity_id, process_id, title, category, cause, consequence, probability, impact, risk_score, risk_level, existing_controls, mitigation_plan, owner_user_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING id`,
        [
          activityId,
          processId,
          title.slice(0, 250),
          category,
          body?.cause ? String(body.cause).trim() : null,
          body?.consequence ? String(body.consequence).trim() : null,
          probability,
          impact,
          riskScore,
          riskLevel,
          body?.existingControls ? String(body.existingControls).trim() : null,
          body?.mitigationPlan ? String(body.mitigationPlan).trim() : null,
          body?.ownerUserId || null,
          status,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_ACTIVITY_RISK',
          entityId: res.rows[0].id,
          action: 'CREATE',
          newValues: { processId, activityId, title, category, probability, impact, riskLevel },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async updateRisk(
    processId: string,
    riskId: string,
    body: any,
  ): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.risks.find((r) => r.id === riskId);
    if (!existing) {
      throw new NotFoundException('Risco não encontrado neste processo.');
    }

    const title = body?.title !== undefined ? String(body.title).trim() : existing.title;
    if (title.length < 3) {
      throw new BadRequestException('Informe um título válido para o risco.');
    }
    const category: ActivityRiskCategory =
      body?.category !== undefined && ACTIVITY_RISK_CATEGORIES.includes(body.category)
        ? body.category
        : existing.category;
    const status: ActivityRiskStatus =
      body?.status !== undefined && ACTIVITY_RISK_STATUSES.includes(body.status)
        ? body.status
        : existing.status;
    const { probability, impact, riskScore, riskLevel } = computeRisk(
      body?.probability !== undefined ? body.probability : existing.probability,
      body?.impact !== undefined ? body.impact : existing.impact,
    );

    const activityId =
      body?.activityId && current.activities.some((a) => a.id === body.activityId)
        ? body.activityId
        : existing.activityId;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_activity_risks
         SET activity_id = $1,
             title = $2,
             category = $3,
             cause = $4,
             consequence = $5,
             probability = $6,
             impact = $7,
             risk_score = $8,
             risk_level = $9,
             existing_controls = $10,
             mitigation_plan = $11,
             owner_user_id = $12,
             status = $13,
             updated_at = clock_timestamp()
         WHERE id = $14 AND process_id = $15`,
        [
          activityId,
          title.slice(0, 250),
          category,
          body?.cause !== undefined ? (body.cause ? String(body.cause).trim() : null) : existing.cause,
          body?.consequence !== undefined
            ? body.consequence
              ? String(body.consequence).trim()
              : null
            : existing.consequence,
          probability,
          impact,
          riskScore,
          riskLevel,
          body?.existingControls !== undefined
            ? body.existingControls
              ? String(body.existingControls).trim()
              : null
            : existing.existingControls,
          body?.mitigationPlan !== undefined
            ? body.mitigationPlan
              ? String(body.mitigationPlan).trim()
              : null
            : existing.mitigationPlan,
          body?.ownerUserId !== undefined ? body.ownerUserId || null : existing.ownerUserId,
          status,
          riskId,
          processId,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_ACTIVITY_RISK',
          entityId: riskId,
          action: 'UPDATE',
          previousValues: { title: existing.title, riskLevel: existing.riskLevel, status: existing.status },
          newValues: { title, riskLevel, status },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async deleteRisk(processId: string, riskId: string): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.risks.find((r) => r.id === riskId);
    if (!existing) {
      throw new NotFoundException('Risco não encontrado.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        'DELETE FROM quality_activity_risks WHERE id = $1 AND process_id = $2',
        [riskId, processId],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_ACTIVITY_RISK',
          entityId: riskId,
          action: 'DELETE',
          previousValues: { processId, title: existing.title },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  // ============================================================================
  // INDICADORES DO PROCESSO (KPIs & MEDIÇÕES)
  // ============================================================================

  async createIndicator(processId: string, body: any): Promise<QualityProcessDetailDto> {
    await this.getById(processId);
    const name = String(body?.name || '').trim();
    if (name.length < 3) {
      throw new BadRequestException('Informe um nome com ao menos 3 caracteres para o indicador.');
    }
    const unit = String(body?.unit || '%').trim().slice(0, 40) || '%';
    const polarity: IndicatorPolarity = INDICATOR_POLARITIES.includes(body?.polarity)
      ? body.polarity
      : 'HIGHER_IS_BETTER';
    const frequency: IndicatorFrequency = INDICATOR_FREQUENCIES.includes(body?.frequency)
      ? body.frequency
      : 'MENSAL';
    const targetValue =
      body?.targetValue !== undefined && body?.targetValue !== '' && body?.targetValue !== null
        ? Number(body.targetValue)
        : null;
    if (targetValue !== null && !Number.isFinite(targetValue)) {
      throw new BadRequestException('Meta numérica inválida.');
    }

    await this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_process_indicators
           (process_id, name, description, formula, unit, target_value, polarity, frequency, data_source, owner_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          processId,
          name.slice(0, 250),
          body?.description ? String(body.description).trim() : null,
          body?.formula ? String(body.formula).trim() : null,
          unit,
          targetValue,
          polarity,
          frequency,
          body?.dataSource ? String(body.dataSource).trim().slice(0, 200) : null,
          body?.ownerUserId || null,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_INDICATOR',
          entityId: res.rows[0].id,
          action: 'CREATE',
          newValues: { processId, name, unit, targetValue, polarity, frequency },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async updateIndicator(
    processId: string,
    indicatorId: string,
    body: any,
  ): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.indicators.find((i) => i.id === indicatorId);
    if (!existing) {
      throw new NotFoundException('Indicador não encontrado neste processo.');
    }

    const name = body?.name !== undefined ? String(body.name).trim() : existing.name;
    if (name.length < 3) {
      throw new BadRequestException('Nome do indicador inválido.');
    }
    const unit =
      body?.unit !== undefined
        ? String(body.unit).trim().slice(0, 40) || '%'
        : existing.unit;
    const polarity: IndicatorPolarity =
      body?.polarity !== undefined && INDICATOR_POLARITIES.includes(body.polarity)
        ? body.polarity
        : existing.polarity;
    const frequency: IndicatorFrequency =
      body?.frequency !== undefined && INDICATOR_FREQUENCIES.includes(body.frequency)
        ? body.frequency
        : existing.frequency;
    const targetValue =
      body?.targetValue !== undefined
        ? body.targetValue === '' || body.targetValue === null
          ? null
          : Number(body.targetValue)
        : existing.targetValue;
    if (targetValue !== null && !Number.isFinite(targetValue)) {
      throw new BadRequestException('Meta numérica inválida.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_process_indicators
         SET name = $1,
             description = $2,
             formula = $3,
             unit = $4,
             target_value = $5,
             polarity = $6,
             frequency = $7,
             data_source = $8,
             owner_user_id = $9,
             updated_at = clock_timestamp()
         WHERE id = $10 AND process_id = $11`,
        [
          name.slice(0, 250),
          body?.description !== undefined
            ? body.description
              ? String(body.description).trim()
              : null
            : existing.description,
          body?.formula !== undefined
            ? body.formula
              ? String(body.formula).trim()
              : null
            : existing.formula,
          unit,
          targetValue,
          polarity,
          frequency,
          body?.dataSource !== undefined
            ? body.dataSource
              ? String(body.dataSource).trim().slice(0, 200)
              : null
            : existing.dataSource,
          body?.ownerUserId !== undefined ? body.ownerUserId || null : existing.ownerUserId,
          indicatorId,
          processId,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_INDICATOR',
          entityId: indicatorId,
          action: 'UPDATE',
          previousValues: { name: existing.name, targetValue: existing.targetValue },
          newValues: { name, targetValue },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async deleteIndicator(processId: string, indicatorId: string): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.indicators.find((i) => i.id === indicatorId);
    if (!existing) {
      throw new NotFoundException('Indicador não encontrado.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        'DELETE FROM quality_process_indicators WHERE id = $1 AND process_id = $2',
        [indicatorId, processId],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_INDICATOR',
          entityId: indicatorId,
          action: 'DELETE',
          previousValues: { processId, name: existing.name },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async addMeasurement(
    processId: string,
    indicatorId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.indicators.find((i) => i.id === indicatorId);
    if (!existing) {
      throw new NotFoundException('Indicador não encontrado.');
    }

    const periodLabel = String(body?.periodLabel || '').trim().slice(0, 40);
    if (!periodLabel) {
      throw new BadRequestException('Informe o período da medição (ex.: Dez/2026).');
    }
    const measuredValue = Number(body?.measuredValue);
    if (!Number.isFinite(measuredValue)) {
      throw new BadRequestException('Informe um valor numérico válido para a medição.');
    }

    const analystUserId =
      body?.analystUserId !== undefined
        ? body.analystUserId || null
        : user.id;

    await this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_indicator_measurements
           (indicator_id, process_id, period_label, measured_value, notes, cause, action_suggestion, analyst_user_id, recorded_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          indicatorId,
          processId,
          periodLabel,
          measuredValue,
          body?.notes ? String(body.notes).trim() : null,
          body?.cause ? String(body.cause).trim() : null,
          body?.actionSuggestion ? String(body.actionSuggestion).trim() : null,
          analystUserId,
          user.id,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_INDICATOR_MEASUREMENT',
          entityId: res.rows[0].id,
          action: 'CREATE',
          newValues: { processId, indicatorId, periodLabel, measuredValue, analystUserId },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async updateMeasurement(
    processId: string,
    measurementId: string,
    body: any,
  ): Promise<QualityProcessDetailDto> {
    await this.getById(processId);
    const existingRes = await this.db.query<any>(
      'SELECT * FROM quality_indicator_measurements WHERE id = $1 AND process_id = $2 LIMIT 1',
      [measurementId, processId],
    );
    if (existingRes.rows.length === 0) {
      throw new NotFoundException('Medição não encontrada.');
    }
    const existing = existingRes.rows[0];

    const periodLabel =
      body?.periodLabel !== undefined
        ? String(body.periodLabel).trim().slice(0, 40)
        : existing.period_label;
    if (!periodLabel) {
      throw new BadRequestException('Informe o período da medição.');
    }
    const measuredValue =
      body?.measuredValue !== undefined
        ? Number(body.measuredValue)
        : Number(existing.measured_value);
    if (!Number.isFinite(measuredValue)) {
      throw new BadRequestException('Informe um valor numérico válido para a medição.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_indicator_measurements
         SET period_label = $1,
             measured_value = $2,
             notes = $3,
             cause = $4,
             action_suggestion = $5,
             analyst_user_id = $6
         WHERE id = $7 AND process_id = $8`,
        [
          periodLabel,
          measuredValue,
          body?.notes !== undefined
            ? body.notes
              ? String(body.notes).trim()
              : null
            : existing.notes,
          body?.cause !== undefined
            ? body.cause
              ? String(body.cause).trim()
              : null
            : existing.cause,
          body?.actionSuggestion !== undefined
            ? body.actionSuggestion
              ? String(body.actionSuggestion).trim()
              : null
            : existing.action_suggestion,
          body?.analystUserId !== undefined
            ? body.analystUserId || null
            : existing.analyst_user_id,
          measurementId,
          processId,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_INDICATOR_MEASUREMENT',
          entityId: measurementId,
          action: 'UPDATE',
          newValues: { processId, periodLabel, measuredValue },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async deleteMeasurement(
    processId: string,
    measurementId: string,
  ): Promise<QualityProcessDetailDto> {
    await this.getById(processId);
    await this.db.transaction(async (tx) => {
      const res = await tx.query(
        'DELETE FROM quality_indicator_measurements WHERE id = $1 AND process_id = $2 RETURNING id',
        [measurementId, processId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Medição não encontrada.');
      }
      await this.auditService.record(
        {
          entityType: 'QUALITY_INDICATOR_MEASUREMENT',
          entityId: measurementId,
          action: 'DELETE',
          previousValues: { processId },
        },
        tx,
      );
    });
    return this.getById(processId);
  }

  // ============================================================================
  // POPs E DOCUMENTOS DO PROCESSO (UPLOAD / DOWNLOAD / GESTÃO)
  // ============================================================================

  async uploadDocument(
    processId: string,
    file: Express.Multer.File,
    body: any,
    user: AuthenticatedUser,
  ): Promise<QualityProcessDetailDto> {
    const proc = await this.getById(processId);
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('Selecione um arquivo válido para upload.');
    }
    if (file.size > MAX_PROCESS_DOC_BYTES) {
      throw new BadRequestException('Arquivo excede o limite de 25 MB.');
    }

    const originalName = Buffer.from(file.originalname || 'documento', 'latin1')
      .toString('utf8')
      .slice(0, 255);
    const ext = path.extname(originalName).toLowerCase();
    if (BLOCKED_DOC_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        `Tipo de arquivo não permitido por segurança (${ext}).`,
      );
    }

    const docType: ProcessDocType = PROCESS_DOC_TYPES.includes(body?.docType)
      ? body.docType
      : 'POP';
    const status: ProcessDocStatus = PROCESS_DOC_STATUSES.includes(body?.status)
      ? body.status
      : 'VIGENTE';
    const title =
      String(body?.title || '').trim() ||
      path.basename(originalName, ext) ||
      originalName;
    const docCode = body?.docCode ? String(body.docCode).trim().slice(0, 60) : null;
    const version = String(body?.version || '1.0').trim().slice(0, 20) || '1.0';
    const reviewDueDate = body?.reviewDueDate ? new Date(body.reviewDueDate) : null;
    if (reviewDueDate && Number.isNaN(reviewDueDate.getTime())) {
      throw new BadRequestException('Data de próxima revisão inválida.');
    }

    const sha256Hash = createHash('sha256').update(file.buffer).digest('hex');
    const storageKey = `quality-processes/${processId}/${randomUUID()}${ext}`;
    const mimeType = file.mimetype || 'application/octet-stream';

    await this.storageService.putObject(storageKey, file.buffer, mimeType);

    const appliesToAllDepartments =
      body?.appliesToAllDepartments === true ||
      body?.appliesToAllDepartments === 'true';
    const reviewCycleMonths =
      body?.reviewCycleMonths !== undefined &&
      body?.reviewCycleMonths !== '' &&
      body?.reviewCycleMonths !== null
        ? Math.max(1, Math.min(120, Math.round(Number(body.reviewCycleMonths))))
        : null;

    await this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_process_documents
           (process_id, department_id, applies_to_all_departments, doc_type, doc_code, title, version, status, review_cycle_months, review_due_date, notes, original_name, mime_type, size_bytes, storage_key, sha256_hash, uploaded_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         RETURNING id`,
        [
          processId,
          proc.departmentId,
          appliesToAllDepartments,
          docType,
          docCode,
          title.slice(0, 250),
          version,
          status,
          reviewCycleMonths,
          reviewDueDate,
          body?.notes ? String(body.notes).trim() : null,
          originalName,
          mimeType,
          file.size,
          storageKey,
          sha256Hash,
          user.id,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_DOCUMENT',
          entityId: res.rows[0].id,
          action: 'UPLOAD',
          newValues: { processId, docType, docCode, title, version, originalName, sha256Hash },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async updateDocument(
    processId: string,
    documentId: string,
    body: any,
  ): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.documents.find((d) => d.id === documentId);
    if (!existing) {
      throw new NotFoundException('Documento não encontrado neste processo.');
    }

    const docType: ProcessDocType =
      body?.docType !== undefined && PROCESS_DOC_TYPES.includes(body.docType)
        ? body.docType
        : existing.docType;
    const status: ProcessDocStatus =
      body?.status !== undefined && PROCESS_DOC_STATUSES.includes(body.status)
        ? body.status
        : existing.status;
    const title = body?.title !== undefined ? String(body.title).trim() : existing.title;
    if (title.length < 2) {
      throw new BadRequestException('Informe um título válido para o documento.');
    }
    const version =
      body?.version !== undefined
        ? String(body.version).trim().slice(0, 20) || existing.version
        : existing.version;
    const reviewDueDate =
      body?.reviewDueDate !== undefined
        ? body.reviewDueDate
          ? new Date(body.reviewDueDate)
          : null
        : existing.reviewDueDate
          ? new Date(existing.reviewDueDate)
          : null;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_process_documents
         SET doc_type = $1,
             doc_code = $2,
             title = $3,
             version = $4,
             status = $5,
             review_due_date = $6,
             notes = $7,
             updated_at = clock_timestamp()
         WHERE id = $8 AND process_id = $9`,
        [
          docType,
          body?.docCode !== undefined
            ? body.docCode
              ? String(body.docCode).trim().slice(0, 60)
              : null
            : existing.docCode,
          title.slice(0, 250),
          version,
          status,
          reviewDueDate,
          body?.notes !== undefined
            ? body.notes
              ? String(body.notes).trim()
              : null
            : existing.notes,
          documentId,
          processId,
        ],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_DOCUMENT',
          entityId: documentId,
          action: 'UPDATE',
          previousValues: { title: existing.title, version: existing.version, status: existing.status },
          newValues: { title, version, status },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async deleteDocument(processId: string, documentId: string): Promise<QualityProcessDetailDto> {
    const current = await this.getById(processId);
    const existing = current.documents.find((d) => d.id === documentId);
    if (!existing) {
      throw new NotFoundException('Documento não encontrado.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        'DELETE FROM quality_process_documents WHERE id = $1 AND process_id = $2',
        [documentId, processId],
      );
      await tx.query(
        'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
        [processId],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_PROCESS_DOCUMENT',
          entityId: documentId,
          action: 'DELETE',
          previousValues: { processId, title: existing.title, originalName: existing.originalName },
        },
        tx,
      );
    });

    return this.getById(processId);
  }

  async downloadDocument(documentId: string): Promise<{
    buffer: Buffer;
    originalName: string;
    mimeType: string;
  }> {
    const res = await this.db.query<any>(
      'SELECT original_name, mime_type, storage_key FROM quality_process_documents WHERE id = $1 LIMIT 1',
      [documentId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Documento não encontrado.');
    }
    const row = res.rows[0];
    const buffer = await this.storageService.getObject(row.storage_key);
    return {
      buffer,
      originalName: row.original_name,
      mimeType: row.mime_type,
    };
  }
}

@ApiTags('Qualidade — Mapeamento de Processos e Riscos')
@ApiBearerAuth()
@Controller('quality-processes')
export class ProcessMappingController {
  constructor(
    @Inject(ProcessMappingService)
    private readonly service: ProcessMappingService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista processos mapeados por setor' })
  list(
    @Query('departmentId') departmentId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    return this.service.list({ departmentId, status, q });
  }

  @Get('documents/:documentId/download')
  @ApiOperation({ summary: 'Faz download de um POP ou documento vinculado a um processo' })
  async downloadDocument(
    @Param('documentId') documentId: string,
    @Res() res: Response,
  ) {
    const { buffer, originalName, mimeType } =
      await this.service.downloadDocument(documentId);
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(originalName)}`,
    );
    res.send(buffer);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retorna detalhes do processo com fluxograma, atividades e riscos' })
  getById(@Param('id') id: string) {
    return this.service.getById(id);
  }

  @Post()
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Cadastra novo mapeamento de processo para um setor' })
  create(@Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.service.create(body, user);
  }

  @Patch(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza dados do processo e/ou salva o fluxograma' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.service.update(id, body);
  }

  @Delete(':id')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Remove um processo mapeado' })
  deleteProcess(@Param('id') id: string) {
    return this.service.deleteProcess(id);
  }

  @Post(':id/generate-flowchart-from-sipoc')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({
    summary: 'Gera esboço de fluxograma a partir das macroetapas (P) do SIPOC',
  })
  generateFlowchartFromSipoc(@Param('id') id: string, @Body() body: any) {
    return this.service.generateFlowchartFromSipoc(id, body);
  }

  @Post(':id/generate-activities')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({
    summary: 'Gera ou sincroniza atividades automaticamente a partir das etapas do fluxograma',
  })
  generateActivities(@Param('id') id: string, @Body() body: any) {
    return this.service.generateActivitiesFromFlowchart(id, body);
  }

  @Post(':id/activities')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Cria uma nova atividade no processo' })
  createActivity(@Param('id') id: string, @Body() body: any) {
    return this.service.createActivity(id, body);
  }

  @Patch(':id/activities/:activityId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza uma atividade do processo' })
  updateActivity(
    @Param('id') id: string,
    @Param('activityId') activityId: string,
    @Body() body: any,
  ) {
    return this.service.updateActivity(id, activityId, body);
  }

  @Delete(':id/activities/:activityId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove uma atividade do processo' })
  deleteActivity(@Param('id') id: string, @Param('activityId') activityId: string) {
    return this.service.deleteActivity(id, activityId);
  }

  @Post(':id/activities/:activityId/risks')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Mapeia um risco vinculado a uma atividade' })
  createRisk(
    @Param('id') id: string,
    @Param('activityId') activityId: string,
    @Body() body: any,
  ) {
    return this.service.createRisk(id, activityId, body);
  }

  @Patch(':id/risks/:riskId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza um risco mapeado' })
  updateRisk(
    @Param('id') id: string,
    @Param('riskId') riskId: string,
    @Body() body: any,
  ) {
    return this.service.updateRisk(id, riskId, body);
  }

  @Delete(':id/risks/:riskId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove um risco mapeado' })
  deleteRisk(@Param('id') id: string, @Param('riskId') riskId: string) {
    return this.service.deleteRisk(id, riskId);
  }

  // --- Indicadores (KPIs) ---
  @Post(':id/indicators')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Adiciona um indicador (KPI) relacionado ao processo' })
  createIndicator(@Param('id') id: string, @Body() body: any) {
    return this.service.createIndicator(id, body);
  }

  @Patch(':id/indicators/:indicatorId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza um indicador do processo' })
  updateIndicator(
    @Param('id') id: string,
    @Param('indicatorId') indicatorId: string,
    @Body() body: any,
  ) {
    return this.service.updateIndicator(id, indicatorId, body);
  }

  @Delete(':id/indicators/:indicatorId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove um indicador do processo' })
  deleteIndicator(
    @Param('id') id: string,
    @Param('indicatorId') indicatorId: string,
  ) {
    return this.service.deleteIndicator(id, indicatorId);
  }

  @Post(':id/indicators/:indicatorId/measurements')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Registra uma medição periódica para o indicador' })
  addMeasurement(
    @Param('id') id: string,
    @Param('indicatorId') indicatorId: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.addMeasurement(id, indicatorId, body, user);
  }

  @Patch(':id/measurements/:measurementId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza análise, causa, ação e responsável de uma medição' })
  updateMeasurement(
    @Param('id') id: string,
    @Param('measurementId') measurementId: string,
    @Body() body: any,
  ) {
    return this.service.updateMeasurement(id, measurementId, body);
  }

  @Delete(':id/measurements/:measurementId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove uma medição de indicador' })
  deleteMeasurement(
    @Param('id') id: string,
    @Param('measurementId') measurementId: string,
  ) {
    return this.service.deleteMeasurement(id, measurementId);
  }

  // --- POPs e Documentos ---
  @Post(':id/documents')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PROCESS_DOC_BYTES },
    }),
  )
  @ApiOperation({ summary: 'Faz upload de POP ou documento relacionado ao processo' })
  uploadDocument(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.uploadDocument(id, file, body, user);
  }

  @Patch(':id/documents/:documentId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza metadados (versão, status, validade) de um documento' })
  updateDocument(
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Body() body: any,
  ) {
    return this.service.updateDocument(id, documentId, body);
  }

  @Delete(':id/documents/:documentId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove um POP ou documento do processo' })
  deleteDocument(
    @Param('id') id: string,
    @Param('documentId') documentId: string,
  ) {
    return this.service.deleteDocument(id, documentId);
  }
}

@Module({
  imports: [AttachmentsModule],
  controllers: [ProcessMappingController],
  providers: [ProcessMappingService],
  exports: [ProcessMappingService],
})
export class ProcessMappingModule {}
