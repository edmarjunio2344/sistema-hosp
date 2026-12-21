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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  BSC_PERSPECTIVES,
  BscPerspective,
  DEMAND_PRIORITIES,
  DemandPriority,
  NC_RISK_LEVELS,
  NcRiskLevel,
  PRIORITY_LABELS,
  STRATEGIC_ACTION_ORIGIN_LABELS,
  STRATEGIC_ACTION_ORIGINS,
  STRATEGIC_ACTION_STATUS_LABELS,
  STRATEGIC_ACTION_STATUSES,
  STRATEGIC_OBJECTIVE_STATUSES,
  STRATEGIC_PLAN_STATUSES,
  StrategicActionEventType,
  StrategicActionFieldChangeDto,
  StrategicActionOrigin,
  StrategicActionPlanDto,
  StrategicActionStatus,
  StrategicActionUpdateDto,
  StrategicObjectiveDto,
  StrategicObjectiveStatus,
  StrategicParticipantDto,
  StrategicPlanDetailDto,
  StrategicPlanStatus,
  StrategicPlanSummaryDto,
  StrategicSwotItemDto,
  SWOT_QUADRANTS,
  SwotQuadrant,
} from '@rdt/shared';
import { DatabaseService, DbTransactionClient } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, CurrentUser, Roles } from '../../common/decorators';

function cleanStr(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const s = String(val).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseDateInput(val: unknown): string | null {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  // Accept YYYY-MM-DD cleanly
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return `${s}T12:00:00.000Z`;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException(`Data inválida: ${s}`);
  }
  return d.toISOString();
}

function clampPercent(val: unknown, fallback = 0): number {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function dateKey(val: unknown): string | null {
  const iso = toIso(val);
  return iso ? iso.slice(0, 10) : null;
}

function formatDateBrShort(val: unknown): string | null {
  const key = dateKey(val);
  if (!key) return null;
  const [y, m, d] = key.split('-');
  return `${d}/${m}/${y}`;
}

@Injectable()
export class StrategyService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  private async nextPlanCode(tx: DbTransactionClient): Promise<string> {
    const year = new Date().getFullYear();
    const res = await tx.query<{ last_number: number }>(
      `INSERT INTO strategic_plan_counters (year, last_number)
       VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE SET last_number = strategic_plan_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    const num = String(res.rows[0].last_number).padStart(4, '0');
    return `PE-${year}-${num}`;
  }

  private async nextActionCode(tx?: DbTransactionClient): Promise<string> {
    const year = new Date().getFullYear();
    const executor = tx || this.db;
    const res = await executor.query<{ last_number: number }>(
      `INSERT INTO strategic_action_counters (year, last_number)
       VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE SET last_number = strategic_action_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    const num = String(res.rows[0].last_number).padStart(4, '0');
    return `PA-${year}-${num}`;
  }

  private mapActionRow(r: any): StrategicActionPlanDto {
    return {
      id: r.id,
      code: r.code ?? null,
      planId: r.plan_id ?? null,
      planCode: r.plan_code ?? null,
      planTitle: r.plan_title ?? null,
      objectiveId: r.objective_id ?? null,
      objectiveCode: r.objective_code ?? null,
      objectiveTitle: r.objective_title ?? null,
      bscPerspective: (r.objective_bsc_perspective as BscPerspective) ?? null,
      originType: ((r.origin_type as StrategicActionOrigin) || 'PLANEJAMENTO_ESTRATEGICO'),
      priority: ((r.priority as DemandPriority) || 'MEDIA'),
      whereLocation: r.where_location ?? null,
      title: r.title,
      howMethod: r.how_method ?? null,
      whyReason: r.why_reason ?? null,
      responsibleUserId: r.responsible_user_id ?? null,
      responsibleUserName: r.responsible_user_name ?? null,
      departmentId: r.department_id ?? null,
      departmentName: r.department_name ?? null,
      startDate: toIso(r.start_date),
      dueDate: toIso(r.due_date),
      estimatedCost: r.estimated_cost ?? null,
      progressPercent: Number(r.progress_percent || 0),
      status: r.status as StrategicActionStatus,
      evidenceNotes: r.evidence_notes ?? null,
      completedAt: toIso(r.completed_at),
      updatesCount: r.updates_count !== undefined ? Number(r.updates_count || 0) : 0,
      lastUpdateAt: toIso(r.last_update_at),
      createdAt: toIso(r.created_at)!,
      updatedAt: toIso(r.updated_at)!,
    };
  }

  private async fetchActionSnapshot(
    actionId: string,
    executor?: DbTransactionClient,
  ): Promise<any | null> {
    const db = executor || this.db;
    const res = await db.query<any>(
      `SELECT
         sa.*,
         sp.code AS plan_code,
         sp.title AS plan_title,
         so.code AS objective_code,
         so.title AS objective_title,
         so.bsc_perspective AS objective_bsc_perspective,
         ru.name AS responsible_user_name,
         d.name AS department_name,
         (SELECT COUNT(*)::int FROM strategic_action_updates su WHERE su.action_id = sa.id) AS updates_count,
         (SELECT MAX(su.created_at) FROM strategic_action_updates su WHERE su.action_id = sa.id) AS last_update_at
       FROM strategic_action_plans sa
       LEFT JOIN strategic_plans sp ON sp.id = sa.plan_id
       LEFT JOIN strategic_objectives so ON so.id = sa.objective_id
       LEFT JOIN users ru ON ru.id = sa.responsible_user_id
       LEFT JOIN departments d ON d.id = sa.department_id
       WHERE sa.id = $1`,
      [actionId],
    );
    return res.rows[0] || null;
  }

  private buildActionChanges(before: any, after: any): StrategicActionFieldChangeDto[] {
    const changes: StrategicActionFieldChangeDto[] = [];
    const pushIfDiff = (
      field: string,
      label: string,
      rawBefore: unknown,
      rawAfter: unknown,
      fmtBefore?: string | null,
      fmtAfter?: string | null,
    ) => {
      const a = rawBefore === undefined || rawBefore === '' ? null : rawBefore;
      const b = rawAfter === undefined || rawAfter === '' ? null : rawAfter;
      if (a === b) return;
      changes.push({
        field,
        label,
        from: fmtBefore !== undefined ? fmtBefore : a !== null ? String(a) : null,
        to: fmtAfter !== undefined ? fmtAfter : b !== null ? String(b) : null,
      });
    };

    const stBefore = before.status as StrategicActionStatus;
    const stAfter = after.status as StrategicActionStatus;
    pushIfDiff(
      'status',
      'Status',
      stBefore,
      stAfter,
      STRATEGIC_ACTION_STATUS_LABELS[stBefore] || stBefore,
      STRATEGIC_ACTION_STATUS_LABELS[stAfter] || stAfter,
    );

    const pBefore = Number(before.progress_percent || 0);
    const pAfter = Number(after.progress_percent || 0);
    pushIfDiff('progressPercent', 'Progresso', pBefore, pAfter, `${pBefore}%`, `${pAfter}%`);

    pushIfDiff('title', 'Título (O quê)', before.title, after.title);

    const prioBefore = (before.priority || 'MEDIA') as DemandPriority;
    const prioAfter = (after.priority || 'MEDIA') as DemandPriority;
    pushIfDiff(
      'priority',
      'Prioridade',
      prioBefore,
      prioAfter,
      PRIORITY_LABELS[prioBefore] || prioBefore,
      PRIORITY_LABELS[prioAfter] || prioAfter,
    );

    const origBefore = (before.origin_type || 'PLANEJAMENTO_ESTRATEGICO') as StrategicActionOrigin;
    const origAfter = (after.origin_type || 'PLANEJAMENTO_ESTRATEGICO') as StrategicActionOrigin;
    pushIfDiff(
      'originType',
      'Origem',
      origBefore,
      origAfter,
      STRATEGIC_ACTION_ORIGIN_LABELS[origBefore] || origBefore,
      STRATEGIC_ACTION_ORIGIN_LABELS[origAfter] || origAfter,
    );

    pushIfDiff(
      'responsibleUserId',
      'Responsável',
      before.responsible_user_id ?? null,
      after.responsible_user_id ?? null,
      before.responsible_user_name ?? 'Sem responsável',
      after.responsible_user_name ?? 'Sem responsável',
    );

    pushIfDiff(
      'departmentId',
      'Setor',
      before.department_id ?? null,
      after.department_id ?? null,
      before.department_name ?? 'Sem setor',
      after.department_name ?? 'Sem setor',
    );

    pushIfDiff(
      'planId',
      'Planejamento',
      before.plan_id ?? null,
      after.plan_id ?? null,
      before.plan_title ? `${before.plan_code ? before.plan_code + ' — ' : ''}${before.plan_title}` : 'Sem vínculo',
      after.plan_title ? `${after.plan_code ? after.plan_code + ' — ' : ''}${after.plan_title}` : 'Sem vínculo',
    );

    pushIfDiff(
      'objectiveId',
      'Objetivo BSC',
      before.objective_id ?? null,
      after.objective_id ?? null,
      before.objective_title
        ? `${before.objective_code ? before.objective_code + ': ' : ''}${before.objective_title}`
        : 'Sem vínculo',
      after.objective_title
        ? `${after.objective_code ? after.objective_code + ': ' : ''}${after.objective_title}`
        : 'Sem vínculo',
    );

    pushIfDiff(
      'startDate',
      'Data de Início',
      dateKey(before.start_date),
      dateKey(after.start_date),
      formatDateBrShort(before.start_date) ?? 'Não definida',
      formatDateBrShort(after.start_date) ?? 'Não definida',
    );

    pushIfDiff(
      'dueDate',
      'Prazo Final',
      dateKey(before.due_date),
      dateKey(after.due_date),
      formatDateBrShort(before.due_date) ?? 'Sem prazo',
      formatDateBrShort(after.due_date) ?? 'Sem prazo',
    );

    pushIfDiff('estimatedCost', 'Custo Estimado', before.estimated_cost ?? null, after.estimated_cost ?? null);
    pushIfDiff('whereLocation', 'Onde (Local)', before.where_location ?? null, after.where_location ?? null);
    pushIfDiff('howMethod', 'Como (Método)', before.how_method ?? null, after.how_method ?? null);
    pushIfDiff('whyReason', 'Por quê (Justificativa)', before.why_reason ?? null, after.why_reason ?? null);
    pushIfDiff('evidenceNotes', 'Evidências / Observações', before.evidence_notes ?? null, after.evidence_notes ?? null);

    return changes;
  }

  private async insertActionMovement(
    params: {
      actionId: string;
      eventType: StrategicActionEventType;
      updateText: string;
      previousStatus: StrategicActionStatus | null;
      newStatus: StrategicActionStatus | null;
      previousProgress: number | null;
      newProgress: number | null;
      changes?: StrategicActionFieldChangeDto[];
      userId: string | null;
    },
    executor?: DbTransactionClient,
  ): Promise<void> {
    const db = executor || this.db;
    await db.query(
      `INSERT INTO strategic_action_updates (
         action_id, event_type, update_text, previous_status, new_status,
         previous_progress, new_progress, changes_json, created_by_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)`,
      [
        params.actionId,
        params.eventType,
        params.updateText,
        params.previousStatus,
        params.newStatus,
        params.previousProgress,
        params.newProgress,
        JSON.stringify(params.changes || []),
        params.userId,
      ],
    );
  }

  private async ensurePlanExists(planId: string): Promise<{ id: string; code: string; title: string }> {
    const res = await this.db.query<{ id: string; code: string; title: string }>(
      `SELECT id, code, title FROM strategic_plans WHERE id = $1`,
      [planId],
    );
    if (!res.rows[0]) {
      throw new NotFoundException('Planejamento estratégico não encontrado.');
    }
    return res.rows[0];
  }

  private computeOverallProgress(
    objectives: Array<{ progressPercent: number; status: string }>,
    actions: Array<{ progressPercent: number; status: string }>,
  ): number {
    const activeObjectives = objectives.filter((o) => o.status !== 'CANCELADO');
    const activeActions = actions.filter((a) => a.status !== 'CANCELADA');

    if (activeObjectives.length > 0) {
      const objSum = activeObjectives.reduce((acc, o) => acc + o.progressPercent, 0);
      if (objSum > 0 || activeActions.length === 0) {
        return Math.round(objSum / activeObjectives.length);
      }
    }
    if (activeActions.length > 0) {
      const actSum = activeActions.reduce(
        (acc, a) => acc + (a.status === 'CONCLUIDA' ? 100 : a.progressPercent),
        0,
      );
      return Math.round(actSum / activeActions.length);
    }
    return 0;
  }

  async listPlans(filters: { status?: string; q?: string }): Promise<StrategicPlanSummaryDto[]> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filters.status && (STRATEGIC_PLAN_STATUSES as readonly string[]).includes(filters.status)) {
      params.push(filters.status);
      where.push(`p.status = $${params.length}`);
    }

    if (filters.q && filters.q.trim()) {
      params.push(`%${filters.q.trim()}%`);
      const idx = params.length;
      where.push(`(p.title ILIKE $${idx} OR p.code ILIKE $${idx} OR COALESCE(p.cycle_label, '') ILIKE $${idx})`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const plansRes = await this.db.query<any>(
      `SELECT
         p.id,
         p.code,
         p.title,
         p.cycle_label,
         p.start_date,
         p.end_date,
         p.status,
         p.sponsor_user_id,
         su.name AS sponsor_user_name,
         p.created_at,
         p.updated_at,
         (SELECT COUNT(*)::int FROM strategic_plan_participants sp WHERE sp.plan_id = p.id) AS participants_count,
         (SELECT COUNT(*)::int FROM strategic_swot_items sw WHERE sw.plan_id = p.id) AS swot_count,
         (SELECT COUNT(*)::int FROM strategic_objectives so WHERE so.plan_id = p.id) AS objectives_count,
         (SELECT COUNT(*)::int FROM strategic_action_plans sa WHERE sa.plan_id = p.id) AS actions_count,
         (SELECT COUNT(*)::int FROM strategic_action_plans sa WHERE sa.plan_id = p.id AND sa.status = 'CONCLUIDA') AS actions_completed_count
       FROM strategic_plans p
       LEFT JOIN users su ON su.id = p.sponsor_user_id
       ${whereSql}
       ORDER BY p.created_at DESC`,
      params,
    );

    if (plansRes.rows.length === 0) return [];

    const planIds = plansRes.rows.map((r) => r.id);

    const [objRes, actRes] = await Promise.all([
      this.db.query<{ plan_id: string; progress_percent: number; status: string }>(
        `SELECT plan_id, progress_percent, status FROM strategic_objectives WHERE plan_id = ANY($1::uuid[])`,
        [planIds],
      ),
      this.db.query<{ plan_id: string; progress_percent: number; status: string }>(
        `SELECT plan_id, progress_percent, status FROM strategic_action_plans WHERE plan_id = ANY($1::uuid[])`,
        [planIds],
      ),
    ]);

    const objByPlan = new Map<string, Array<{ progressPercent: number; status: string }>>();
    for (const r of objRes.rows) {
      const list = objByPlan.get(r.plan_id) || [];
      list.push({ progressPercent: Number(r.progress_percent || 0), status: r.status });
      objByPlan.set(r.plan_id, list);
    }

    const actByPlan = new Map<string, Array<{ progressPercent: number; status: string }>>();
    for (const r of actRes.rows) {
      const list = actByPlan.get(r.plan_id) || [];
      list.push({ progressPercent: Number(r.progress_percent || 0), status: r.status });
      actByPlan.set(r.plan_id, list);
    }

    return plansRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      cycleLabel: r.cycle_label ?? null,
      startDate: toIso(r.start_date),
      endDate: toIso(r.end_date),
      status: r.status as StrategicPlanStatus,
      sponsorUserId: r.sponsor_user_id ?? null,
      sponsorUserName: r.sponsor_user_name ?? null,
      participantsCount: Number(r.participants_count || 0),
      swotCount: Number(r.swot_count || 0),
      objectivesCount: Number(r.objectives_count || 0),
      actionsCount: Number(r.actions_count || 0),
      actionsCompletedCount: Number(r.actions_completed_count || 0),
      overallProgress: this.computeOverallProgress(
        objByPlan.get(r.id) || [],
        actByPlan.get(r.id) || [],
      ),
      createdAt: toIso(r.created_at)!,
      updatedAt: toIso(r.updated_at)!,
    }));
  }

  async getPlanDetail(planId: string): Promise<StrategicPlanDetailDto> {
    const planRes = await this.db.query<any>(
      `SELECT
         p.*,
         su.name AS sponsor_user_name,
         cu.name AS created_by_name
       FROM strategic_plans p
       LEFT JOIN users su ON su.id = p.sponsor_user_id
       LEFT JOIN users cu ON cu.id = p.created_by_id
       WHERE p.id = $1`,
      [planId],
    );
    const p = planRes.rows[0];
    if (!p) {
      throw new NotFoundException('Planejamento estratégico não encontrado.');
    }

    const [partRes, swotRes, objRes, actRes] = await Promise.all([
      this.db.query<any>(
        `SELECT sp.*, d.name AS department_name
         FROM strategic_plan_participants sp
         LEFT JOIN departments d ON d.id = sp.department_id
         WHERE sp.plan_id = $1
         ORDER BY sp.created_at ASC`,
        [planId],
      ),
      this.db.query<any>(
        `SELECT sw.*, d.name AS department_name
         FROM strategic_swot_items sw
         LEFT JOIN departments d ON d.id = sw.department_id
         WHERE sw.plan_id = $1
         ORDER BY sw.created_at ASC`,
        [planId],
      ),
      this.db.query<any>(
        `SELECT
           so.*,
           ou.name AS owner_user_name,
           d.name AS department_name
         FROM strategic_objectives so
         LEFT JOIN users ou ON ou.id = so.owner_user_id
         LEFT JOIN departments d ON d.id = so.department_id
         WHERE so.plan_id = $1
         ORDER BY so.created_at ASC`,
        [planId],
      ),
      this.db.query<any>(
        `SELECT
           sa.*,
           sp.code AS plan_code,
           sp.title AS plan_title,
           so.code AS objective_code,
           so.title AS objective_title,
           so.bsc_perspective AS objective_bsc_perspective,
           ru.name AS responsible_user_name,
           d.name AS department_name,
           (SELECT COUNT(*)::int FROM strategic_action_updates su WHERE su.action_id = sa.id) AS updates_count,
           (SELECT MAX(su.created_at) FROM strategic_action_updates su WHERE su.action_id = sa.id) AS last_update_at
         FROM strategic_action_plans sa
         LEFT JOIN strategic_plans sp ON sp.id = sa.plan_id
         LEFT JOIN strategic_objectives so ON so.id = sa.objective_id
         LEFT JOIN users ru ON ru.id = sa.responsible_user_id
         LEFT JOIN departments d ON d.id = sa.department_id
         WHERE sa.plan_id = $1
         ORDER BY sa.due_date ASC NULLS LAST, sa.created_at ASC`,
        [planId],
      ),
    ]);

    const participants: StrategicParticipantDto[] = partRes.rows.map((r) => ({
      id: r.id,
      planId: r.plan_id,
      userId: r.user_id ?? null,
      name: r.name,
      roleInPlan: r.role_in_plan,
      departmentId: r.department_id ?? null,
      departmentName: r.department_name ?? null,
      email: r.email ?? null,
      notes: r.notes ?? null,
      createdAt: toIso(r.created_at)!,
    }));

    const swotItems: StrategicSwotItemDto[] = swotRes.rows.map((r) => ({
      id: r.id,
      planId: r.plan_id,
      quadrant: r.quadrant as SwotQuadrant,
      title: r.title,
      description: r.description ?? null,
      impactLevel: r.impact_level as NcRiskLevel,
      departmentId: r.department_id ?? null,
      departmentName: r.department_name ?? null,
      createdAt: toIso(r.created_at)!,
    }));

    const actionPlans: StrategicActionPlanDto[] = actRes.rows.map((r) => this.mapActionRow(r));

    const actionsByObj = new Map<string, { total: number; completed: number }>();
    for (const a of actionPlans) {
      if (!a.objectiveId) continue;
      const entry = actionsByObj.get(a.objectiveId) || { total: 0, completed: 0 };
      entry.total += 1;
      if (a.status === 'CONCLUIDA') entry.completed += 1;
      actionsByObj.set(a.objectiveId, entry);
    }

    const objectives: StrategicObjectiveDto[] = objRes.rows.map((r) => {
      const counts = actionsByObj.get(r.id) || { total: 0, completed: 0 };
      return {
        id: r.id,
        planId: r.plan_id,
        code: r.code ?? null,
        bscPerspective: r.bsc_perspective as BscPerspective,
        title: r.title,
        description: r.description ?? null,
        indicatorName: r.indicator_name ?? null,
        targetDescription: r.target_description ?? null,
        ownerUserId: r.owner_user_id ?? null,
        ownerUserName: r.owner_user_name ?? null,
        departmentId: r.department_id ?? null,
        departmentName: r.department_name ?? null,
        dueDate: toIso(r.due_date),
        progressPercent: Number(r.progress_percent || 0),
        status: r.status as StrategicObjectiveStatus,
        actionsCount: counts.total,
        actionsCompletedCount: counts.completed,
        createdAt: toIso(r.created_at)!,
        updatedAt: toIso(r.updated_at)!,
      };
    });

    const actionsCompletedCount = actionPlans.filter((a) => a.status === 'CONCLUIDA').length;

    return {
      id: p.id,
      code: p.code,
      title: p.title,
      cycleLabel: p.cycle_label ?? null,
      startDate: toIso(p.start_date),
      endDate: toIso(p.end_date),
      mission: p.mission ?? null,
      vision: p.vision ?? null,
      valuesText: p.values_text ?? null,
      description: p.description ?? null,
      status: p.status as StrategicPlanStatus,
      sponsorUserId: p.sponsor_user_id ?? null,
      sponsorUserName: p.sponsor_user_name ?? null,
      createdByName: p.created_by_name ?? null,
      participantsCount: participants.length,
      swotCount: swotItems.length,
      objectivesCount: objectives.length,
      actionsCount: actionPlans.length,
      actionsCompletedCount,
      overallProgress: this.computeOverallProgress(objectives, actionPlans),
      participants,
      swotItems,
      objectives,
      actionPlans,
      createdAt: toIso(p.created_at)!,
      updatedAt: toIso(p.updated_at)!,
    };
  }

  async createPlan(body: any, user: AuthenticatedUser): Promise<StrategicPlanDetailDto> {
    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o título do planejamento estratégico.');
    }

    const status: StrategicPlanStatus =
      body?.status && (STRATEGIC_PLAN_STATUSES as readonly string[]).includes(body.status)
        ? body.status
        : 'EM_ELABORACAO';

    const startDate = parseDateInput(body?.startDate);
    const endDate = parseDateInput(body?.endDate);
    const cycleLabel = cleanStr(body?.cycleLabel);
    const mission = cleanStr(body?.mission);
    const vision = cleanStr(body?.vision);
    const valuesText = cleanStr(body?.valuesText);
    const description = cleanStr(body?.description);
    const sponsorUserId = cleanStr(body?.sponsorUserId) || user.id;

    const planId = await this.db.transaction(async (tx) => {
      const code = await this.nextPlanCode(tx);
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO strategic_plans (
           code, title, cycle_label, start_date, end_date,
           mission, vision, values_text, description, status,
           sponsor_user_id, created_by_id
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING id`,
        [
          code,
          title,
          cycleLabel,
          startDate,
          endDate,
          mission,
          vision,
          valuesText,
          description,
          status,
          sponsorUserId,
          user.id,
        ],
      );
      const id = inserted.rows[0].id;

      // Auto-register the sponsor/creator as initial coordinator participant if requested (default true)
      if (body?.addCreatorAsParticipant !== false) {
        const uRes = await tx.query<{ name: string; email: string; department_id: string | null }>(
          `SELECT name, email, department_id FROM users WHERE id = $1`,
          [sponsorUserId],
        );
        const u = uRes.rows[0];
        if (u) {
          await tx.query(
            `INSERT INTO strategic_plan_participants (
               plan_id, user_id, name, role_in_plan, department_id, email
             ) VALUES ($1, $2, $3, $4, $5, $6)`,
            [id, sponsorUserId, u.name, 'Patrocinador / Coordenador', u.department_id, u.email],
          );
        }
      }

      await this.auditService.record(
        {
          entityType: 'STRATEGIC_PLAN',
          entityId: id,
          action: 'STRATEGIC_PLAN_CREATED',
          newValues: { code, title, cycleLabel, status },
        },
        tx,
      );

      return id;
    });

    return this.getPlanDetail(planId);
  }

  async updatePlan(planId: string, body: any): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);

    const sets: string[] = [];
    const params: unknown[] = [];

    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (body?.title !== undefined) {
      const title = cleanStr(body.title);
      if (!title) throw new BadRequestException('O título não pode ficar vazio.');
      setField('title', title);
    }
    if (body?.cycleLabel !== undefined) setField('cycle_label', cleanStr(body.cycleLabel));
    if (body?.startDate !== undefined) setField('start_date', parseDateInput(body.startDate));
    if (body?.endDate !== undefined) setField('end_date', parseDateInput(body.endDate));
    if (body?.mission !== undefined) setField('mission', cleanStr(body.mission));
    if (body?.vision !== undefined) setField('vision', cleanStr(body.vision));
    if (body?.valuesText !== undefined) setField('values_text', cleanStr(body.valuesText));
    if (body?.description !== undefined) setField('description', cleanStr(body.description));
    if (body?.sponsorUserId !== undefined) setField('sponsor_user_id', cleanStr(body.sponsorUserId));
    if (body?.status !== undefined) {
      if (!(STRATEGIC_PLAN_STATUSES as readonly string[]).includes(body.status)) {
        throw new BadRequestException('Status de planejamento inválido.');
      }
      setField('status', body.status);
    }

    if (sets.length > 0) {
      sets.push(`updated_at = clock_timestamp()`);
      params.push(planId);
      await this.db.query(
        `UPDATE strategic_plans SET ${sets.join(', ')} WHERE id = $${params.length}`,
        params,
      );
      await this.auditService.record({
        entityType: 'STRATEGIC_PLAN',
        entityId: planId,
        action: 'STRATEGIC_PLAN_UPDATED',
        newValues: {
          title: body?.title,
          cycleLabel: body?.cycleLabel,
          status: body?.status,
        },
      });
    }

    return this.getPlanDetail(planId);
  }

  async deletePlan(planId: string): Promise<{ deleted: true }> {
    const existing = await this.ensurePlanExists(planId);
    await this.db.transaction(async (tx) => {
      await tx.query(`DELETE FROM strategic_plans WHERE id = $1`, [planId]);
      await this.auditService.record(
        {
          entityType: 'STRATEGIC_PLAN',
          entityId: planId,
          action: 'STRATEGIC_PLAN_DELETED',
          previousValues: { code: existing.code, title: existing.title },
        },
        tx,
      );
    });
    return { deleted: true };
  }

  // ==================== PARTICIPANTES ====================
  async addParticipant(planId: string, body: any): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);

    const userId = cleanStr(body?.userId);
    let name = cleanStr(body?.name);
    let email = cleanStr(body?.email);
    let departmentId = cleanStr(body?.departmentId);

    if (userId) {
      const uRes = await this.db.query<{ name: string; email: string; department_id: string | null }>(
        `SELECT name, email, department_id FROM users WHERE id = $1`,
        [userId],
      );
      const u = uRes.rows[0];
      if (u) {
        if (!name) name = u.name;
        if (!email) email = u.email;
        if (!departmentId) departmentId = u.department_id;
      }
    }

    if (!name) {
      throw new BadRequestException('Informe o nome ou selecione um usuário participante.');
    }

    const roleInPlan = cleanStr(body?.roleInPlan) || 'Participante';
    const notes = cleanStr(body?.notes);

    await this.db.query(
      `INSERT INTO strategic_plan_participants (
         plan_id, user_id, name, role_in_plan, department_id, email, notes
       ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [planId, userId, name, roleInPlan, departmentId, email, notes],
    );
    await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
      planId,
    ]);

    return this.getPlanDetail(planId);
  }

  async updateParticipant(
    planId: string,
    participantId: string,
    body: any,
  ): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);

    const sets: string[] = [];
    const params: unknown[] = [];
    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (body?.userId !== undefined) setField('user_id', cleanStr(body.userId));
    if (body?.name !== undefined) {
      const name = cleanStr(body.name);
      if (!name) throw new BadRequestException('Nome do participante não pode ficar vazio.');
      setField('name', name);
    }
    if (body?.roleInPlan !== undefined) {
      setField('role_in_plan', cleanStr(body.roleInPlan) || 'Participante');
    }
    if (body?.departmentId !== undefined) setField('department_id', cleanStr(body.departmentId));
    if (body?.email !== undefined) setField('email', cleanStr(body.email));
    if (body?.notes !== undefined) setField('notes', cleanStr(body.notes));

    if (sets.length > 0) {
      params.push(participantId, planId);
      const res = await this.db.query(
        `UPDATE strategic_plan_participants
         SET ${sets.join(', ')}
         WHERE id = $${params.length - 1} AND plan_id = $${params.length}`,
        params,
      );
      if (res.rowCount === 0) {
        throw new NotFoundException('Participante não encontrado.');
      }
      await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
        planId,
      ]);
    }

    return this.getPlanDetail(planId);
  }

  async deleteParticipant(planId: string, participantId: string): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);
    const res = await this.db.query(
      `DELETE FROM strategic_plan_participants WHERE id = $1 AND plan_id = $2`,
      [participantId, planId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('Participante não encontrado.');
    }
    await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
      planId,
    ]);
    return this.getPlanDetail(planId);
  }

  // ==================== MATRIZ SWOT ====================
  async addSwotItem(planId: string, body: any): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);

    const quadrant = body?.quadrant;
    if (!(SWOT_QUADRANTS as readonly string[]).includes(quadrant)) {
      throw new BadRequestException('Quadrante SWOT inválido.');
    }
    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o título/descrição resumida do item SWOT.');
    }

    const impactLevel: NcRiskLevel =
      body?.impactLevel && (NC_RISK_LEVELS as readonly string[]).includes(body.impactLevel)
        ? body.impactLevel
        : 'MODERADO';

    const description = cleanStr(body?.description);
    const departmentId = cleanStr(body?.departmentId);

    await this.db.query(
      `INSERT INTO strategic_swot_items (
         plan_id, quadrant, title, description, impact_level, department_id
       ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [planId, quadrant, title, description, impactLevel, departmentId],
    );
    await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
      planId,
    ]);

    return this.getPlanDetail(planId);
  }

  async updateSwotItem(
    planId: string,
    swotId: string,
    body: any,
  ): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);

    const sets: string[] = [];
    const params: unknown[] = [];
    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (body?.quadrant !== undefined) {
      if (!(SWOT_QUADRANTS as readonly string[]).includes(body.quadrant)) {
        throw new BadRequestException('Quadrante SWOT inválido.');
      }
      setField('quadrant', body.quadrant);
    }
    if (body?.title !== undefined) {
      const title = cleanStr(body.title);
      if (!title) throw new BadRequestException('Título SWOT não pode ficar vazio.');
      setField('title', title);
    }
    if (body?.description !== undefined) setField('description', cleanStr(body.description));
    if (body?.impactLevel !== undefined) {
      if (!(NC_RISK_LEVELS as readonly string[]).includes(body.impactLevel)) {
        throw new BadRequestException('Nível de impacto inválido.');
      }
      setField('impact_level', body.impactLevel);
    }
    if (body?.departmentId !== undefined) setField('department_id', cleanStr(body.departmentId));

    if (sets.length > 0) {
      params.push(swotId, planId);
      const res = await this.db.query(
        `UPDATE strategic_swot_items
         SET ${sets.join(', ')}
         WHERE id = $${params.length - 1} AND plan_id = $${params.length}`,
        params,
      );
      if (res.rowCount === 0) {
        throw new NotFoundException('Item SWOT não encontrado.');
      }
      await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
        planId,
      ]);
    }

    return this.getPlanDetail(planId);
  }

  async deleteSwotItem(planId: string, swotId: string): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);
    const res = await this.db.query(
      `DELETE FROM strategic_swot_items WHERE id = $1 AND plan_id = $2`,
      [swotId, planId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('Item SWOT não encontrado.');
    }
    await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
      planId,
    ]);
    return this.getPlanDetail(planId);
  }

  // ==================== OBJETIVOS ESTRATÉGICOS (BSC) ====================
  async addObjective(planId: string, body: any): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);

    const bscPerspective = body?.bscPerspective;
    if (!(BSC_PERSPECTIVES as readonly string[]).includes(bscPerspective)) {
      throw new BadRequestException(
        'Selecione uma perspectiva BSC válida (Financeira, Clientes, Processos Internos ou Aprendizado e Crescimento).',
      );
    }
    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o título do objetivo estratégico.');
    }

    let code = cleanStr(body?.code);
    if (!code) {
      const countRes = await this.db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM strategic_objectives WHERE plan_id = $1`,
        [planId],
      );
      const nextNum = String(Number(countRes.rows[0]?.cnt || 0) + 1).padStart(2, '0');
      code = `OBJ-${nextNum}`;
    }

    const status: StrategicObjectiveStatus =
      body?.status && (STRATEGIC_OBJECTIVE_STATUSES as readonly string[]).includes(body.status)
        ? body.status
        : 'NAO_INICIADO';

    const progressPercent =
      status === 'CONCLUIDO' ? 100 : clampPercent(body?.progressPercent, 0);

    await this.db.query(
      `INSERT INTO strategic_objectives (
         plan_id, code, bsc_perspective, title, description,
         indicator_name, target_description, owner_user_id, department_id,
         due_date, progress_percent, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        planId,
        code,
        bscPerspective,
        title,
        cleanStr(body?.description),
        cleanStr(body?.indicatorName),
        cleanStr(body?.targetDescription),
        cleanStr(body?.ownerUserId),
        cleanStr(body?.departmentId),
        parseDateInput(body?.dueDate),
        progressPercent,
        status,
      ],
    );

    await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
      planId,
    ]);

    return this.getPlanDetail(planId);
  }

  async updateObjective(
    planId: string,
    objectiveId: string,
    body: any,
  ): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);

    const sets: string[] = [];
    const params: unknown[] = [];
    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (body?.code !== undefined) setField('code', cleanStr(body.code));
    if (body?.bscPerspective !== undefined) {
      if (!(BSC_PERSPECTIVES as readonly string[]).includes(body.bscPerspective)) {
        throw new BadRequestException('Perspectiva BSC inválida.');
      }
      setField('bsc_perspective', body.bscPerspective);
    }
    if (body?.title !== undefined) {
      const title = cleanStr(body.title);
      if (!title) throw new BadRequestException('O título do objetivo não pode ficar vazio.');
      setField('title', title);
    }
    if (body?.description !== undefined) setField('description', cleanStr(body.description));
    if (body?.indicatorName !== undefined) setField('indicator_name', cleanStr(body.indicatorName));
    if (body?.targetDescription !== undefined)
      setField('target_description', cleanStr(body.targetDescription));
    if (body?.ownerUserId !== undefined) setField('owner_user_id', cleanStr(body.ownerUserId));
    if (body?.departmentId !== undefined) setField('department_id', cleanStr(body.departmentId));
    if (body?.dueDate !== undefined) setField('due_date', parseDateInput(body.dueDate));

    let nextStatus: StrategicObjectiveStatus | undefined;
    if (body?.status !== undefined) {
      if (!(STRATEGIC_OBJECTIVE_STATUSES as readonly string[]).includes(body.status)) {
        throw new BadRequestException('Status de objetivo inválido.');
      }
      nextStatus = body.status;
      setField('status', body.status);
    }

    if (body?.progressPercent !== undefined) {
      setField('progress_percent', clampPercent(body.progressPercent, 0));
    } else if (nextStatus === 'CONCLUIDO') {
      setField('progress_percent', 100);
    }

    if (sets.length > 0) {
      sets.push(`updated_at = clock_timestamp()`);
      params.push(objectiveId, planId);
      const res = await this.db.query(
        `UPDATE strategic_objectives
         SET ${sets.join(', ')}
         WHERE id = $${params.length - 1} AND plan_id = $${params.length}`,
        params,
      );
      if (res.rowCount === 0) {
        throw new NotFoundException('Objetivo estratégico não encontrado.');
      }
      await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
        planId,
      ]);
    }

    return this.getPlanDetail(planId);
  }

  async deleteObjective(planId: string, objectiveId: string): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);
    const res = await this.db.query(
      `DELETE FROM strategic_objectives WHERE id = $1 AND plan_id = $2`,
      [objectiveId, planId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('Objetivo estratégico não encontrado.');
    }
    await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
      planId,
    ]);
    return this.getPlanDetail(planId);
  }

  // ==================== PLANOS DE AÇÃO ====================
  async addActionPlan(
    planId: string,
    objectiveId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);

    const objRes = await this.db.query<{ id: string }>(
      `SELECT id FROM strategic_objectives WHERE id = $1 AND plan_id = $2`,
      [objectiveId, planId],
    );
    if (!objRes.rows[0]) {
      throw new NotFoundException('Objetivo estratégico não encontrado neste planejamento.');
    }

    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o título/descrição da ação (O quê).');
    }

    const status: StrategicActionStatus =
      body?.status && (STRATEGIC_ACTION_STATUSES as readonly string[]).includes(body.status)
        ? body.status
        : 'PENDENTE';

    const progressPercent =
      status === 'CONCLUIDA' ? 100 : clampPercent(body?.progressPercent, 0);
    const completedAt = status === 'CONCLUIDA' ? new Date().toISOString() : null;
    const priority: DemandPriority =
      body?.priority && (DEMAND_PRIORITIES as readonly string[]).includes(body.priority)
        ? body.priority
        : 'MEDIA';

    await this.db.transaction(async (tx) => {
      const code = await this.nextActionCode(tx);
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO strategic_action_plans (
           code, plan_id, objective_id, origin_type, priority, where_location,
           title, how_method, why_reason,
           responsible_user_id, department_id, start_date, due_date,
           estimated_cost, progress_percent, status, evidence_notes, completed_at,
           created_by_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
         RETURNING id`,
        [
          code,
          planId,
          objectiveId,
          'PLANEJAMENTO_ESTRATEGICO',
          priority,
          cleanStr(body?.whereLocation),
          title,
          cleanStr(body?.howMethod),
          cleanStr(body?.whyReason),
          cleanStr(body?.responsibleUserId),
          cleanStr(body?.departmentId),
          parseDateInput(body?.startDate),
          parseDateInput(body?.dueDate),
          cleanStr(body?.estimatedCost),
          progressPercent,
          status,
          cleanStr(body?.evidenceNotes),
          completedAt,
          user.id,
        ],
      );

      await this.insertActionMovement(
        {
          actionId: inserted.rows[0].id,
          eventType: 'CRIACAO',
          updateText: `Plano de ação ${code} criado no planejamento estratégico.`,
          previousStatus: null,
          newStatus: status,
          previousProgress: null,
          newProgress: progressPercent,
          changes: [],
          userId: user.id,
        },
        tx,
      );

      await tx.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
        planId,
      ]);
    });

    return this.getPlanDetail(planId);
  }

  async updateActionPlan(
    planId: string,
    actionId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);
    const check = await this.db.query<{ id: string }>(
      `SELECT id FROM strategic_action_plans WHERE id = $1 AND plan_id = $2`,
      [actionId, planId],
    );
    if (!check.rows[0]) {
      throw new NotFoundException('Plano de ação não encontrado.');
    }

    await this.updateStandaloneAction(actionId, { ...body, planId }, user);
    return this.getPlanDetail(planId);
  }

  async deleteActionPlan(planId: string, actionId: string): Promise<StrategicPlanDetailDto> {
    await this.ensurePlanExists(planId);
    const res = await this.db.query(
      `DELETE FROM strategic_action_plans WHERE id = $1 AND plan_id = $2`,
      [actionId, planId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('Plano de ação não encontrado.');
    }
    await this.db.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
      planId,
    ]);
    return this.getPlanDetail(planId);
  }

  // ==================== CENTRAL GLOBAL DE PLANOS DE AÇÃO ====================
  async listAllActions(filters: {
    q?: string;
    planId?: string;
    objectiveId?: string;
    bscPerspective?: string;
    status?: string;
    priority?: string;
    originType?: string;
    departmentId?: string;
    responsibleUserId?: string;
    overdueOnly?: string;
  }): Promise<StrategicActionPlanDto[]> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filters.planId) {
      if (filters.planId === '__NONE__') {
        where.push(`sa.plan_id IS NULL`);
      } else {
        params.push(filters.planId);
        where.push(`sa.plan_id = $${params.length}`);
      }
    }
    if (filters.objectiveId) {
      params.push(filters.objectiveId);
      where.push(`sa.objective_id = $${params.length}`);
    }
    if (
      filters.bscPerspective &&
      (BSC_PERSPECTIVES as readonly string[]).includes(filters.bscPerspective)
    ) {
      params.push(filters.bscPerspective);
      where.push(`so.bsc_perspective = $${params.length}`);
    }
    if (
      filters.status &&
      (STRATEGIC_ACTION_STATUSES as readonly string[]).includes(filters.status)
    ) {
      params.push(filters.status);
      where.push(`sa.status = $${params.length}`);
    }
    if (filters.priority && (DEMAND_PRIORITIES as readonly string[]).includes(filters.priority)) {
      params.push(filters.priority);
      where.push(`sa.priority = $${params.length}`);
    }
    if (
      filters.originType &&
      (STRATEGIC_ACTION_ORIGINS as readonly string[]).includes(filters.originType)
    ) {
      params.push(filters.originType);
      where.push(`sa.origin_type = $${params.length}`);
    }
    if (filters.departmentId) {
      params.push(filters.departmentId);
      where.push(`sa.department_id = $${params.length}`);
    }
    if (filters.responsibleUserId) {
      params.push(filters.responsibleUserId);
      where.push(`sa.responsible_user_id = $${params.length}`);
    }
    if (filters.overdueOnly === 'true') {
      where.push(
        `(sa.status = 'ATRASADA' OR (sa.due_date IS NOT NULL AND sa.due_date < clock_timestamp() AND sa.status NOT IN ('CONCLUIDA', 'CANCELADA')))`,
      );
    }
    if (filters.q && filters.q.trim()) {
      params.push(`%${filters.q.trim()}%`);
      const idx = params.length;
      where.push(
        `(sa.title ILIKE $${idx} OR COALESCE(sa.code, '') ILIKE $${idx} OR COALESCE(sa.how_method, '') ILIKE $${idx} OR COALESCE(sa.why_reason, '') ILIKE $${idx} OR COALESCE(sp.title, '') ILIKE $${idx} OR COALESCE(so.title, '') ILIKE $${idx})`,
      );
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const res = await this.db.query<any>(
      `SELECT
         sa.*,
         sp.code AS plan_code,
         sp.title AS plan_title,
         so.code AS objective_code,
         so.title AS objective_title,
         so.bsc_perspective AS objective_bsc_perspective,
         ru.name AS responsible_user_name,
         d.name AS department_name,
         (SELECT COUNT(*)::int FROM strategic_action_updates su WHERE su.action_id = sa.id) AS updates_count,
         (SELECT MAX(su.created_at) FROM strategic_action_updates su WHERE su.action_id = sa.id) AS last_update_at
       FROM strategic_action_plans sa
       LEFT JOIN strategic_plans sp ON sp.id = sa.plan_id
       LEFT JOIN strategic_objectives so ON so.id = sa.objective_id
       LEFT JOIN users ru ON ru.id = sa.responsible_user_id
       LEFT JOIN departments d ON d.id = sa.department_id
       ${whereSql}
       ORDER BY
         CASE WHEN sa.status IN ('CONCLUIDA', 'CANCELADA') THEN 1 ELSE 0 END ASC,
         sa.due_date ASC NULLS LAST,
         sa.created_at DESC`,
      params,
    );

    return res.rows.map((r) => this.mapActionRow(r));
  }

  async getActionDetail(actionId: string): Promise<StrategicActionPlanDto> {
    const res = await this.db.query<any>(
      `SELECT
         sa.*,
         sp.code AS plan_code,
         sp.title AS plan_title,
         so.code AS objective_code,
         so.title AS objective_title,
         so.bsc_perspective AS objective_bsc_perspective,
         ru.name AS responsible_user_name,
         d.name AS department_name,
         (SELECT COUNT(*)::int FROM strategic_action_updates su WHERE su.action_id = sa.id) AS updates_count,
         (SELECT MAX(su.created_at) FROM strategic_action_updates su WHERE su.action_id = sa.id) AS last_update_at
       FROM strategic_action_plans sa
       LEFT JOIN strategic_plans sp ON sp.id = sa.plan_id
       LEFT JOIN strategic_objectives so ON so.id = sa.objective_id
       LEFT JOIN users ru ON ru.id = sa.responsible_user_id
       LEFT JOIN departments d ON d.id = sa.department_id
       WHERE sa.id = $1`,
      [actionId],
    );
    if (!res.rows[0]) {
      throw new NotFoundException('Plano de ação não encontrado.');
    }

    const updatesRes = await this.db.query<any>(
      `SELECT su.*, u.name AS created_by_name
       FROM strategic_action_updates su
       LEFT JOIN users u ON u.id = su.created_by_id
       WHERE su.action_id = $1
       ORDER BY su.created_at DESC`,
      [actionId],
    );

    const updates: StrategicActionUpdateDto[] = updatesRes.rows.map((u) => {
      let parsedChanges: StrategicActionFieldChangeDto[] = [];
      if (Array.isArray(u.changes_json)) {
        parsedChanges = u.changes_json;
      } else if (typeof u.changes_json === 'string') {
        try {
          const parsed = JSON.parse(u.changes_json);
          if (Array.isArray(parsed)) parsedChanges = parsed;
        } catch {
          parsedChanges = [];
        }
      }
      return {
        id: u.id,
        actionId: u.action_id,
        eventType: ((u.event_type as StrategicActionEventType) || 'CHECKIN'),
        updateText: u.update_text,
        previousStatus: (u.previous_status as StrategicActionStatus) ?? null,
        newStatus: (u.new_status as StrategicActionStatus) ?? null,
        previousProgress:
          u.previous_progress !== null && u.previous_progress !== undefined
            ? Number(u.previous_progress)
            : null,
        newProgress:
          u.new_progress !== null && u.new_progress !== undefined ? Number(u.new_progress) : null,
        changes: parsedChanges,
        createdById: u.created_by_id ?? null,
        createdByName: u.created_by_name ?? null,
        createdAt: toIso(u.created_at)!,
      };
    });

    return {
      ...this.mapActionRow(res.rows[0]),
      updates,
    };
  }

  async createStandaloneAction(
    body: any,
    user: AuthenticatedUser,
  ): Promise<StrategicActionPlanDto> {
    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o título/descrição da ação (O quê).');
    }

    let planId = cleanStr(body?.planId);
    const objectiveId = cleanStr(body?.objectiveId);

    if (objectiveId) {
      const objRes = await this.db.query<{ id: string; plan_id: string }>(
        `SELECT id, plan_id FROM strategic_objectives WHERE id = $1`,
        [objectiveId],
      );
      if (!objRes.rows[0]) {
        throw new BadRequestException('Objetivo estratégico informado não encontrado.');
      }
      planId = objRes.rows[0].plan_id;
    } else if (planId) {
      await this.ensurePlanExists(planId);
    }

    const originType: StrategicActionOrigin =
      body?.originType && (STRATEGIC_ACTION_ORIGINS as readonly string[]).includes(body.originType)
        ? body.originType
        : planId
          ? 'PLANEJAMENTO_ESTRATEGICO'
          : 'MELHORIA_CONTINUA';

    const priority: DemandPriority =
      body?.priority && (DEMAND_PRIORITIES as readonly string[]).includes(body.priority)
        ? body.priority
        : 'MEDIA';

    const status: StrategicActionStatus =
      body?.status && (STRATEGIC_ACTION_STATUSES as readonly string[]).includes(body.status)
        ? body.status
        : 'PENDENTE';

    const progressPercent =
      status === 'CONCLUIDA' ? 100 : clampPercent(body?.progressPercent, 0);
    const completedAt = status === 'CONCLUIDA' ? new Date().toISOString() : null;

    const actionId = await this.db.transaction(async (tx) => {
      const code = await this.nextActionCode(tx);
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO strategic_action_plans (
           code, plan_id, objective_id, origin_type, priority, where_location,
           title, how_method, why_reason,
           responsible_user_id, department_id, start_date, due_date,
           estimated_cost, progress_percent, status, evidence_notes, completed_at,
           created_by_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
         RETURNING id`,
        [
          code,
          planId,
          objectiveId,
          originType,
          priority,
          cleanStr(body?.whereLocation),
          title,
          cleanStr(body?.howMethod),
          cleanStr(body?.whyReason),
          cleanStr(body?.responsibleUserId),
          cleanStr(body?.departmentId),
          parseDateInput(body?.startDate),
          parseDateInput(body?.dueDate),
          cleanStr(body?.estimatedCost),
          progressPercent,
          status,
          cleanStr(body?.evidenceNotes),
          completedAt,
          user.id,
        ],
      );
      const id = inserted.rows[0].id;

      await this.insertActionMovement(
        {
          actionId: id,
          eventType: 'CRIACAO',
          updateText: `Plano de ação ${code} criado (${STRATEGIC_ACTION_ORIGIN_LABELS[originType]}).`,
          previousStatus: null,
          newStatus: status,
          previousProgress: null,
          newProgress: progressPercent,
          changes: [],
          userId: user.id,
        },
        tx,
      );

      if (planId) {
        await tx.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
          planId,
        ]);
      }

      await this.auditService.record(
        {
          entityType: 'STRATEGIC_ACTION',
          entityId: id,
          action: 'STRATEGIC_ACTION_CREATED',
          newValues: { code, title, originType, priority, status, planId, objectiveId },
        },
        tx,
      );

      return id;
    });

    return this.getActionDetail(actionId);
  }

  async updateStandaloneAction(
    actionId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<StrategicActionPlanDto> {
    const existing = await this.fetchActionSnapshot(actionId);
    if (!existing) {
      throw new NotFoundException('Plano de ação não encontrado.');
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (body?.objectiveId !== undefined || body?.planId !== undefined) {
      let nextPlanId = body?.planId !== undefined ? cleanStr(body.planId) : existing.plan_id;
      const nextObjectiveId =
        body?.objectiveId !== undefined ? cleanStr(body.objectiveId) : existing.objective_id;

      if (nextObjectiveId) {
        const objRes = await this.db.query<{ id: string; plan_id: string }>(
          `SELECT id, plan_id FROM strategic_objectives WHERE id = $1`,
          [nextObjectiveId],
        );
        if (!objRes.rows[0]) {
          throw new BadRequestException('Objetivo estratégico informado não encontrado.');
        }
        nextPlanId = objRes.rows[0].plan_id;
      } else if (nextPlanId) {
        await this.ensurePlanExists(nextPlanId);
      }

      setField('plan_id', nextPlanId);
      setField('objective_id', nextObjectiveId);
    }

    if (body?.originType !== undefined) {
      if (!(STRATEGIC_ACTION_ORIGINS as readonly string[]).includes(body.originType)) {
        throw new BadRequestException('Origem do plano de ação inválida.');
      }
      setField('origin_type', body.originType);
    }

    if (body?.priority !== undefined) {
      if (!(DEMAND_PRIORITIES as readonly string[]).includes(body.priority)) {
        throw new BadRequestException('Prioridade inválida.');
      }
      setField('priority', body.priority);
    }

    if (body?.whereLocation !== undefined) setField('where_location', cleanStr(body.whereLocation));

    if (body?.title !== undefined) {
      const title = cleanStr(body.title);
      if (!title) throw new BadRequestException('O título da ação não pode ficar vazio.');
      setField('title', title);
    }
    if (body?.howMethod !== undefined) setField('how_method', cleanStr(body.howMethod));
    if (body?.whyReason !== undefined) setField('why_reason', cleanStr(body.whyReason));
    if (body?.responsibleUserId !== undefined)
      setField('responsible_user_id', cleanStr(body.responsibleUserId));
    if (body?.departmentId !== undefined) setField('department_id', cleanStr(body.departmentId));
    if (body?.startDate !== undefined) setField('start_date', parseDateInput(body.startDate));
    if (body?.dueDate !== undefined) setField('due_date', parseDateInput(body.dueDate));
    if (body?.estimatedCost !== undefined) setField('estimated_cost', cleanStr(body.estimatedCost));
    if (body?.evidenceNotes !== undefined) setField('evidence_notes', cleanStr(body.evidenceNotes));

    let nextStatus: StrategicActionStatus = existing.status;
    if (body?.status !== undefined) {
      if (!(STRATEGIC_ACTION_STATUSES as readonly string[]).includes(body.status)) {
        throw new BadRequestException('Status do plano de ação inválido.');
      }
      nextStatus = body.status;
      setField('status', body.status);
      if (body.status === 'CONCLUIDA') {
        sets.push(`completed_at = COALESCE(completed_at, clock_timestamp())`);
      } else {
        sets.push(`completed_at = NULL`);
      }
    }

    let nextProgress: number = Number(existing.progress_percent || 0);
    if (body?.progressPercent !== undefined) {
      nextProgress =
        nextStatus === 'CONCLUIDA' ? 100 : clampPercent(body.progressPercent, nextProgress);
      setField('progress_percent', nextProgress);
    } else if (nextStatus === 'CONCLUIDA') {
      nextProgress = 100;
      setField('progress_percent', 100);
    }

    if (sets.length > 0) {
      sets.push(`updated_at = clock_timestamp()`);
      params.push(actionId);
      await this.db.query(
        `UPDATE strategic_action_plans SET ${sets.join(', ')} WHERE id = $${params.length}`,
        params,
      );

      const updatedSnapshot = await this.fetchActionSnapshot(actionId);
      const changes = updatedSnapshot ? this.buildActionChanges(existing, updatedSnapshot) : [];
      const updateNote = cleanStr(body?.updateNote);

      if (changes.length > 0 || updateNote) {
        const changedFields = new Set(changes.map((c) => c.field));
        const onlyStatusOrProgress =
          changes.length > 0 &&
          changes.every((c) => c.field === 'status' || c.field === 'progressPercent');

        let eventType: StrategicActionEventType = 'EDICAO';
        if (updateNote) {
          eventType = 'CHECKIN';
        } else if (onlyStatusOrProgress) {
          eventType = changedFields.has('status') ? 'STATUS_ALTERADO' : 'PROGRESSO_ALTERADO';
        }

        let autoText = updateNote || '';
        if (!autoText) {
          if (eventType === 'STATUS_ALTERADO') {
            const stChange = changes.find((c) => c.field === 'status');
            autoText = `Status movimentado de "${stChange?.from}" para "${stChange?.to}".`;
          } else if (eventType === 'PROGRESSO_ALTERADO') {
            const prChange = changes.find((c) => c.field === 'progressPercent');
            autoText = `Progresso atualizado de ${prChange?.from} para ${prChange?.to}.`;
          } else {
            autoText = `Dados atualizados: ${changes.map((c) => c.label).join(', ')}.`;
          }
        }

        await this.insertActionMovement({
          actionId,
          eventType,
          updateText: autoText,
          previousStatus: existing.status as StrategicActionStatus,
          newStatus: nextStatus,
          previousProgress: Number(existing.progress_percent || 0),
          newProgress: nextProgress,
          changes,
          userId: user.id,
        });
      }

      if (existing.plan_id) {
        await this.db.query(
          `UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`,
          [existing.plan_id],
        );
      }
      if (updatedSnapshot?.plan_id && updatedSnapshot.plan_id !== existing.plan_id) {
        await this.db.query(
          `UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`,
          [updatedSnapshot.plan_id],
        );
      }
    }

    return this.getActionDetail(actionId);
  }

  async addActionUpdate(
    actionId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<StrategicActionPlanDto> {
    const existingRes = await this.db.query<any>(
      `SELECT * FROM strategic_action_plans WHERE id = $1`,
      [actionId],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('Plano de ação não encontrado.');
    }

    const updateText = cleanStr(body?.updateText);
    if (!updateText) {
      throw new BadRequestException('Descreva o acompanhamento / atualização realizada.');
    }

    const prevStatus = existing.status as StrategicActionStatus;
    const prevProgress = Number(existing.progress_percent || 0);

    let nextStatus: StrategicActionStatus = prevStatus;
    if (body?.newStatus !== undefined && body.newStatus !== '') {
      if (!(STRATEGIC_ACTION_STATUSES as readonly string[]).includes(body.newStatus)) {
        throw new BadRequestException('Status inválido para o acompanhamento.');
      }
      nextStatus = body.newStatus;
    }

    let nextProgress = prevProgress;
    if (body?.newProgress !== undefined && body.newProgress !== '' && body.newProgress !== null) {
      nextProgress = clampPercent(body.newProgress, prevProgress);
    }
    if (nextStatus === 'CONCLUIDA') {
      nextProgress = 100;
    } else if (nextProgress === 100 && body?.newStatus === undefined) {
      nextStatus = 'CONCLUIDA';
    } else if (nextProgress > 0 && prevStatus === 'PENDENTE' && body?.newStatus === undefined) {
      nextStatus = 'EM_ANDAMENTO';
    }

    const checkinChanges: StrategicActionFieldChangeDto[] = [];
    if (prevStatus !== nextStatus) {
      checkinChanges.push({
        field: 'status',
        label: 'Status',
        from: STRATEGIC_ACTION_STATUS_LABELS[prevStatus] || prevStatus,
        to: STRATEGIC_ACTION_STATUS_LABELS[nextStatus] || nextStatus,
      });
    }
    if (prevProgress !== nextProgress) {
      checkinChanges.push({
        field: 'progressPercent',
        label: 'Progresso',
        from: `${prevProgress}%`,
        to: `${nextProgress}%`,
      });
    }

    await this.db.transaction(async (tx) => {
      await this.insertActionMovement(
        {
          actionId,
          eventType: 'CHECKIN',
          updateText,
          previousStatus: prevStatus,
          newStatus: nextStatus,
          previousProgress: prevProgress,
          newProgress: nextProgress,
          changes: checkinChanges,
          userId: user.id,
        },
        tx,
      );

      await tx.query(
        `UPDATE strategic_action_plans
         SET status = $1,
             progress_percent = $2,
             completed_at = CASE WHEN $1 = 'CONCLUIDA' THEN COALESCE(completed_at, clock_timestamp()) ELSE NULL END,
             updated_at = clock_timestamp()
         WHERE id = $3`,
        [nextStatus, nextProgress, actionId],
      );

      if (existing.plan_id) {
        await tx.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
          existing.plan_id,
        ]);
      }
    });

    return this.getActionDetail(actionId);
  }

  async deleteStandaloneAction(actionId: string): Promise<{ deleted: true }> {
    const existingRes = await this.db.query<{ id: string; code: string | null; title: string; plan_id: string | null }>(
      `SELECT id, code, title, plan_id FROM strategic_action_plans WHERE id = $1`,
      [actionId],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('Plano de ação não encontrado.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(`DELETE FROM strategic_action_plans WHERE id = $1`, [actionId]);
      if (existing.plan_id) {
        await tx.query(`UPDATE strategic_plans SET updated_at = clock_timestamp() WHERE id = $1`, [
          existing.plan_id,
        ]);
      }
      await this.auditService.record(
        {
          entityType: 'STRATEGIC_ACTION',
          entityId: actionId,
          action: 'STRATEGIC_ACTION_DELETED',
          previousValues: { code: existing.code, title: existing.title },
        },
        tx,
      );
    });

    return { deleted: true };
  }
}

@ApiTags('Planejamento Estratégico')
@ApiBearerAuth()
@Controller('strategic-plans')
export class StrategyController {
  constructor(@Inject(StrategyService) private readonly service: StrategyService) {}

  @Get()
  @ApiOperation({ summary: 'Listar planejamentos estratégicos' })
  list(@Query('status') status?: string, @Query('q') q?: string) {
    return this.service.listPlans({ status, q });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhar planejamento estratégico (Participantes, SWOT, Objetivos BSC e Ações)' })
  detail(@Param('id') id: string) {
    return this.service.getPlanDetail(id);
  }

  @Post()
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Criar planejamento estratégico' })
  create(@Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createPlan(body, user);
  }

  @Patch(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar dados gerais do planejamento estratégico' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.service.updatePlan(id, body);
  }

  @Delete(':id')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Excluir planejamento estratégico' })
  remove(@Param('id') id: string) {
    return this.service.deletePlan(id);
  }

  // Participantes
  @Post(':id/participants')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Adicionar participante ao planejamento' })
  addParticipant(@Param('id') id: string, @Body() body: any) {
    return this.service.addParticipant(id, body);
  }

  @Patch(':id/participants/:participantId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar participante do planejamento' })
  updateParticipant(
    @Param('id') id: string,
    @Param('participantId') participantId: string,
    @Body() body: any,
  ) {
    return this.service.updateParticipant(id, participantId, body);
  }

  @Delete(':id/participants/:participantId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remover participante do planejamento' })
  deleteParticipant(@Param('id') id: string, @Param('participantId') participantId: string) {
    return this.service.deleteParticipant(id, participantId);
  }

  // Matriz SWOT
  @Post(':id/swot')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Adicionar item na Matriz SWOT' })
  addSwot(@Param('id') id: string, @Body() body: any) {
    return this.service.addSwotItem(id, body);
  }

  @Patch(':id/swot/:swotId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar item da Matriz SWOT' })
  updateSwot(@Param('id') id: string, @Param('swotId') swotId: string, @Body() body: any) {
    return this.service.updateSwotItem(id, swotId, body);
  }

  @Delete(':id/swot/:swotId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remover item da Matriz SWOT' })
  deleteSwot(@Param('id') id: string, @Param('swotId') swotId: string) {
    return this.service.deleteSwotItem(id, swotId);
  }

  // Objetivos (BSC)
  @Post(':id/objectives')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Adicionar objetivo estratégico com perspectiva BSC' })
  addObjective(@Param('id') id: string, @Body() body: any) {
    return this.service.addObjective(id, body);
  }

  @Patch(':id/objectives/:objectiveId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar objetivo estratégico' })
  updateObjective(
    @Param('id') id: string,
    @Param('objectiveId') objectiveId: string,
    @Body() body: any,
  ) {
    return this.service.updateObjective(id, objectiveId, body);
  }

  @Delete(':id/objectives/:objectiveId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remover objetivo estratégico' })
  deleteObjective(@Param('id') id: string, @Param('objectiveId') objectiveId: string) {
    return this.service.deleteObjective(id, objectiveId);
  }

  // Planos de Ação
  @Post(':id/objectives/:objectiveId/actions')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Adicionar plano de ação vinculado a um objetivo' })
  addAction(
    @Param('id') id: string,
    @Param('objectiveId') objectiveId: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.addActionPlan(id, objectiveId, body, user);
  }

  @Patch(':id/actions/:actionId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar plano de ação' })
  updateAction(
    @Param('id') id: string,
    @Param('actionId') actionId: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateActionPlan(id, actionId, body, user);
  }

  @Delete(':id/actions/:actionId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remover plano de ação' })
  deleteAction(@Param('id') id: string, @Param('actionId') actionId: string) {
    return this.service.deleteActionPlan(id, actionId);
  }
}

@ApiTags('Planos de Ação Estratégicos')
@ApiBearerAuth()
@Controller('strategic-actions')
export class StrategicActionsController {
  constructor(@Inject(StrategyService) private readonly service: StrategyService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todos os planos de ação (estratégicos e avulsos)' })
  list(
    @Query('q') q?: string,
    @Query('planId') planId?: string,
    @Query('objectiveId') objectiveId?: string,
    @Query('bscPerspective') bscPerspective?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('originType') originType?: string,
    @Query('departmentId') departmentId?: string,
    @Query('responsibleUserId') responsibleUserId?: string,
    @Query('overdueOnly') overdueOnly?: string,
  ) {
    return this.service.listAllActions({
      q,
      planId,
      objectiveId,
      bscPerspective,
      status,
      priority,
      originType,
      departmentId,
      responsibleUserId,
      overdueOnly,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhar plano de ação e seu histórico de acompanhamentos' })
  detail(@Param('id') id: string) {
    return this.service.getActionDetail(id);
  }

  @Post()
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Criar novo plano de ação (vinculado a planejamento ou independente)' })
  create(@Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createStandaloneAction(body, user);
  }

  @Patch(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar plano de ação' })
  update(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateStandaloneAction(id, body, user);
  }

  @Post(':id/updates')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Registrar acompanhamento / check-in de monitoramento do plano de ação' })
  addUpdate(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.addActionUpdate(id, body, user);
  }

  @Delete(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Excluir plano de ação' })
  remove(@Param('id') id: string) {
    return this.service.deleteStandaloneAction(id);
  }
}

@Module({
  controllers: [StrategyController, StrategicActionsController],
  providers: [StrategyService],
  exports: [StrategyService],
})
export class StrategyModule {}
