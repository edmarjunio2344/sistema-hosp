import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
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
import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import {
  NC_ACTION_STATUSES,
  NC_CLASSIFICATIONS,
  NC_EFFECTIVENESS_RESULTS,
  NC_RISK_LEVELS,
  NC_ROOT_CAUSE_METHODS,
  NcActionStatus,
  NcClassification,
  NcEffectivenessResult,
  NcRiskLevel,
  NcRootCauseMethod,
  NcStage,
  QualityActionPlanDto,
  QualityEvidenceDto,
  QualityRecordDetailDto,
  QualityRecordSummaryDto,
  QualityTimelineDto,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';
import { AttachmentsModule } from '../attachments/attachments.module';
import { StorageService } from '../attachments/storage.service';
import { AuthenticatedUser, CurrentUser, getAllowedDepartmentIds } from '../../common/decorators';

const MAX_EVIDENCE_BYTES = 25 * 1024 * 1024;

@Injectable()
export class QualityService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(NotificationsService) private readonly notificationsService: NotificationsService,
    @Inject(StorageService) private readonly storageService: StorageService,
  ) {}

  private async getQualityDepartmentId(): Promise<string | null> {
    const res = await this.db.query<{ id: string }>(
      `SELECT id FROM departments WHERE code = 'QUA' OR LOWER(name) = 'qualidade' LIMIT 1`,
    );
    return res.rows[0]?.id || null;
  }

  private async isQualityMember(user: AuthenticatedUser): Promise<boolean> {
    if (user.role === 'ADMIN') return true;
    if (user.role === 'FUNCIONARIO' || user.role === 'AUDITOR') return false;
    const qId = await this.getQualityDepartmentId();
    if (!qId) return false;
    return getAllowedDepartmentIds(user).includes(qId);
  }

  private async getQualityTeamUserIds(): Promise<string[]> {
    const qId = await this.getQualityDepartmentId();
    const res = await this.db.query<{ id: string }>(
      `SELECT DISTINCT u.id
       FROM users u
       LEFT JOIN user_department_access uda ON uda.user_id = u.id
       WHERE u.is_active = true
         AND (
           u.role = 'ADMIN'
           ${qId ? 'OR u.department_id = $1 OR uda.department_id = $1' : ''}
         )`,
      qId ? [qId] : [],
    );
    return res.rows.map((r) => r.id);
  }

  private async notifyUsers(
    userIds: Array<string | null | undefined>,
    payload: {
      type: 'DUE_SOON' | 'OVERDUE' | 'ASSIGNED' | 'COMMENTED' | 'TRAINING_PUBLISHED';
      title: string;
      body: string;
      linkUrl: string;
    },
    excludeUserId?: string,
  ) {
    const unique = Array.from(new Set(userIds.filter((id): id is string => Boolean(id && id !== excludeUserId))));
    for (const userId of unique) {
      await this.notificationsService.notifyUser({
        userId,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        linkUrl: payload.linkUrl,
        sendEmail: true,
      });
    }
  }

  private async nextCode(tx: any): Promise<string> {
    const year = new Date().getUTCFullYear();
    const seqRes = await tx.query(
      `INSERT INTO nc_counters (year, last_number) VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE SET last_number = nc_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    const num = seqRes.rows[0].last_number;
    return `RNC-${year}-${String(num).padStart(4, '0')}`;
  }

  private async addTimeline(
    tx: any,
    params: {
      qualityRecordId: string;
      actorId: string | null;
      actorLabel: string;
      action: string;
      fromStage: NcStage | null;
      toStage: NcStage | null;
      notes?: string | null;
    },
  ) {
    await tx.query(
      `INSERT INTO quality_timeline (quality_record_id, actor_id, actor_label, action, from_stage, to_stage, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        params.qualityRecordId,
        params.actorId,
        params.actorLabel,
        params.action,
        params.fromStage,
        params.toStage,
        params.notes || null,
      ],
    );
  }

  private mapSummary(r: any): QualityRecordSummaryDto {
    return {
      id: r.id,
      code: r.code,
      title: r.title,
      occurrenceLocation: r.occurrence_location || null,
      occurrenceDate: r.occurrence_date ? new Date(r.occurrence_date).toISOString() : null,
      isAnonymous: Boolean(r.is_anonymous),
      reporterName: r.is_anonymous ? null : r.reporter_name || null,
      stage: r.stage,
      classification: r.classification || null,
      riskLevel: r.risk_level || null,
      targetDepartmentId: r.target_department_id || null,
      targetDepartmentName: r.target_department_name || null,
      responsibleUserId: r.responsible_user_id || null,
      responsibleUserName: r.responsible_user_name || null,
      responseDueDate: r.response_due_date ? new Date(r.response_due_date).toISOString() : null,
      effectivenessDueDate: r.effectiveness_due_date
        ? new Date(r.effectiveness_due_date).toISOString()
        : null,
      effectivenessResult: r.effectiveness_result || null,
      actionPlansCount: Number(r.action_plans_count || 0),
      actionPlansCompleted: Number(r.action_plans_completed || 0),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async list(
    user: AuthenticatedUser,
    filters: {
      stage?: string;
      riskLevel?: string;
      classification?: string;
      departmentId?: string;
      mine?: string;
      q?: string;
    },
  ): Promise<{ isQualityMember: boolean; items: QualityRecordSummaryDto[] }> {
    const isQuality = await this.isQualityMember(user);
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!isQuality && user.role !== 'AUDITOR') {
      params.push(user.id);
      const uIdx = params.length;
      if (user.role === 'FUNCIONARIO') {
        // Colaborador visualiza apenas as RNCs que ele mesmo abriu (inclusive anônimas) ou que foram atribuídas a ele
        conditions.push(
          `(qr.reporter_id = $${uIdx} OR qr.anonymous_creator_id = $${uIdx} OR qr.responsible_user_id = $${uIdx})`,
        );
      } else {
        const allowed = getAllowedDepartmentIds(user);
        if (allowed.length > 0) {
          params.push(allowed);
          conditions.push(
            `(qr.target_department_id = ANY($${params.length}::uuid[]) OR qr.responsible_user_id = $${uIdx} OR qr.reporter_id = $${uIdx} OR qr.anonymous_creator_id = $${uIdx})`,
          );
        } else {
          conditions.push(
            `(qr.responsible_user_id = $${uIdx} OR qr.reporter_id = $${uIdx} OR qr.anonymous_creator_id = $${uIdx})`,
          );
        }
      }
    }

    if (filters.stage) {
      params.push(filters.stage);
      conditions.push(`qr.stage = $${params.length}`);
    }
    if (filters.riskLevel) {
      params.push(filters.riskLevel);
      conditions.push(`qr.risk_level = $${params.length}`);
    }
    if (filters.classification) {
      params.push(filters.classification);
      conditions.push(`qr.classification = $${params.length}`);
    }
    if (filters.departmentId) {
      params.push(filters.departmentId);
      conditions.push(`qr.target_department_id = $${params.length}`);
    }
    if (filters.mine === 'true') {
      params.push(user.id);
      conditions.push(`(qr.responsible_user_id = $${params.length} OR qr.reporter_id = $${params.length})`);
    }
    if (filters.q?.trim()) {
      params.push(`%${filters.q.trim()}%`);
      conditions.push(
        `(qr.code ILIKE $${params.length} OR qr.title ILIKE $${params.length} OR qr.description ILIKE $${params.length})`,
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db.query<any>(
      `SELECT qr.*,
              rep.name AS reporter_name,
              td.name AS target_department_name,
              resp.name AS responsible_user_name,
              (SELECT COUNT(*) FROM quality_action_plans ap WHERE ap.quality_record_id = qr.id) AS action_plans_count,
              (SELECT COUNT(*) FROM quality_action_plans ap WHERE ap.quality_record_id = qr.id AND ap.status = 'CONCLUIDA') AS action_plans_completed
       FROM quality_records qr
       LEFT JOIN users rep ON rep.id = qr.reporter_id
       LEFT JOIN departments td ON td.id = qr.target_department_id
       LEFT JOIN users resp ON resp.id = qr.responsible_user_id
       ${where}
       ORDER BY qr.created_at DESC`,
      params,
    );

    return {
      isQualityMember: isQuality,
      items: res.rows.map((r) => this.mapSummary(r)),
    };
  }

  async getById(id: string, user: AuthenticatedUser): Promise<QualityRecordDetailDto> {
    const isQuality = await this.isQualityMember(user);
    const res = await this.db.query<any>(
      `SELECT qr.*,
              rep.name AS reporter_name,
              td.name AS target_department_name,
              resp.name AS responsible_user_name,
              tri.name AS triaged_by_name,
              val.name AS validated_by_name,
              eff.name AS effectiveness_checked_by_name,
              (SELECT COUNT(*) FROM quality_action_plans ap WHERE ap.quality_record_id = qr.id) AS action_plans_count,
              (SELECT COUNT(*) FROM quality_action_plans ap WHERE ap.quality_record_id = qr.id AND ap.status = 'CONCLUIDA') AS action_plans_completed
       FROM quality_records qr
       LEFT JOIN users rep ON rep.id = qr.reporter_id
       LEFT JOIN departments td ON td.id = qr.target_department_id
       LEFT JOIN users resp ON resp.id = qr.responsible_user_id
       LEFT JOIN users tri ON tri.id = qr.triaged_by_id
       LEFT JOIN users val ON val.id = qr.validated_by_id
       LEFT JOIN users eff ON eff.id = qr.effectiveness_checked_by_id
       WHERE qr.id = $1`,
      [id],
    );
    if (res.rows.length === 0) throw new NotFoundException('Registro de Qualidade não encontrado.');
    const r = res.rows[0];

    if (!isQuality && user.role !== 'AUDITOR') {
      const allowed = getAllowedDepartmentIds(user);
      const canSee =
        r.responsible_user_id === user.id ||
        r.reporter_id === user.id ||
        r.anonymous_creator_id === user.id ||
        (user.role !== 'FUNCIONARIO' &&
          r.target_department_id &&
          allowed.includes(r.target_department_id));
      if (!canSee) {
        throw new ForbiddenException('Sem permissão para visualizar este registro de Qualidade.');
      }
    }

    const [plansRes, evRes, tlRes] = await Promise.all([
      this.db.query<any>(
        `SELECT ap.*, u.name AS who_user_name
         FROM quality_action_plans ap
         LEFT JOIN users u ON u.id = ap.who_user_id
         WHERE ap.quality_record_id = $1
         ORDER BY ap.created_at ASC`,
        [id],
      ),
      this.db.query<any>(
        `SELECT ev.*, u.name AS uploaded_by_name
         FROM quality_evidences ev
         LEFT JOIN users u ON u.id = ev.uploaded_by_id
         WHERE ev.quality_record_id = $1
         ORDER BY ev.created_at DESC`,
        [id],
      ),
      this.db.query<any>(
        `SELECT * FROM quality_timeline WHERE quality_record_id = $1 ORDER BY created_at ASC`,
        [id],
      ),
    ]);

    const actionPlans: QualityActionPlanDto[] = plansRes.rows.map((p) => ({
      id: p.id,
      qualityRecordId: p.quality_record_id,
      whatAction: p.what_action,
      whyReason: p.why_reason || null,
      whereLocation: p.where_location || null,
      howMethod: p.how_method || null,
      whoUserId: p.who_user_id || null,
      whoName: p.who_user_name || p.who_name || null,
      whenDueDate: p.when_due_date ? new Date(p.when_due_date).toISOString() : null,
      status: p.status,
      evidenceNotes: p.evidence_notes || null,
      completedAt: p.completed_at ? new Date(p.completed_at).toISOString() : null,
      createdAt: new Date(p.created_at).toISOString(),
    }));

    const evidences: QualityEvidenceDto[] = evRes.rows.map((e) => ({
      id: e.id,
      qualityRecordId: e.quality_record_id,
      actionPlanId: e.action_plan_id || null,
      stage: e.stage,
      originalName: e.original_name,
      mimeType: e.mime_type,
      sizeBytes: Number(e.size_bytes),
      uploadedByName: e.uploaded_by_id ? e.uploaded_by_name || null : 'Anônimo',
      createdAt: new Date(e.created_at).toISOString(),
    }));

    const timeline: QualityTimelineDto[] = tlRes.rows.map((t) => ({
      id: t.id,
      actorLabel: t.actor_label,
      action: t.action,
      fromStage: t.from_stage || null,
      toStage: t.to_stage || null,
      notes: t.notes || null,
      createdAt: new Date(t.created_at).toISOString(),
    }));

    return {
      ...this.mapSummary(r),
      description: r.description,
      immediateAction: r.immediate_action || null,
      triageNotes: r.triage_notes || null,
      triagedByName: r.triaged_by_name || null,
      triagedAt: r.triaged_at ? new Date(r.triaged_at).toISOString() : null,
      rootCauseMethod: r.root_cause_method || null,
      rootCauseData: r.root_cause_data || {},
      rootCauseSummary: r.root_cause_summary || null,
      analysisSubmittedAt: r.analysis_submitted_at
        ? new Date(r.analysis_submitted_at).toISOString()
        : null,
      validationNotes: r.validation_notes || null,
      validatedByName: r.validated_by_name || null,
      validatedAt: r.validated_at ? new Date(r.validated_at).toISOString() : null,
      executionNotes: r.execution_notes || null,
      executionCompletedAt: r.execution_completed_at
        ? new Date(r.execution_completed_at).toISOString()
        : null,
      effectivenessNotes: r.effectiveness_notes || null,
      effectivenessCheckedByName: r.effectiveness_checked_by_name || null,
      effectivenessCheckedAt: r.effectiveness_checked_at
        ? new Date(r.effectiveness_checked_at).toISOString()
        : null,
      isQualityMember: isQuality,
      actionPlans,
      evidences,
      timeline,
    };
  }

  async create(
    dto: {
      title: string;
      description: string;
      occurrenceLocation?: string;
      occurrenceDate?: string;
      isAnonymous?: boolean;
    },
    user: AuthenticatedUser,
  ): Promise<QualityRecordDetailDto> {
    if (!dto.title?.trim() || dto.title.trim().length < 5) {
      throw new BadRequestException('O título deve ter pelo menos 5 caracteres.');
    }
    if (!dto.description?.trim() || dto.description.trim().length < 10) {
      throw new BadRequestException('Descreva o ocorrido com pelo menos 10 caracteres.');
    }
    const isAnon = Boolean(dto.isAnonymous);

    const created = await this.db.transaction(async (tx) => {
      const code = await this.nextCode(tx);
      const ins = await tx.query<any>(
        `INSERT INTO quality_records (
          code, title, description, occurrence_location, occurrence_date,
          is_anonymous, reporter_id, anonymous_creator_id, stage
        ) VALUES ($1, $2, $3, $4, $5::timestamptz, $6, $7, $8, 'TRIAGEM_QUALIDADE')
        RETURNING *`,
        [
          code,
          dto.title.trim(),
          dto.description.trim(),
          dto.occurrenceLocation?.trim() || null,
          dto.occurrenceDate || null,
          isAnon,
          isAnon ? null : user.id,
          isAnon ? user.id : null,
        ],
      );
      const row = ins.rows[0];

      await this.addTimeline(tx, {
        qualityRecordId: row.id,
        actorId: isAnon ? null : user.id,
        actorLabel: isAnon ? 'Colaborador Anônimo' : user.name,
        action: 'ABERTURA',
        fromStage: null,
        toStage: 'TRIAGEM_QUALIDADE',
        notes: isAnon
          ? 'Registro aberto em modo anônimo e encaminhado à caixa de entrada da Qualidade.'
          : 'Registro aberto e encaminhado à caixa de entrada da Qualidade.',
      });

      return row;
    });

    const qualityUsers = await this.getQualityTeamUserIds();
    await this.notifyUsers(qualityUsers, {
      type: 'ASSIGNED',
      title: `Nova Não Conformidade (RNC) aberta: ${created.code}`,
      body: `${isAnon ? 'Registro Anônimo' : user.name}: "${created.title}" — aguardando triagem da Qualidade.`,
      linkUrl: `/quality/${created.id}`,
    });

    return this.getById(created.id, user);
  }

  async triage(
    id: string,
    dto: {
      classification: NcClassification;
      riskLevel: NcRiskLevel;
      immediateAction?: string;
      triageNotes?: string;
      targetDepartmentId: string;
      responsibleUserId?: string | null;
      responseDueDate?: string | null;
    },
    user: AuthenticatedUser,
  ): Promise<QualityRecordDetailDto> {
    if (!(await this.isQualityMember(user))) {
      throw new ForbiddenException('Apenas o Setor de Qualidade ou Administrador pode realizar a triagem.');
    }
    if (!NC_CLASSIFICATIONS.includes(dto.classification)) {
      throw new BadRequestException('Classificação inválida.');
    }
    if (!NC_RISK_LEVELS.includes(dto.riskLevel)) {
      throw new BadRequestException('Nível de risco inválido.');
    }
    if (!dto.targetDepartmentId) {
      throw new BadRequestException('Selecione o setor envolvido para encaminhamento.');
    }

    const cur = await this.db.query<any>('SELECT * FROM quality_records WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Registro não encontrado.');
    const prev = cur.rows[0];

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_records
         SET classification = $1,
             risk_level = $2,
             immediate_action = $3,
             triage_notes = $4,
             target_department_id = $5,
             responsible_user_id = $6,
             response_due_date = $7::timestamptz,
             triaged_by_id = $8,
             triaged_at = clock_timestamp(),
             stage = 'AGUARDANDO_ANALISE_SETOR',
             updated_at = clock_timestamp()
         WHERE id = $9`,
        [
          dto.classification,
          dto.riskLevel,
          dto.immediateAction?.trim() || null,
          dto.triageNotes?.trim() || null,
          dto.targetDepartmentId,
          dto.responsibleUserId || null,
          dto.responseDueDate || null,
          user.id,
          id,
        ],
      );

      await this.addTimeline(tx, {
        qualityRecordId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'TRIAGEM_ENCAMINHAMENTO',
        fromStage: prev.stage,
        toStage: 'AGUARDANDO_ANALISE_SETOR',
        notes: `Classificação: ${dto.classification} | Risco: ${dto.riskLevel}${dto.immediateAction ? ` | Contenção: ${dto.immediateAction}` : ''}`,
      });

      await this.auditService.record(
        {
          entityType: 'QUALITY_RECORD',
          entityId: id,
          action: 'TRIAGE',
          newValues: { classification: dto.classification, riskLevel: dto.riskLevel, targetDepartmentId: dto.targetDepartmentId },
        },
        tx,
      );
    });

    if (dto.responsibleUserId) {
      await this.notifyUsers(
        [dto.responsibleUserId],
        {
          type: 'ASSIGNED',
          title: `RNC encaminhada para análise: ${prev.code}`,
          body: `A Qualidade encaminhou "${prev.title}" para sua investigação e plano de ação.`,
          linkUrl: `/quality/${id}`,
        },
        user.id,
      );
    } else {
      const deptUsers = await this.db.query<{ id: string }>(
        `SELECT DISTINCT u.id FROM users u
         LEFT JOIN user_department_access uda ON uda.user_id = u.id
         WHERE u.is_active = true AND u.role IN ('GESTOR', 'ADMIN')
           AND (u.department_id = $1 OR uda.department_id = $1)`,
        [dto.targetDepartmentId],
      );
      await this.notifyUsers(
        deptUsers.rows.map((r) => r.id),
        {
          type: 'ASSIGNED',
          title: `Nova RNC para o setor: ${prev.code}`,
          body: `A Qualidade encaminhou "${prev.title}" para o seu setor.`,
          linkUrl: `/quality/${id}`,
        },
        user.id,
      );
    }

    return this.getById(id, user);
  }

  async submitAnalysis(
    id: string,
    dto: {
      rootCauseMethod: NcRootCauseMethod;
      rootCauseData: Record<string, any>;
      rootCauseSummary: string;
      actionPlans: Array<{
        whatAction: string;
        whyReason?: string;
        whereLocation?: string;
        howMethod?: string;
        whoUserId?: string | null;
        whoName?: string | null;
        whenDueDate?: string | null;
      }>;
    },
    user: AuthenticatedUser,
  ): Promise<QualityRecordDetailDto> {
    if (user.role === 'FUNCIONARIO' || user.role === 'AUDITOR') {
      throw new ForbiddenException(
        'Perfil Colaborador não pode realizar análise de causa raiz ou plano de ação; apenas abrir a RNC e acompanhar a evolução.',
      );
    }
    const cur = await this.db.query<any>('SELECT * FROM quality_records WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Registro não encontrado.');
    const prev = cur.rows[0];

    const isQuality = await this.isQualityMember(user);
    const allowed = getAllowedDepartmentIds(user);
    const canAnalyze =
      isQuality ||
      prev.responsible_user_id === user.id ||
      (prev.target_department_id && allowed.includes(prev.target_department_id));
    if (!canAnalyze) {
      throw new ForbiddenException('Sem permissão para responder a análise desta RNC.');
    }
    if (!NC_ROOT_CAUSE_METHODS.includes(dto.rootCauseMethod)) {
      throw new BadRequestException('Método de causa raiz inválido.');
    }
    if (!dto.rootCauseSummary?.trim()) {
      throw new BadRequestException('Informe a conclusão da causa raiz.');
    }
    if (!Array.isArray(dto.actionPlans) || dto.actionPlans.length === 0) {
      throw new BadRequestException('Adicione pelo menos uma ação corretiva (5W2H) no plano de ação.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_records
         SET root_cause_method = $1,
             root_cause_data = $2::jsonb,
             root_cause_summary = $3,
             analysis_submitted_at = clock_timestamp(),
             stage = 'AGUARDANDO_VALIDACAO_QUALIDADE',
             updated_at = clock_timestamp()
         WHERE id = $4`,
        [
          dto.rootCauseMethod,
          JSON.stringify(dto.rootCauseData || {}),
          dto.rootCauseSummary.trim(),
          id,
        ],
      );

      await tx.query('DELETE FROM quality_action_plans WHERE quality_record_id = $1', [id]);
      for (const ap of dto.actionPlans) {
        if (!ap.whatAction?.trim()) continue;
        await tx.query(
          `INSERT INTO quality_action_plans (
            quality_record_id, what_action, why_reason, where_location,
            how_method, who_user_id, who_name, when_due_date, status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, 'PENDENTE')`,
          [
            id,
            ap.whatAction.trim(),
            ap.whyReason?.trim() || null,
            ap.whereLocation?.trim() || null,
            ap.howMethod?.trim() || null,
            ap.whoUserId || null,
            ap.whoName?.trim() || null,
            ap.whenDueDate || null,
          ],
        );
      }

      await this.addTimeline(tx, {
        qualityRecordId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'ENVIO_ANALISE_PLANO',
        fromStage: prev.stage,
        toStage: 'AGUARDANDO_VALIDACAO_QUALIDADE',
        notes: `Causa raiz (${dto.rootCauseMethod}) e ${dto.actionPlans.length} ação(ões) 5W2H enviadas para validação da Qualidade.`,
      });
    });

    const qualityUsers = await this.getQualityTeamUserIds();
    await this.notifyUsers(
      qualityUsers,
      {
        type: 'COMMENTED',
        title: `Plano de ação enviado para validação: ${prev.code}`,
        body: `${user.name} enviou a causa raiz e o plano 5W2H de "${prev.title}".`,
        linkUrl: `/quality/${id}`,
      },
      user.id,
    );

    return this.getById(id, user);
  }

  async validateAnalysis(
    id: string,
    dto: {
      decision: 'APROVAR' | 'DEVOLVER';
      validationNotes?: string;
      effectivenessDays?: number;
    },
    user: AuthenticatedUser,
  ): Promise<QualityRecordDetailDto> {
    if (!(await this.isQualityMember(user))) {
      throw new ForbiddenException('Apenas o Setor de Qualidade pode validar o plano de ação.');
    }
    const cur = await this.db.query<any>('SELECT * FROM quality_records WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Registro não encontrado.');
    const prev = cur.rows[0];

    if (dto.decision === 'DEVOLVER' && !dto.validationNotes?.trim()) {
      throw new BadRequestException('Informe o motivo / orientação para devolução ao responsável.');
    }

    const nextStage: NcStage =
      dto.decision === 'APROVAR' ? 'EM_EXECUCAO' : 'DEVOLVIDA_AJUSTE';
    const effDays = Number(dto.effectivenessDays || 30);
    const effDue =
      dto.decision === 'APROVAR'
        ? new Date(Date.now() + effDays * 86400_000).toISOString()
        : null;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_records
         SET stage = $1,
             validation_notes = $2,
             validated_by_id = $3,
             validated_at = clock_timestamp(),
             effectiveness_due_date = COALESCE($4::timestamptz, effectiveness_due_date),
             updated_at = clock_timestamp()
         WHERE id = $5`,
        [nextStage, dto.validationNotes?.trim() || null, user.id, effDue, id],
      );

      await this.addTimeline(tx, {
        qualityRecordId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: dto.decision === 'APROVAR' ? 'VALIDACAO_APROVADA' : 'VALIDACAO_DEVOLVIDA',
        fromStage: prev.stage,
        toStage: nextStage,
        notes:
          dto.validationNotes?.trim() ||
          (dto.decision === 'APROVAR'
            ? `Plano aprovado pela Qualidade. Execução liberada (eficácia prevista em ${effDays} dias).`
            : 'Devolvida para complementação.'),
      });
    });

    await this.notifyUsers(
      [prev.responsible_user_id],
      {
        type: 'COMMENTED',
        title:
          dto.decision === 'APROVAR'
            ? `Plano aprovado — iniciar execução: ${prev.code}`
            : `RNC devolvida para ajuste: ${prev.code}`,
        body:
          dto.validationNotes?.trim() ||
          (dto.decision === 'APROVAR'
            ? `A Qualidade aprovou o plano de "${prev.title}". Execute e anexe as evidências.`
            : `A Qualidade solicitou ajustes em "${prev.title}".`),
        linkUrl: `/quality/${id}`,
      },
      user.id,
    );

    return this.getById(id, user);
  }

  async updateActionStatus(
    id: string,
    actionId: string,
    dto: { status: NcActionStatus; evidenceNotes?: string },
    user: AuthenticatedUser,
  ): Promise<QualityRecordDetailDto> {
    if (user.role === 'FUNCIONARIO' || user.role === 'AUDITOR') {
      throw new ForbiddenException(
        'Perfil Colaborador não pode alterar ações do plano de ação; apenas acompanhar a evolução da RNC.',
      );
    }
    if (!NC_ACTION_STATUSES.includes(dto.status)) {
      throw new BadRequestException('Status de ação inválido.');
    }
    const cur = await this.db.query<any>('SELECT * FROM quality_records WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Registro não encontrado.');
    const prev = cur.rows[0];
    const isQuality = await this.isQualityMember(user);
    const allowed = getAllowedDepartmentIds(user);
    const canAct =
      isQuality ||
      prev.responsible_user_id === user.id ||
      (prev.target_department_id && allowed.includes(prev.target_department_id));
    if (!canAct) {
      throw new ForbiddenException('Sem permissão para atualizar ações desta RNC.');
    }

    await this.db.query(
      `UPDATE quality_action_plans
       SET status = $1,
           evidence_notes = COALESCE($2, evidence_notes),
           completed_at = CASE WHEN $1 = 'CONCLUIDA' THEN clock_timestamp() ELSE NULL END,
           updated_at = clock_timestamp()
       WHERE id = $3 AND quality_record_id = $4`,
      [dto.status, dto.evidenceNotes?.trim() || null, actionId, id],
    );

    return this.getById(id, user);
  }

  async completeExecution(
    id: string,
    dto: { executionNotes?: string; effectivenessDays?: number },
    user: AuthenticatedUser,
  ): Promise<QualityRecordDetailDto> {
    if (user.role === 'FUNCIONARIO' || user.role === 'AUDITOR') {
      throw new ForbiddenException(
        'Perfil Colaborador não pode concluir execução de RNC; apenas acompanhar a evolução.',
      );
    }
    const cur = await this.db.query<any>('SELECT * FROM quality_records WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Registro não encontrado.');
    const prev = cur.rows[0];
    const isQuality = await this.isQualityMember(user);
    const allowed = getAllowedDepartmentIds(user);
    const canExecute =
      isQuality ||
      prev.responsible_user_id === user.id ||
      (prev.target_department_id && allowed.includes(prev.target_department_id));
    if (!canExecute) {
      throw new ForbiddenException('Sem permissão para concluir a execução desta RNC.');
    }

    const effDays = Number(dto.effectivenessDays || 30);
    const effDue =
      prev.effectiveness_due_date ||
      new Date(Date.now() + effDays * 86400_000).toISOString();

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_records
         SET stage = 'VERIFICACAO_EFICACIA',
             execution_notes = $1,
             execution_completed_at = clock_timestamp(),
             effectiveness_due_date = $2::timestamptz,
             updated_at = clock_timestamp()
         WHERE id = $3`,
        [dto.executionNotes?.trim() || null, effDue, id],
      );

      await this.addTimeline(tx, {
        qualityRecordId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'EXECUCAO_CONCLUIDA',
        fromStage: prev.stage,
        toStage: 'VERIFICACAO_EFICACIA',
        notes: dto.executionNotes?.trim() || 'Execução concluída e enviada para verificação de eficácia pela Qualidade.',
      });
    });

    const qualityUsers = await this.getQualityTeamUserIds();
    await this.notifyUsers(
      qualityUsers,
      {
        type: 'DUE_SOON',
        title: `Execução concluída — verificar eficácia: ${prev.code}`,
        body: `${user.name} concluiu a execução de "${prev.title}".`,
        linkUrl: `/quality/${id}`,
      },
      user.id,
    );

    return this.getById(id, user);
  }

  async verifyEffectiveness(
    id: string,
    dto: { result: NcEffectivenessResult; effectivenessNotes: string },
    user: AuthenticatedUser,
  ): Promise<QualityRecordDetailDto> {
    if (!(await this.isQualityMember(user))) {
      throw new ForbiddenException('Apenas o Setor de Qualidade pode verificar a eficácia.');
    }
    if (!NC_EFFECTIVENESS_RESULTS.includes(dto.result)) {
      throw new BadRequestException('Resultado de eficácia inválido.');
    }
    if (!dto.effectivenessNotes?.trim()) {
      throw new BadRequestException('Registre o parecer da verificação de eficácia.');
    }

    const cur = await this.db.query<any>('SELECT * FROM quality_records WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Registro não encontrado.');
    const prev = cur.rows[0];

    const nextStage: NcStage =
      dto.result === 'EFICAZ' ? 'ENCERRADA' : 'AGUARDANDO_ANALISE_SETOR';

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_records
         SET stage = $1,
             effectiveness_result = $2,
             effectiveness_notes = $3,
             effectiveness_checked_by_id = $4,
             effectiveness_checked_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE id = $5`,
        [nextStage, dto.result, dto.effectivenessNotes.trim(), user.id, id],
      );

      await this.addTimeline(tx, {
        qualityRecordId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: dto.result === 'EFICAZ' ? 'ENCERRADA_EFICAZ' : 'REABERTA_INEFICAZ',
        fromStage: prev.stage,
        toStage: nextStage,
        notes: dto.effectivenessNotes.trim(),
      });
    });

    await this.notifyUsers(
      [prev.responsible_user_id, prev.is_anonymous ? null : prev.reporter_id],
      {
        type: 'COMMENTED',
        title:
          dto.result === 'EFICAZ'
            ? `RNC encerrada (Eficaz): ${prev.code}`
            : `RNC reaberta (Ineficaz): ${prev.code}`,
        body: dto.effectivenessNotes.trim(),
        linkUrl: `/quality/${id}`,
      },
      user.id,
    );

    return this.getById(id, user);
  }

  async uploadEvidence(
    id: string,
    file: Express.Multer.File,
    stage: 'ABERTURA' | 'CONTENCAO' | 'EXECUCAO' | 'EFICACIA',
    user: AuthenticatedUser,
    actionPlanId?: string,
  ): Promise<QualityEvidenceDto> {
    if (!file) throw new BadRequestException('Nenhum arquivo enviado.');
    if (file.size > MAX_EVIDENCE_BYTES) {
      throw new BadRequestException('Arquivo excede o limite de 25 MB.');
    }

    const cur = await this.db.query<any>('SELECT * FROM quality_records WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Registro de Qualidade não encontrado.');
    const rec = cur.rows[0];

    if (user.role === 'AUDITOR') {
      throw new ForbiddenException('Perfil Auditor é somente leitura.');
    }
    if (user.role === 'FUNCIONARIO') {
      const isCreator =
        rec.reporter_id === user.id || rec.anonymous_creator_id === user.id;
      if (stage !== 'ABERTURA' || !isCreator || rec.stage !== 'TRIAGEM_QUALIDADE') {
        throw new ForbiddenException(
          'Colaboradores podem anexar evidências apenas na abertura da própria RNC.',
        );
      }
    }

    const ext = path.extname(file.originalname || '') || '.bin';
    const key = `quality/${id}/${randomUUID()}${ext}`;
    await this.storageService.putObject(key, file.buffer, file.mimetype || 'application/octet-stream');

    const hideUploader = Boolean(rec.is_anonymous) && stage === 'ABERTURA';
    const ins = await this.db.query<any>(
      `INSERT INTO quality_evidences (
        quality_record_id, action_plan_id, stage, original_name, mime_type, size_bytes, storage_key, uploaded_by_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [
        id,
        actionPlanId || null,
        stage || 'EXECUCAO',
        file.originalname || 'evidencia',
        file.mimetype || 'application/octet-stream',
        file.size,
        key,
        hideUploader ? null : user.id,
      ],
    );
    const ev = ins.rows[0];

    return {
      id: ev.id,
      qualityRecordId: ev.quality_record_id,
      actionPlanId: ev.action_plan_id || null,
      stage: ev.stage,
      originalName: ev.original_name,
      mimeType: ev.mime_type,
      sizeBytes: Number(ev.size_bytes),
      uploadedByName: hideUploader ? 'Anônimo' : user.name,
      createdAt: new Date(ev.created_at).toISOString(),
    };
  }

  async downloadEvidence(evidenceId: string) {
    const res = await this.db.query<any>('SELECT * FROM quality_evidences WHERE id = $1', [
      evidenceId,
    ]);
    if (res.rows.length === 0) throw new NotFoundException('Evidência não encontrada.');
    const ev = res.rows[0];
    const buffer = await this.storageService.getObject(ev.storage_key);
    return {
      buffer,
      mimeType: ev.mime_type,
      originalName: ev.original_name,
    };
  }
}

@ApiTags('Qualidade / RNC')
@ApiBearerAuth()
@Controller('quality')
export class QualityController {
  constructor(@Inject(QualityService) private readonly qualityService: QualityService) {}

  @Get()
  @ApiOperation({ summary: 'Lista registros de Qualidade / Não Conformidades' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('stage') stage?: string,
    @Query('riskLevel') riskLevel?: string,
    @Query('classification') classification?: string,
    @Query('departmentId') departmentId?: string,
    @Query('mine') mine?: string,
    @Query('q') q?: string,
  ) {
    return this.qualityService.list(user, {
      stage,
      riskLevel,
      classification,
      departmentId,
      mine,
      q,
    });
  }

  @Get('evidences/:evidenceId/download')
  @ApiOperation({ summary: 'Download de evidência da Qualidade' })
  async downloadEvidence(
    @Param('evidenceId') evidenceId: string,
    @Res() res: Response,
  ) {
    const { buffer, mimeType, originalName } =
      await this.qualityService.downloadEvidence(evidenceId);
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(originalName)}"`,
    );
    res.send(buffer);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe completo da RNC (causa raiz, 5W2H, evidências e histórico)' })
  getById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.qualityService.getById(id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Registra nova ocorrência / não conformidade (identificada ou anônima)' })
  create(@Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.qualityService.create(body, user);
  }

  @Post(':id/triage')
  @ApiOperation({ summary: 'Etapa 2: Triagem pela Qualidade e encaminhamento ao setor/responsável' })
  triage(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.qualityService.triage(id, body, user);
  }

  @Post(':id/analysis')
  @ApiOperation({ summary: 'Etapa 3: Análise de Causa Raiz (5 Porquês / Ishikawa) e Plano 5W2H' })
  submitAnalysis(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.qualityService.submitAnalysis(id, body, user);
  }

  @Post(':id/validate')
  @ApiOperation({ summary: 'Etapa 4: Validação da Qualidade (aprovar ou devolver para ajuste)' })
  validate(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.qualityService.validateAnalysis(id, body, user);
  }

  @Patch(':id/actions/:actionId')
  @ApiOperation({ summary: 'Atualiza status de uma ação do plano 5W2H' })
  updateAction(
    @Param('id') id: string,
    @Param('actionId') actionId: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.qualityService.updateActionStatus(id, actionId, body, user);
  }

  @Post(':id/complete-execution')
  @ApiOperation({ summary: 'Etapa 5: Conclui execução do plano de ação e envia para verificação de eficácia' })
  completeExecution(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.qualityService.completeExecution(id, body, user);
  }

  @Post(':id/verify-effectiveness')
  @ApiOperation({ summary: 'Etapa 6: Verificação de eficácia pela Qualidade (encerrar ou reabrir)' })
  verifyEffectiveness(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.qualityService.verifyEffectiveness(id, body, user);
  }

  @Post(':id/evidences')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Anexa evidência na RNC (abertura, contenção, execução ou eficácia)' })
  uploadEvidence(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('stage') stage: 'ABERTURA' | 'CONTENCAO' | 'EXECUCAO' | 'EFICACIA',
    @Body('actionPlanId') actionPlanId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.qualityService.uploadEvidence(id, file, stage || 'EXECUCAO', user, actionPlanId);
  }
}

@Module({
  imports: [AttachmentsModule, NotificationsModule],
  controllers: [QualityController],
  providers: [QualityService],
  exports: [QualityService],
})
export class QualityModule {}
