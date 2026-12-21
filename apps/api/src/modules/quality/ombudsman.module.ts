import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DEMAND_PRIORITIES,
  DemandPriority,
  NC_ACTION_STATUSES,
  NcActionStatus,
  OMBUDSMAN_ACTION_TYPES,
  OMBUDSMAN_CHANNELS,
  OMBUDSMAN_CONTACT_CHANNELS,
  OMBUDSMAN_CONTACT_STATUSES,
  OMBUDSMAN_SATISFACTIONS,
  OMBUDSMAN_STAGES,
  OMBUDSMAN_TYPES,
  OmbudsmanActionDto,
  OmbudsmanActionType,
  OmbudsmanChannel,
  OmbudsmanContactChannel,
  OmbudsmanContactDto,
  OmbudsmanContactStatus,
  OmbudsmanDetailDto,
  OmbudsmanSatisfaction,
  OmbudsmanStage,
  OmbudsmanSummaryDto,
  OmbudsmanTimelineDto,
  OmbudsmanType,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';
import {
  AuthenticatedUser,
  CurrentUser,
  getAllowedDepartmentIds,
  Roles,
} from '../../common/decorators';

@Injectable()
export class OmbudsmanService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(NotificationsService) private readonly notificationsService: NotificationsService,
  ) {}

  private async getQualityDepartmentId(): Promise<string | null> {
    const res = await this.db.query<{ id: string }>(
      `SELECT id FROM departments WHERE code = 'QUA' OR LOWER(name) = 'qualidade' LIMIT 1`,
    );
    return res.rows[0]?.id || null;
  }

  private async isQualityMember(user: AuthenticatedUser): Promise<boolean> {
    if (user.role === 'ADMIN') return true;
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
         AND (u.role = 'ADMIN' ${qId ? 'OR u.department_id = $1 OR uda.department_id = $1' : ''})`,
      qId ? [qId] : [],
    );
    return res.rows.map((r) => r.id);
  }

  private async getDepartmentUserIds(departmentId: string): Promise<string[]> {
    const res = await this.db.query<{ id: string }>(
      `SELECT DISTINCT u.id
       FROM users u
       LEFT JOIN user_department_access uda ON uda.user_id = u.id
       WHERE u.is_active = true
         AND (u.department_id = $1 OR uda.department_id = $1)`,
      [departmentId],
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
    const unique = Array.from(
      new Set(userIds.filter((id): id is string => Boolean(id && id !== excludeUserId))),
    );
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
    const res = await tx.query(
      `INSERT INTO ombudsman_counters (year, last_number) VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE SET last_number = ombudsman_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    return `OUV-${year}-${String(res.rows[0].last_number).padStart(4, '0')}`;
  }

  private async addTimeline(
    tx: any,
    params: {
      ombudsmanId: string;
      actorId: string | null;
      actorLabel: string;
      action: string;
      fromStage: OmbudsmanStage | null;
      toStage: OmbudsmanStage | null;
      notes?: string | null;
    },
  ) {
    await tx.query(
      `INSERT INTO quality_ombudsman_timeline
         (ombudsman_id, actor_id, actor_label, action, from_stage, to_stage, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        params.ombudsmanId,
        params.actorId,
        params.actorLabel,
        params.action,
        params.fromStage,
        params.toStage,
        params.notes || null,
      ],
    );
  }

  private mapSummary(r: any): OmbudsmanSummaryDto {
    return {
      id: r.id,
      code: r.code,
      title: r.title,
      manifestationType: r.manifestation_type as OmbudsmanType,
      channel: r.channel as OmbudsmanChannel,
      priority: r.priority as DemandPriority,
      stage: r.stage as OmbudsmanStage,
      patientName: r.is_anonymous ? 'Paciente Anônimo' : r.patient_name,
      patientPhone: r.patient_phone || null,
      patientEmail: r.patient_email || null,
      patientRecordCode: r.patient_record_code || null,
      isAnonymous: Boolean(r.is_anonymous),
      processId: r.process_id || null,
      processCode: r.process_code || null,
      processName: r.process_name || null,
      departmentId: r.department_id || null,
      departmentName: r.department_name || null,
      responsibleUserId: r.responsible_user_id || null,
      responsibleUserName: r.responsible_user_name || null,
      occurrenceDate: r.occurrence_date ? new Date(r.occurrence_date).toISOString() : null,
      responseDueDate: r.response_due_date ? new Date(r.response_due_date).toISOString() : null,
      actionsCount: Number(r.actions_count || 0),
      actionsCompletedCount: Number(r.actions_completed_count || 0),
      contactsCount: Number(r.contacts_count || 0),
      hasSuccessfulContact: Number(r.successful_contacts_count || 0) > 0,
      patientSatisfaction: (r.patient_satisfaction || null) as OmbudsmanSatisfaction | null,
      closedAt: r.closed_at ? new Date(r.closed_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async list(
    user: AuthenticatedUser,
    filters: {
      stage?: string;
      manifestationType?: string;
      priority?: string;
      departmentId?: string;
      processId?: string;
      q?: string;
    },
  ): Promise<{ isQualityMember: boolean; items: OmbudsmanSummaryDto[] }> {
    const isQuality = await this.isQualityMember(user);
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!isQuality && user.role !== 'AUDITOR') {
      const allowed = getAllowedDepartmentIds(user);
      params.push(user.id);
      const uIdx = params.length;
      if (allowed.length > 0) {
        params.push(allowed);
        conditions.push(
          `(o.department_id = ANY($${params.length}::uuid[]) OR o.responsible_user_id = $${uIdx})`,
        );
      } else {
        conditions.push(`o.responsible_user_id = $${uIdx}`);
      }
    }

    if (filters.stage && OMBUDSMAN_STAGES.includes(filters.stage as OmbudsmanStage)) {
      params.push(filters.stage);
      conditions.push(`o.stage = $${params.length}`);
    }
    if (
      filters.manifestationType &&
      OMBUDSMAN_TYPES.includes(filters.manifestationType as OmbudsmanType)
    ) {
      params.push(filters.manifestationType);
      conditions.push(`o.manifestation_type = $${params.length}`);
    }
    if (filters.priority && DEMAND_PRIORITIES.includes(filters.priority as DemandPriority)) {
      params.push(filters.priority);
      conditions.push(`o.priority = $${params.length}`);
    }
    if (filters.departmentId) {
      params.push(filters.departmentId);
      conditions.push(`o.department_id = $${params.length}`);
    }
    if (filters.processId) {
      params.push(filters.processId);
      conditions.push(`o.process_id = $${params.length}`);
    }
    if (filters.q?.trim()) {
      params.push(`%${filters.q.trim()}%`);
      conditions.push(
        `(o.code ILIKE $${params.length}
          OR o.title ILIKE $${params.length}
          OR o.description ILIKE $${params.length}
          OR o.patient_name ILIKE $${params.length}
          OR COALESCE(o.patient_record_code, '') ILIKE $${params.length}
          OR COALESCE(p.code, '') ILIKE $${params.length}
          OR COALESCE(p.name, '') ILIKE $${params.length})`,
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db.query<any>(
      `SELECT o.*,
              p.code AS process_code,
              p.name AS process_name,
              d.name AS department_name,
              ru.name AS responsible_user_name,
              (SELECT COUNT(*) FROM quality_ombudsman_actions a WHERE a.ombudsman_id = o.id) AS actions_count,
              (SELECT COUNT(*) FROM quality_ombudsman_actions a WHERE a.ombudsman_id = o.id AND a.status = 'CONCLUIDA') AS actions_completed_count,
              (SELECT COUNT(*) FROM quality_ombudsman_contacts c WHERE c.ombudsman_id = o.id) AS contacts_count,
              (SELECT COUNT(*) FROM quality_ombudsman_contacts c WHERE c.ombudsman_id = o.id AND c.contact_status = 'REALIZADO_SUCESSO') AS successful_contacts_count
       FROM quality_ombudsman_records o
       LEFT JOIN quality_processes p ON p.id = o.process_id
       LEFT JOIN departments d ON d.id = o.department_id
       LEFT JOIN users ru ON ru.id = o.responsible_user_id
       ${where}
       ORDER BY o.created_at DESC`,
      params,
    );

    return {
      isQualityMember: isQuality,
      items: res.rows.map((r) => this.mapSummary(r)),
    };
  }

  async getById(id: string, user: AuthenticatedUser): Promise<OmbudsmanDetailDto> {
    const isQuality = await this.isQualityMember(user);
    const res = await this.db.query<any>(
      `SELECT o.*,
              p.code AS process_code,
              p.name AS process_name,
              d.name AS department_name,
              ru.name AS responsible_user_name,
              cu.name AS created_by_name,
              clu.name AS closed_by_name,
              (SELECT COUNT(*) FROM quality_ombudsman_actions a WHERE a.ombudsman_id = o.id) AS actions_count,
              (SELECT COUNT(*) FROM quality_ombudsman_actions a WHERE a.ombudsman_id = o.id AND a.status = 'CONCLUIDA') AS actions_completed_count,
              (SELECT COUNT(*) FROM quality_ombudsman_contacts c WHERE c.ombudsman_id = o.id) AS contacts_count,
              (SELECT COUNT(*) FROM quality_ombudsman_contacts c WHERE c.ombudsman_id = o.id AND c.contact_status = 'REALIZADO_SUCESSO') AS successful_contacts_count
       FROM quality_ombudsman_records o
       LEFT JOIN quality_processes p ON p.id = o.process_id
       LEFT JOIN departments d ON d.id = o.department_id
       LEFT JOIN users ru ON ru.id = o.responsible_user_id
       LEFT JOIN users cu ON cu.id = o.created_by_id
       LEFT JOIN users clu ON clu.id = o.closed_by_id
       WHERE o.id = $1
       LIMIT 1`,
      [id],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException('Manifestação da Ouvidoria não encontrada.');
    }

    const row = res.rows[0];
    if (!isQuality && user.role !== 'AUDITOR') {
      const allowed = getAllowedDepartmentIds(user);
      const canSee =
        row.responsible_user_id === user.id ||
        (row.department_id && allowed.includes(row.department_id));
      if (!canSee) {
        throw new ForbiddenException(
          'Você não tem permissão para visualizar esta manifestação da Ouvidoria.',
        );
      }
    }

    const [actRes, contactRes, timeRes] = await Promise.all([
      this.db.query<any>(
        `SELECT a.*, u.name AS responsible_user_name
         FROM quality_ombudsman_actions a
         LEFT JOIN users u ON u.id = a.responsible_user_id
         WHERE a.ombudsman_id = $1
         ORDER BY a.created_at ASC`,
        [id],
      ),
      this.db.query<any>(
        `SELECT c.*, u.name AS contacted_by_name
         FROM quality_ombudsman_contacts c
         LEFT JOIN users u ON u.id = c.contacted_by_id
         WHERE c.ombudsman_id = $1
         ORDER BY c.contacted_at DESC`,
        [id],
      ),
      this.db.query<any>(
        `SELECT * FROM quality_ombudsman_timeline
         WHERE ombudsman_id = $1
         ORDER BY created_at ASC`,
        [id],
      ),
    ]);

    const actions: OmbudsmanActionDto[] = actRes.rows.map((a) => ({
      id: a.id,
      ombudsmanId: a.ombudsman_id,
      actionType: a.action_type as OmbudsmanActionType,
      title: a.title,
      description: a.description || null,
      responsibleUserId: a.responsible_user_id || null,
      responsibleUserName: a.responsible_user_name || null,
      dueDate: a.due_date ? new Date(a.due_date).toISOString() : null,
      status: a.status as NcActionStatus,
      completionNotes: a.completion_notes || null,
      completedAt: a.completed_at ? new Date(a.completed_at).toISOString() : null,
      createdAt: new Date(a.created_at).toISOString(),
      updatedAt: new Date(a.updated_at).toISOString(),
    }));

    const contacts: OmbudsmanContactDto[] = contactRes.rows.map((c) => ({
      id: c.id,
      ombudsmanId: c.ombudsman_id,
      contactChannel: c.contact_channel as OmbudsmanContactChannel,
      contactStatus: c.contact_status as OmbudsmanContactStatus,
      contactedAt: new Date(c.contacted_at).toISOString(),
      summary: c.summary,
      patientSatisfaction: c.patient_satisfaction as OmbudsmanSatisfaction,
      contactedById: c.contacted_by_id || null,
      contactedByName: c.contacted_by_name || null,
      createdAt: new Date(c.created_at).toISOString(),
    }));

    const timeline: OmbudsmanTimelineDto[] = timeRes.rows.map((t) => ({
      id: t.id,
      actorLabel: t.actor_label,
      action: t.action,
      fromStage: (t.from_stage || null) as OmbudsmanStage | null,
      toStage: (t.to_stage || null) as OmbudsmanStage | null,
      notes: t.notes || null,
      createdAt: new Date(t.created_at).toISOString(),
    }));

    return {
      ...this.mapSummary(row),
      description: row.description,
      forwardingNotes: row.forwarding_notes || null,
      forwardedAt: row.forwarded_at ? new Date(row.forwarded_at).toISOString() : null,
      sectorAnalysis: row.sector_analysis || null,
      sectorAnalyzedAt: row.sector_analyzed_at
        ? new Date(row.sector_analyzed_at).toISOString()
        : null,
      closingNotes: row.closing_notes || null,
      createdByName: row.created_by_name || null,
      closedByName: row.closed_by_name || null,
      isQualityMember: isQuality,
      actions,
      contacts,
      timeline,
    };
  }

  private async ensureQualityOnly(user: AuthenticatedUser) {
    const isQuality = await this.isQualityMember(user);
    if (!isQuality) {
      throw new ForbiddenException(
        'Esta ação é exclusiva da equipe de Qualidade / Ouvidoria ou Administrador.',
      );
    }
  }

  private async ensureCanWorkOnRecord(record: OmbudsmanDetailDto, user: AuthenticatedUser) {
    const isQuality = await this.isQualityMember(user);
    if (isQuality) return;
    const allowed = getAllowedDepartmentIds(user);
    if (
      record.responsibleUserId === user.id ||
      (record.departmentId && allowed.includes(record.departmentId))
    ) {
      return;
    }
    throw new ForbiddenException(
      'Apenas a Qualidade ou o setor/responsável designado podem atuar nesta manifestação.',
    );
  }

  async create(body: any, user: AuthenticatedUser): Promise<OmbudsmanDetailDto> {
    await this.ensureQualityOnly(user);

    const title = String(body?.title || '').trim();
    const description = String(body?.description || '').trim();
    const isAnonymous = Boolean(body?.isAnonymous);
    const patientName = isAnonymous
      ? 'Paciente Anônimo'
      : String(body?.patientName || '').trim();

    if (title.length < 3) {
      throw new BadRequestException('Informe um assunto/título com ao menos 3 caracteres.');
    }
    if (description.length < 5) {
      throw new BadRequestException('Descreva o relato da manifestação do paciente.');
    }
    if (!isAnonymous && patientName.length < 2) {
      throw new BadRequestException('Informe o nome do paciente (ou marque como anônimo).');
    }

    const processId = body?.processId ? String(body.processId).trim() : null;
    if (!processId) {
      throw new BadRequestException(
        'Vincule a manifestação da Ouvidoria a um Processo Mapeado.',
      );
    }

    const procRes = await this.db.query<{ id: string; department_id: string; name: string }>(
      'SELECT id, department_id, name FROM quality_processes WHERE id = $1 LIMIT 1',
      [processId],
    );
    if (procRes.rows.length === 0) {
      throw new BadRequestException('Processo selecionado não encontrado.');
    }

    const manifestationType: OmbudsmanType = OMBUDSMAN_TYPES.includes(body?.manifestationType)
      ? body.manifestationType
      : 'RECLAMACAO';
    const channel: OmbudsmanChannel = OMBUDSMAN_CHANNELS.includes(body?.channel)
      ? body.channel
      : 'PRESENCIAL';
    const priority: DemandPriority = DEMAND_PRIORITIES.includes(body?.priority)
      ? body.priority
      : 'MEDIA';

    const departmentId = body?.departmentId
      ? String(body.departmentId).trim()
      : procRes.rows[0].department_id;
    const responsibleUserId = body?.responsibleUserId
      ? String(body.responsibleUserId).trim()
      : null;
    const forwardImmediately = Boolean(body?.forwardImmediately && departmentId);
    const initialStage: OmbudsmanStage = forwardImmediately
      ? 'ENCAMINHADA_SETOR'
      : 'REGISTRADA';

    const occurrenceDate = body?.occurrenceDate ? new Date(body.occurrenceDate) : null;
    const responseDueDate = body?.responseDueDate ? new Date(body.responseDueDate) : null;

    const { createdId, code } = await this.db.transaction(async (tx) => {
      const nextCode = await this.nextCode(tx);
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_ombudsman_records
           (code, title, description, manifestation_type, channel, priority, stage,
            is_anonymous, patient_name, patient_phone, patient_email, patient_record_code,
            process_id, department_id, responsible_user_id, occurrence_date, response_due_date,
            forwarding_notes, forwarded_by_id, forwarded_at, created_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7,
                 $8, $9, $10, $11, $12,
                 $13, $14, $15, $16, $17,
                 $18, $19, $20, $21)
         RETURNING id`,
        [
          nextCode,
          title.slice(0, 300),
          description,
          manifestationType,
          channel,
          priority,
          initialStage,
          isAnonymous,
          patientName.slice(0, 200),
          body?.patientPhone ? String(body.patientPhone).trim().slice(0, 60) : null,
          body?.patientEmail ? String(body.patientEmail).trim().slice(0, 200) : null,
          body?.patientRecordCode
            ? String(body.patientRecordCode).trim().slice(0, 80)
            : null,
          processId,
          departmentId,
          responsibleUserId,
          occurrenceDate && !Number.isNaN(occurrenceDate.getTime()) ? occurrenceDate : null,
          responseDueDate && !Number.isNaN(responseDueDate.getTime()) ? responseDueDate : null,
          forwardImmediately && body?.forwardingNotes
            ? String(body.forwardingNotes).trim()
            : null,
          forwardImmediately ? user.id : null,
          forwardImmediately ? new Date() : null,
          user.id,
        ],
      );
      const id = res.rows[0].id;

      await this.addTimeline(tx, {
        ombudsmanId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: forwardImmediately ? 'REGISTRO_E_ENCAMINHAMENTO' : 'REGISTRO',
        fromStage: null,
        toStage: initialStage,
        notes: forwardImmediately
          ? `Manifestação registrada pela Qualidade e encaminhada imediatamente ao setor. ${body?.forwardingNotes || ''}`.trim()
          : `Manifestação registrada pela Qualidade vinculada ao processo "${procRes.rows[0].name}".`,
      });

      await this.auditService.record(
        {
          entityType: 'QUALITY_OMBUDSMAN',
          entityId: id,
          action: 'CREATE',
          newValues: { code: nextCode, title, manifestationType, processId, departmentId, initialStage },
        },
        tx,
      );

      return { createdId: id, code: nextCode };
    });

    // Notifica a equipe da Qualidade/Ouvidoria sobre a abertura do registro
    const qualityTeam = await this.getQualityTeamUserIds();
    await this.notifyUsers(qualityTeam, {
      type: 'ASSIGNED',
      title: `Nova manifestação da Ouvidoria aberta: ${code}`,
      body: `${manifestationType} — "${title}" (${patientName}).`,
      linkUrl: `/quality/ombudsman/${createdId}`,
    });

    if (forwardImmediately && departmentId) {
      const deptUsers = await this.getDepartmentUserIds(departmentId);
      await this.notifyUsers(
        [responsibleUserId, ...deptUsers],
        {
          type: 'ASSIGNED',
          title: `Ouvidoria ${code} encaminhada ao setor`,
          body: `Nova manifestação (${manifestationType}): ${title}`,
          linkUrl: `/quality/ombudsman/${createdId}`,
        },
        user.id,
      );
    }

    return this.getById(createdId, user);
  }

  async updateMetadata(id: string, body: any, user: AuthenticatedUser): Promise<OmbudsmanDetailDto> {
    await this.ensureQualityOnly(user);
    const current = await this.getById(id, user);

    const title = body?.title !== undefined ? String(body.title).trim() : current.title;
    if (title.length < 3) throw new BadRequestException('Título inválido.');
    const description =
      body?.description !== undefined ? String(body.description).trim() : current.description;
    const processId = body?.processId !== undefined ? body.processId || null : current.processId;
    if (!processId) {
      throw new BadRequestException('A manifestação deve permanecer vinculada a um processo.');
    }

    const manifestationType: OmbudsmanType =
      body?.manifestationType && OMBUDSMAN_TYPES.includes(body.manifestationType)
        ? body.manifestationType
        : current.manifestationType;
    const channel: OmbudsmanChannel =
      body?.channel && OMBUDSMAN_CHANNELS.includes(body.channel)
        ? body.channel
        : current.channel;
    const priority: DemandPriority =
      body?.priority && DEMAND_PRIORITIES.includes(body.priority)
        ? body.priority
        : current.priority;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_ombudsman_records
         SET title = $1,
             description = $2,
             manifestation_type = $3,
             channel = $4,
             priority = $5,
             process_id = $6,
             patient_name = $7,
             patient_phone = $8,
             patient_email = $9,
             patient_record_code = $10,
             response_due_date = $11,
             updated_at = clock_timestamp()
         WHERE id = $12`,
        [
          title.slice(0, 300),
          description,
          manifestationType,
          channel,
          priority,
          processId,
          body?.patientName !== undefined
            ? String(body.patientName).trim().slice(0, 200) || current.patientName
            : current.patientName,
          body?.patientPhone !== undefined ? body.patientPhone || null : current.patientPhone,
          body?.patientEmail !== undefined ? body.patientEmail || null : current.patientEmail,
          body?.patientRecordCode !== undefined
            ? body.patientRecordCode || null
            : current.patientRecordCode,
          body?.responseDueDate !== undefined
            ? body.responseDueDate
              ? new Date(body.responseDueDate)
              : null
            : current.responseDueDate
              ? new Date(current.responseDueDate)
              : null,
          id,
        ],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_OMBUDSMAN',
          entityId: id,
          action: 'UPDATE',
          newValues: { title, manifestationType, priority, processId },
        },
        tx,
      );
    });

    return this.getById(id, user);
  }

  async forwardToSector(id: string, body: any, user: AuthenticatedUser): Promise<OmbudsmanDetailDto> {
    await this.ensureQualityOnly(user);
    const current = await this.getById(id, user);
    if (current.stage === 'CONCLUIDA') {
      throw new BadRequestException('Reabra a manifestação antes de encaminhar novamente.');
    }

    const departmentId = String(body?.departmentId || current.departmentId || '').trim();
    if (!departmentId) {
      throw new BadRequestException('Selecione o setor para encaminhar a manifestação.');
    }
    const responsibleUserId = body?.responsibleUserId
      ? String(body.responsibleUserId).trim()
      : null;
    const responseDueDate = body?.responseDueDate ? new Date(body.responseDueDate) : null;
    const notes = body?.forwardingNotes ? String(body.forwardingNotes).trim() : null;
    const nextStage: OmbudsmanStage =
      current.stage === 'REGISTRADA' ? 'ENCAMINHADA_SETOR' : current.stage;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_ombudsman_records
         SET department_id = $1,
             responsible_user_id = $2,
             response_due_date = COALESCE($3, response_due_date),
             forwarding_notes = COALESCE($4, forwarding_notes),
             forwarded_by_id = $5,
             forwarded_at = clock_timestamp(),
             stage = $6,
             updated_at = clock_timestamp()
         WHERE id = $7`,
        [
          departmentId,
          responsibleUserId,
          responseDueDate && !Number.isNaN(responseDueDate.getTime()) ? responseDueDate : null,
          notes,
          user.id,
          nextStage,
          id,
        ],
      );

      await this.addTimeline(tx, {
        ombudsmanId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'ENCAMINHADA_SETOR',
        fromStage: current.stage,
        toStage: nextStage,
        notes: notes || 'Manifestação encaminhada pela Qualidade para análise do setor.',
      });

      await this.auditService.record(
        {
          entityType: 'QUALITY_OMBUDSMAN',
          entityId: id,
          action: 'FORWARD_TO_SECTOR',
          newValues: { departmentId, responsibleUserId, nextStage },
        },
        tx,
      );
    });

    const deptUsers = await this.getDepartmentUserIds(departmentId);
    await this.notifyUsers(
      [responsibleUserId, ...deptUsers],
      {
        type: 'ASSIGNED',
        title: `Ouvidoria ${current.code} encaminhada para análise`,
        body: `${current.title}${notes ? ` — ${notes}` : ''}`,
        linkUrl: `/quality/ombudsman/${id}`,
      },
      user.id,
    );

    return this.getById(id, user);
  }

  async submitSectorAnalysis(
    id: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<OmbudsmanDetailDto> {
    const current = await this.getById(id, user);
    await this.ensureCanWorkOnRecord(current, user);
    if (current.stage === 'CONCLUIDA') {
      throw new BadRequestException('Manifestação já concluída.');
    }

    const sectorAnalysis = String(body?.sectorAnalysis || '').trim();
    if (sectorAnalysis.length < 5) {
      throw new BadRequestException('Descreva a análise/parecer do setor.');
    }

    const nextStage: OmbudsmanStage =
      current.actions.length > 0 && current.stage === 'ENCAMINHADA_SETOR'
        ? 'EM_ACAO'
        : current.stage === 'REGISTRADA'
          ? 'ENCAMINHADA_SETOR'
          : current.stage;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_ombudsman_records
         SET sector_analysis = $1,
             sector_analyzed_by_id = $2,
             sector_analyzed_at = clock_timestamp(),
             stage = $3,
             updated_at = clock_timestamp()
         WHERE id = $4`,
        [sectorAnalysis, user.id, nextStage, id],
      );

      await this.addTimeline(tx, {
        ombudsmanId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'ANALISE_SETOR',
        fromStage: current.stage,
        toStage: nextStage,
        notes: sectorAnalysis.slice(0, 300),
      });

      await this.auditService.record(
        {
          entityType: 'QUALITY_OMBUDSMAN',
          entityId: id,
          action: 'SECTOR_ANALYSIS',
          newValues: { nextStage },
        },
        tx,
      );
    });

    const qTeam = await this.getQualityTeamUserIds();
    await this.notifyUsers(
      qTeam,
      {
        type: 'COMMENTED',
        title: `Setor respondeu à Ouvidoria ${current.code}`,
        body: `${user.name} registrou a análise do setor em "${current.title}".`,
        linkUrl: `/quality/ombudsman/${id}`,
      },
      user.id,
    );

    return this.getById(id, user);
  }

  async createAction(id: string, body: any, user: AuthenticatedUser): Promise<OmbudsmanDetailDto> {
    const current = await this.getById(id, user);
    await this.ensureCanWorkOnRecord(current, user);
    if (current.stage === 'CONCLUIDA') {
      throw new BadRequestException('Reabra a manifestação para adicionar novas ações.');
    }

    const title = String(body?.title || '').trim();
    if (title.length < 3) {
      throw new BadRequestException('Informe a descrição/título da ação gerada.');
    }
    const actionType: OmbudsmanActionType = OMBUDSMAN_ACTION_TYPES.includes(body?.actionType)
      ? body.actionType
      : 'CORRETIVA';
    const status: NcActionStatus = NC_ACTION_STATUSES.includes(body?.status)
      ? body.status
      : 'PENDENTE';
    const dueDate = body?.dueDate ? new Date(body.dueDate) : null;

    // Avança etapa automaticamente ao gerar ação
    let nextStage: OmbudsmanStage = current.stage;
    if (current.stage === 'REGISTRADA' || current.stage === 'ENCAMINHADA_SETOR') {
      nextStage = status === 'CONCLUIDA' ? 'AGUARDANDO_CONTATO_PACIENTE' : 'EM_ACAO';
    }

    await this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_ombudsman_actions
           (ombudsman_id, action_type, title, description, responsible_user_id, due_date, status, completion_notes, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          id,
          actionType,
          title.slice(0, 250),
          body?.description ? String(body.description).trim() : null,
          body?.responsibleUserId || null,
          dueDate && !Number.isNaN(dueDate.getTime()) ? dueDate : null,
          status,
          body?.completionNotes ? String(body.completionNotes).trim() : null,
          status === 'CONCLUIDA' ? new Date() : null,
        ],
      );

      await tx.query(
        'UPDATE quality_ombudsman_records SET stage = $1, updated_at = clock_timestamp() WHERE id = $2',
        [nextStage, id],
      );

      await this.addTimeline(tx, {
        ombudsmanId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'ACAO_GERADA',
        fromStage: current.stage,
        toStage: nextStage,
        notes: `Nova ação (${actionType}): ${title}`,
      });

      await this.auditService.record(
        {
          entityType: 'QUALITY_OMBUDSMAN_ACTION',
          entityId: res.rows[0].id,
          action: 'CREATE',
          newValues: { ombudsmanId: id, actionType, title, status },
        },
        tx,
      );
    });

    if (body?.responsibleUserId && body.responsibleUserId !== user.id) {
      await this.notifyUsers(
        [body.responsibleUserId],
        {
          type: 'ASSIGNED',
          title: `Ação da Ouvidoria ${current.code} atribuída a você`,
          body: title,
          linkUrl: `/quality/ombudsman/${id}`,
        },
        user.id,
      );
    }

    return this.getById(id, user);
  }

  async updateAction(
    id: string,
    actionId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<OmbudsmanDetailDto> {
    const current = await this.getById(id, user);
    await this.ensureCanWorkOnRecord(current, user);
    const existing = current.actions.find((a) => a.id === actionId);
    if (!existing) throw new NotFoundException('Ação não encontrada.');

    const status: NcActionStatus =
      body?.status && NC_ACTION_STATUSES.includes(body.status) ? body.status : existing.status;
    const actionType: OmbudsmanActionType =
      body?.actionType && OMBUDSMAN_ACTION_TYPES.includes(body.actionType)
        ? body.actionType
        : existing.actionType;
    const title = body?.title !== undefined ? String(body.title).trim() : existing.title;
    if (title.length < 3) throw new BadRequestException('Título da ação inválido.');

    let movedToContact = false;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_ombudsman_actions
         SET action_type = $1,
             title = $2,
             description = $3,
             responsible_user_id = $4,
             due_date = $5,
             status = $6,
             completion_notes = $7,
             completed_at = CASE WHEN $6 = 'CONCLUIDA' THEN COALESCE(completed_at, clock_timestamp()) ELSE NULL END,
             updated_at = clock_timestamp()
         WHERE id = $8 AND ombudsman_id = $9`,
        [
          actionType,
          title.slice(0, 250),
          body?.description !== undefined
            ? body.description
              ? String(body.description).trim()
              : null
            : existing.description,
          body?.responsibleUserId !== undefined
            ? body.responsibleUserId || null
            : existing.responsibleUserId,
          body?.dueDate !== undefined
            ? body.dueDate
              ? new Date(body.dueDate)
              : null
            : existing.dueDate
              ? new Date(existing.dueDate)
              : null,
          status,
          body?.completionNotes !== undefined
            ? body.completionNotes
              ? String(body.completionNotes).trim()
              : null
            : existing.completionNotes,
          actionId,
          id,
        ],
      );

      // Se todas as ações foram concluídas, avança para Aguardando Contato com o Paciente
      const pendingRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM quality_ombudsman_actions
         WHERE ombudsman_id = $1 AND status <> 'CONCLUIDA'`,
        [id],
      );
      const pendingCount = Number(pendingRes.rows[0]?.cnt || 0);
      if (
        pendingCount === 0 &&
        (current.stage === 'EM_ACAO' || current.stage === 'ENCAMINHADA_SETOR')
      ) {
        movedToContact = true;
        await tx.query(
          `UPDATE quality_ombudsman_records
           SET stage = 'AGUARDANDO_CONTATO_PACIENTE', updated_at = clock_timestamp()
           WHERE id = $1`,
          [id],
        );
        await this.addTimeline(tx, {
          ombudsmanId: id,
          actorId: user.id,
          actorLabel: user.name,
          action: 'ACOES_CONCLUIDAS',
          fromStage: current.stage,
          toStage: 'AGUARDANDO_CONTATO_PACIENTE',
          notes: `Todas as ações foram concluídas. Pronta para registro de contato com o paciente.`,
        });
      } else {
        await tx.query(
          'UPDATE quality_ombudsman_records SET updated_at = clock_timestamp() WHERE id = $1',
          [id],
        );
      }

      await this.auditService.record(
        {
          entityType: 'QUALITY_OMBUDSMAN_ACTION',
          entityId: actionId,
          action: 'UPDATE',
          previousValues: { status: existing.status },
          newValues: { status, title },
        },
        tx,
      );
    });

    if (movedToContact) {
      const qTeam = await this.getQualityTeamUserIds();
      await this.notifyUsers(
        qTeam,
        {
          type: 'COMMENTED',
          title: `Ouvidoria ${current.code}: pronta para contato com o paciente`,
          body: `Todas as ações de "${current.title}" foram concluídas. Registre a devolutiva ao paciente para encerrar.`,
          linkUrl: `/quality/ombudsman/${id}`,
        },
        user.id,
      );
    }

    return this.getById(id, user);
  }

  async deleteAction(
    id: string,
    actionId: string,
    user: AuthenticatedUser,
  ): Promise<OmbudsmanDetailDto> {
    const current = await this.getById(id, user);
    await this.ensureCanWorkOnRecord(current, user);
    if (current.stage === 'CONCLUIDA') {
      throw new BadRequestException('Não é possível remover ações de uma manifestação concluída.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        'DELETE FROM quality_ombudsman_actions WHERE id = $1 AND ombudsman_id = $2',
        [actionId, id],
      );
      await tx.query(
        'UPDATE quality_ombudsman_records SET updated_at = clock_timestamp() WHERE id = $1',
        [id],
      );
    });
    return this.getById(id, user);
  }

  async addPatientContact(
    id: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<OmbudsmanDetailDto> {
    const current = await this.getById(id, user);
    await this.ensureCanWorkOnRecord(current, user);

    const summary = String(body?.summary || '').trim();
    if (summary.length < 5) {
      throw new BadRequestException(
        'Descreva o resumo da devolutiva / contato realizado com o paciente.',
      );
    }

    const contactChannel: OmbudsmanContactChannel = OMBUDSMAN_CONTACT_CHANNELS.includes(
      body?.contactChannel,
    )
      ? body.contactChannel
      : 'TELEFONE';
    const contactStatus: OmbudsmanContactStatus = OMBUDSMAN_CONTACT_STATUSES.includes(
      body?.contactStatus,
    )
      ? body.contactStatus
      : 'REALIZADO_SUCESSO';
    const patientSatisfaction: OmbudsmanSatisfaction = OMBUDSMAN_SATISFACTIONS.includes(
      body?.patientSatisfaction,
    )
      ? body.patientSatisfaction
      : 'NAO_INFORMADO';
    const contactedAt = body?.contactedAt ? new Date(body.contactedAt) : new Date();

    const nextStage: OmbudsmanStage =
      current.stage !== 'CONCLUIDA' && current.actions.length > 0
        ? 'AGUARDANDO_CONTATO_PACIENTE'
        : current.stage;

    await this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_ombudsman_contacts
           (ombudsman_id, contact_channel, contact_status, contacted_at, summary, patient_satisfaction, contacted_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          id,
          contactChannel,
          contactStatus,
          Number.isNaN(contactedAt.getTime()) ? new Date() : contactedAt,
          summary,
          patientSatisfaction,
          user.id,
        ],
      );

      await tx.query(
        `UPDATE quality_ombudsman_records
         SET patient_satisfaction = $1,
             stage = $2,
             updated_at = clock_timestamp()
         WHERE id = $3`,
        [patientSatisfaction, nextStage, id],
      );

      await this.addTimeline(tx, {
        ombudsmanId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'CONTATO_PACIENTE',
        fromStage: current.stage,
        toStage: nextStage,
        notes: `[${contactChannel} • ${contactStatus}] ${summary.slice(0, 260)}`,
      });

      await this.auditService.record(
        {
          entityType: 'QUALITY_OMBUDSMAN_CONTACT',
          entityId: res.rows[0].id,
          action: 'CREATE',
          newValues: {
            ombudsmanId: id,
            contactChannel,
            contactStatus,
            patientSatisfaction,
          },
        },
        tx,
      );
    });

    return this.getById(id, user);
  }

  async deleteContact(
    id: string,
    contactId: string,
    user: AuthenticatedUser,
  ): Promise<OmbudsmanDetailDto> {
    await this.ensureQualityOnly(user);
    const current = await this.getById(id, user);
    if (current.stage === 'CONCLUIDA') {
      throw new BadRequestException('Reabra a manifestação para remover um registro de contato.');
    }
    await this.db.query(
      'DELETE FROM quality_ombudsman_contacts WHERE id = $1 AND ombudsman_id = $2',
      [contactId, id],
    );
    return this.getById(id, user);
  }

  async close(id: string, body: any, user: AuthenticatedUser): Promise<OmbudsmanDetailDto> {
    await this.ensureQualityOnly(user);
    const current = await this.getById(id, user);
    if (current.stage === 'CONCLUIDA') {
      return current;
    }

    // Validações obrigatórias do fluxo de Ouvidoria
    if (!current.processId) {
      throw new BadRequestException(
        'Para concluir, a manifestação deve estar vinculada a um Processo Mapeado.',
      );
    }
    if (current.actions.length === 0) {
      throw new BadRequestException(
        'Para concluir, é obrigatório gerar ao menos 1 ação relacionada à manifestação.',
      );
    }
    if (current.contacts.length === 0) {
      throw new BadRequestException(
        'Para concluir, é obrigatório registrar ao menos 1 contato / devolutiva com o paciente.',
      );
    }

    const closingNotes = body?.closingNotes ? String(body.closingNotes).trim() : null;
    const satisfaction: OmbudsmanSatisfaction | null =
      body?.patientSatisfaction && OMBUDSMAN_SATISFACTIONS.includes(body.patientSatisfaction)
        ? body.patientSatisfaction
        : current.patientSatisfaction;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_ombudsman_records
         SET stage = 'CONCLUIDA',
             closing_notes = $1,
             patient_satisfaction = COALESCE($2, patient_satisfaction),
             closed_by_id = $3,
             closed_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE id = $4`,
        [closingNotes, satisfaction, user.id, id],
      );

      await this.addTimeline(tx, {
        ombudsmanId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'CONCLUSAO',
        fromStage: current.stage,
        toStage: 'CONCLUIDA',
        notes: closingNotes || 'Manifestação da Ouvidoria concluída após ações e retorno ao paciente.',
      });

      await this.auditService.record(
        {
          entityType: 'QUALITY_OMBUDSMAN',
          entityId: id,
          action: 'CLOSE',
          previousValues: { stage: current.stage },
          newValues: { stage: 'CONCLUIDA', patientSatisfaction: satisfaction },
        },
        tx,
      );
    });

    return this.getById(id, user);
  }

  async reopen(id: string, body: any, user: AuthenticatedUser): Promise<OmbudsmanDetailDto> {
    await this.ensureQualityOnly(user);
    const current = await this.getById(id, user);
    const reason = String(body?.reason || '').trim() || 'Reaberta pela Qualidade.';
    const targetStage: OmbudsmanStage =
      current.actions.some((a) => a.status !== 'CONCLUIDA')
        ? 'EM_ACAO'
        : 'AGUARDANDO_CONTATO_PACIENTE';

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_ombudsman_records
         SET stage = $1,
             closed_at = NULL,
             closed_by_id = NULL,
             updated_at = clock_timestamp()
         WHERE id = $2`,
        [targetStage, id],
      );
      await this.addTimeline(tx, {
        ombudsmanId: id,
        actorId: user.id,
        actorLabel: user.name,
        action: 'REABERTURA',
        fromStage: current.stage,
        toStage: targetStage,
        notes: reason,
      });
    });

    return this.getById(id, user);
  }
}

@ApiTags('Qualidade — Ouvidoria (Manifestações de Pacientes)')
@ApiBearerAuth()
@Controller('quality-ombudsman')
export class OmbudsmanController {
  constructor(
    @Inject(OmbudsmanService) private readonly service: OmbudsmanService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista manifestações da Ouvidoria com filtros' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('stage') stage?: string,
    @Query('manifestationType') manifestationType?: string,
    @Query('priority') priority?: string,
    @Query('departmentId') departmentId?: string,
    @Query('processId') processId?: string,
    @Query('q') q?: string,
  ) {
    return this.service.list(user, {
      stage,
      manifestationType,
      priority,
      departmentId,
      processId,
      q,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retorna detalhes completos da manifestação, ações, contatos e linha do tempo' })
  getById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.getById(id, user);
  }

  @Post()
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Qualidade registra nova manifestação vinculada a um processo' })
  create(@Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.service.create(body, user);
  }

  @Patch(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Qualidade edita dados cadastrais e vínculo de processo' })
  update(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateMetadata(id, body, user);
  }

  @Post(':id/forward')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Qualidade encaminha a manifestação para análise de um setor' })
  forward(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.forwardToSector(id, body, user);
  }

  @Post(':id/sector-analysis')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Setor registra sua análise/parecer sobre a manifestação' })
  sectorAnalysis(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.submitSectorAnalysis(id, body, user);
  }

  @Post(':id/actions')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Gera uma ação vinculada à manifestação da Ouvidoria' })
  createAction(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.createAction(id, body, user);
  }

  @Patch(':id/actions/:actionId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza status ou dados de uma ação da Ouvidoria' })
  updateAction(
    @Param('id') id: string,
    @Param('actionId') actionId: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateAction(id, actionId, body, user);
  }

  @Delete(':id/actions/:actionId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove uma ação da Ouvidoria' })
  deleteAction(
    @Param('id') id: string,
    @Param('actionId') actionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.deleteAction(id, actionId, user);
  }

  @Post(':id/contacts')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Registra contato / devolutiva realizada com o paciente' })
  addContact(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.addPatientContact(id, body, user);
  }

  @Delete(':id/contacts/:contactId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove um registro de contato com o paciente' })
  deleteContact(
    @Param('id') id: string,
    @Param('contactId') contactId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.deleteContact(id, contactId, user);
  }

  @Post(':id/close')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({
    summary: 'Conclui a manifestação (exige processo vinculado, ao menos 1 ação e 1 contato com o paciente)',
  })
  close(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.close(id, body, user);
  }

  @Post(':id/reopen')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Reabre uma manifestação concluída' })
  reopen(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.reopen(id, body, user);
  }
}

@Module({
  imports: [NotificationsModule],
  controllers: [OmbudsmanController],
  providers: [OmbudsmanService],
  exports: [OmbudsmanService],
})
export class OmbudsmanModule {}
