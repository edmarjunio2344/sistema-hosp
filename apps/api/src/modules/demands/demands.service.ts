import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AttachmentDto,
  CommentEventType,
  DemandCommentDto,
  DemandDetailDto,
  DemandRelationDto,
  DemandStatus,
  DemandSummaryDto,
} from '@rdt/shared';
import { DatabaseService, DbTransactionClient } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';
import { AuthenticatedUser, getAllowedDepartmentIds } from '../../common/decorators';
import { sanitizeRichText } from '../../common/sanitize';
import { getCurrentAuditContext } from '../../common/audit-context';
import {
  ChangeDemandStatusDto,
  CreateDemandCommentDto,
  CreateDemandDto,
  CreateDemandRelationDto,
  RemoveDemandRelationDto,
  SoftDeleteDemandDto,
  ToggleAuditHoldDto,
  UpdateDemandDto,
} from './demands.dto';

@Injectable()
export class DemandsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(NotificationsService)
    private readonly notificationsService: NotificationsService,
  ) {}

  private normalizeTags(tags?: string[]): string[] {
    if (!Array.isArray(tags)) return [];
    const set = new Set<string>();
    for (const t of tags) {
      const clean = String(t || '')
        .trim()
        .toLowerCase()
        .slice(0, 40);
      if (clean) set.add(clean);
    }
    return Array.from(set);
  }

  private async nextSequentialCode(tx: DbTransactionClient): Promise<string> {
    const yrRes = await tx.query<{ yr: number }>(
      'SELECT EXTRACT(YEAR FROM clock_timestamp())::int AS yr',
    );
    const year = yrRes.rows[0].yr;

    const seqRes = await tx.query<{ last_number: number }>(
      `INSERT INTO demand_counters (year, last_number)
       VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE
       SET last_number = demand_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    const num = seqRes.rows[0].last_number;
    return `INF-${year}-${String(num).padStart(4, '0')}`;
  }

  private canEmployeeAccessRow(user: AuthenticatedUser, row: any): boolean {
    if (user.role === 'ADMIN' || user.role === 'AUDITOR') return true;
    if (row.deleted_at) return false;
    if (
      row.assignee_id === user.id ||
      row.created_by_id === user.id ||
      row.requester_id === user.id
    ) {
      return true;
    }
    return getAllowedDepartmentIds(user).includes(row.department_id);
  }

  async list(
    user: AuthenticatedUser,
    filters: {
      status?: string;
      priority?: string;
      departmentId?: string;
      systemId?: string;
      categoryId?: string;
      assigneeId?: string;
      requesterId?: string;
      includeDeleted?: boolean;
      q?: string;
    },
  ): Promise<DemandSummaryDto[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    const allowDeleted =
      Boolean(filters.includeDeleted) && user.role !== 'FUNCIONARIO';
    if (!allowDeleted) {
      conditions.push('d.deleted_at IS NULL');
    }

    if (user.role === 'FUNCIONARIO' || user.role === 'GESTOR') {
      const allowed = getAllowedDepartmentIds(user);
      params.push(user.id);
      const userIdx = params.length;
      if (allowed.length > 0) {
        params.push(allowed);
        conditions.push(
          `(d.department_id = ANY($${params.length}::uuid[]) OR d.assignee_id = $${userIdx} OR d.created_by_id = $${userIdx} OR d.requester_id = $${userIdx})`,
        );
      } else {
        conditions.push(
          `(d.assignee_id = $${userIdx} OR d.created_by_id = $${userIdx} OR d.requester_id = $${userIdx})`,
        );
      }
    }

    if (filters.status) {
      params.push(filters.status);
      conditions.push(`d.status = $${params.length}`);
    }
    if (filters.priority) {
      params.push(filters.priority);
      conditions.push(`d.priority = $${params.length}`);
    }
    if (filters.departmentId) {
      params.push(filters.departmentId);
      conditions.push(`d.department_id = $${params.length}`);
    }
    if (filters.systemId) {
      params.push(filters.systemId);
      conditions.push(`d.system_id = $${params.length}`);
    }
    if (filters.categoryId) {
      params.push(filters.categoryId);
      conditions.push(`d.category_id = $${params.length}`);
    }
    if (filters.assigneeId) {
      params.push(filters.assigneeId);
      conditions.push(`d.assignee_id = $${params.length}`);
    }
    if (filters.requesterId) {
      params.push(filters.requesterId);
      conditions.push(`d.requester_id = $${params.length}`);
    }
    if (filters.q && filters.q.trim()) {
      params.push(`%${filters.q.trim()}%`);
      const qIdx = params.length;
      conditions.push(
        `(unaccent(d.title) ILIKE unaccent($${qIdx}) OR unaccent(d.description_plain) ILIKE unaccent($${qIdx}) OR d.code ILIKE $${qIdx})`,
      );
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const res = await this.db.query<any>(
      `SELECT
        d.*,
        req.name AS requester_name,
        asg.name AS assignee_name,
        dep.name AS department_name,
        sys.name AS system_name,
        cat.name AS category_name,
        (SELECT COUNT(*)::int FROM demand_comments dc WHERE dc.demand_id = d.id) AS comments_count,
        (SELECT COUNT(*)::int FROM attachments att WHERE att.demand_id = d.id) AS attachments_count
       FROM demands d
       JOIN users req ON req.id = d.requester_id
       LEFT JOIN users asg ON asg.id = d.assignee_id
       JOIN departments dep ON dep.id = d.department_id
       LEFT JOIN systems sys ON sys.id = d.system_id
       LEFT JOIN categories cat ON cat.id = d.category_id
       ${whereSql}
       ORDER BY d.created_at DESC`,
      params,
    );

    return res.rows.map((r) => this.mapSummary(r));
  }

  async getById(id: string, user: AuthenticatedUser): Promise<DemandDetailDto> {
    const res = await this.db.query<any>(
      `SELECT
        d.*,
        req.name AS requester_name,
        asg.name AS assignee_name,
        crt.name AS created_by_name,
        del.name AS deleted_by_name,
        dep.name AS department_name,
        sys.name AS system_name,
        cat.name AS category_name,
        (SELECT COUNT(*)::int FROM demand_comments dc WHERE dc.demand_id = d.id) AS comments_count,
        (SELECT COUNT(*)::int FROM attachments att WHERE att.demand_id = d.id) AS attachments_count
       FROM demands d
       JOIN users req ON req.id = d.requester_id
       LEFT JOIN users asg ON asg.id = d.assignee_id
       JOIN users crt ON crt.id = d.created_by_id
       LEFT JOIN users del ON del.id = d.deleted_by_id
       JOIN departments dep ON dep.id = d.department_id
       LEFT JOIN systems sys ON sys.id = d.system_id
       LEFT JOIN categories cat ON cat.id = d.category_id
       WHERE d.id = $1
       LIMIT 1`,
      [id],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException('Demanda não encontrada.');
    }

    const row = res.rows[0];
    if (!this.canEmployeeAccessRow(user, row)) {
      throw new ForbiddenException('Sem permissão para visualizar esta demanda.');
    }

    const commentsRes = await this.db.query<any>(
      `SELECT dc.*, u.name AS author_name, u.role AS author_role
       FROM demand_comments dc
       JOIN users u ON u.id = dc.author_id
       WHERE dc.demand_id = $1
       ORDER BY dc.created_at ASC`,
      [id],
    );

    const correctedByMap = new Map<string, string[]>();
    for (const c of commentsRes.rows) {
      if (c.corrects_comment_id) {
        const arr = correctedByMap.get(c.corrects_comment_id) || [];
        arr.push(c.id);
        correctedByMap.set(c.corrects_comment_id, arr);
      }
    }

    const comments: DemandCommentDto[] = commentsRes.rows.map((c) => ({
      id: c.id,
      demandId: c.demand_id,
      authorId: c.author_id,
      authorName: c.author_name,
      authorRole: c.author_role,
      eventType: c.event_type,
      contentHtml: c.content_html,
      contentPlain: c.content_plain,
      correctsCommentId: c.corrects_comment_id ?? null,
      correctedByIds: correctedByMap.get(c.id) || [],
      originSurface: c.origin_surface,
      createdAt: new Date(c.created_at).toISOString(),
    }));

    const attRes = await this.db.query<any>(
      `SELECT att.*, u.name AS uploaded_by_name
       FROM attachments att
       JOIN users u ON u.id = att.uploaded_by_id
       WHERE att.demand_id = $1
       ORDER BY att.created_at ASC`,
      [id],
    );

    const attachments: AttachmentDto[] = attRes.rows.map((a) => ({
      id: a.id,
      demandId: a.demand_id,
      commentId: a.comment_id,
      trainingStepId: a.training_step_id,
      originalName: a.original_name,
      mimeType: a.mime_type,
      sizeBytes: Number(a.size_bytes),
      sha256Hash: a.sha256_hash,
      replacesAttachmentId: a.replaces_attachment_id ?? null,
      uploadedById: a.uploaded_by_id,
      uploadedByName: a.uploaded_by_name,
      createdAt: new Date(a.created_at).toISOString(),
    }));

    const relRes = await this.db.query<any>(
      `SELECT
        dr.id,
        dr.relation_type,
        dr.source_demand_id,
        dr.target_demand_id,
        dr.created_at,
        sd.code AS source_code, sd.title AS source_title, sd.status AS source_status,
        td.code AS target_code, td.title AS target_title, td.status AS target_status
       FROM demand_relations dr
       JOIN demands sd ON sd.id = dr.source_demand_id
       JOIN demands td ON td.id = dr.target_demand_id
       WHERE dr.deleted_at IS NULL
         AND (dr.source_demand_id = $1 OR dr.target_demand_id = $1)
       ORDER BY dr.created_at ASC`,
      [id],
    );

    const relations: DemandRelationDto[] = relRes.rows.map((r) => {
      const outgoing = r.source_demand_id === id;
      return {
        id: r.id,
        relationType: r.relation_type,
        direction: outgoing ? 'OUTGOING' : 'INCOMING',
        relatedDemandId: outgoing ? r.target_demand_id : r.source_demand_id,
        relatedDemandCode: outgoing ? r.target_code : r.source_code,
        relatedDemandTitle: outgoing ? r.target_title : r.source_title,
        relatedDemandStatus: outgoing ? r.target_status : r.source_status,
        createdAt: new Date(r.created_at).toISOString(),
      };
    });

    return {
      ...this.mapSummary(row),
      descriptionHtml: row.description_html,
      descriptionPlain: row.description_plain,
      createdById: row.created_by_id,
      createdByName: row.created_by_name,
      deletedByName: row.deleted_by_name ?? null,
      comments,
      attachments,
      relations,
    };
  }

  async create(
    dto: CreateDemandDto,
    user: AuthenticatedUser,
  ): Promise<DemandDetailDto & { createdIds: string[] }> {
    const targetDepartmentIds = Array.from(
      new Set(
        [
          ...(dto.departmentIds || []),
          ...(dto.departmentId ? [dto.departmentId] : []),
        ].filter(Boolean),
      ),
    );
    if (targetDepartmentIds.length === 0) {
      throw new BadRequestException('Selecione pelo menos um setor.');
    }

    const sanitized = sanitizeRichText(dto.descriptionHtml);
    if (!sanitized.plain) {
      throw new BadRequestException('A descrição não pode estar em branco.');
    }

    const tags = this.normalizeTags(dto.tags);
    const requesterId = dto.requesterId || user.id;

    const createdRows = await this.db.transaction(async (tx) => {
      const created: Array<{ id: string; code: string; departmentId: string }> = [];
      for (const deptId of targetDepartmentIds) {
        const code = await this.nextSequentialCode(tx);

        const ins = await tx.query<any>(
          `INSERT INTO demands (
            code, title, description_html, description_plain,
            origin_evidence, origin_channel, priority, status,
            requester_id, assignee_id, created_by_id, department_id,
            system_id, category_id, tags, due_date
          ) VALUES (
            $1, $2, $3, $4,
            $5, $6, $7, 'ABERTA',
            $8, $9, $10, $11,
            $12, $13, $14::jsonb, $15::timestamptz
          ) RETURNING *`,
          [
            code,
            dto.title.trim(),
            sanitized.html,
            sanitized.plain,
            dto.originEvidence.trim(),
            dto.originChannel,
            dto.priority,
            requesterId,
            dto.assigneeId || null,
            user.id,
            deptId,
            dto.systemId || null,
            dto.categoryId || null,
            JSON.stringify(tags),
            dto.dueDate || null,
          ],
        );

        const row = ins.rows[0];
        await this.auditService.record(
          {
            entityType: 'DEMAND',
            entityId: row.id,
            action: 'CREATE',
            newValues: this.snapshotDemandForAudit(row),
          },
          tx,
        );

        created.push({ id: row.id as string, code: row.code as string, departmentId: deptId });
      }
      return created;
    });

    const createdIds = createdRows.map((r) => r.id);
    const detail = await this.getById(createdIds[0], user);

    // Notifica o usuário específico (se informado) ou todos os usuários ativos dos setores destinatários
    if (detail.assigneeId) {
      await this.notificationsService.notifyUser({
        userId: detail.assigneeId,
        type: 'ASSIGNED',
        title:
          createdIds.length > 1
            ? `Nova informação atribuída (${createdIds.length} setores): ${detail.code}`
            : `Nova informação atribuída: ${detail.code}`,
        body: `${user.name} registrou "${detail.title}" para você.`,
        linkUrl: `/demands/${detail.id}`,
        sendEmail: true,
      });
    } else {
      const notifiedUserIds = new Set<string>();
      for (const item of createdRows) {
        const membersRes = await this.db.query<{ id: string }>(
          `SELECT DISTINCT u.id
           FROM users u
           LEFT JOIN user_department_access uda ON uda.user_id = u.id
           WHERE u.is_active = true
             AND (u.department_id = $1 OR uda.department_id = $1)`,
          [item.departmentId],
        );
        const recipients = membersRes.rows
          .map((r) => r.id)
          .filter((uid) => uid !== user.id && !notifiedUserIds.has(uid));

        for (const recipientId of recipients) {
          notifiedUserIds.add(recipientId);
          await this.notificationsService.notifyUser({
            userId: recipientId,
            type: 'ASSIGNED',
            title: `Nova informação para o setor: ${item.code}`,
            body: `${user.name} registrou "${detail.title}".`,
            linkUrl: `/demands/${item.id}`,
            sendEmail: true,
          });
        }
      }
    }

    return { ...detail, createdIds };
  }

  async update(
    id: string,
    dto: UpdateDemandDto,
    user: AuthenticatedUser,
  ): Promise<DemandDetailDto> {
    const curRes = await this.db.query<any>('SELECT * FROM demands WHERE id = $1', [id]);
    if (curRes.rows.length === 0) throw new NotFoundException('Demanda não encontrada.');
    const prev = curRes.rows[0];

    if (prev.deleted_at) {
      throw new ConflictException('Demandas excluídas logicamente são imutáveis.');
    }

    if (
      user.role === 'FUNCIONARIO' &&
      prev.created_by_id !== user.id &&
      prev.assignee_id !== user.id
    ) {
      throw new ForbiddenException(
        'Funcionários só podem editar demandas criadas por si ou sob sua responsabilidade.',
      );
    }

    let nextHtml = prev.description_html;
    let nextPlain = prev.description_plain;
    if (dto.descriptionHtml !== undefined) {
      const s = sanitizeRichText(dto.descriptionHtml);
      if (!s.plain) throw new BadRequestException('A descrição não pode ficar vazia.');
      nextHtml = s.html;
      nextPlain = s.plain;
    }

    const nextTitle = dto.title !== undefined ? dto.title.trim() : prev.title;
    const nextEvidence =
      dto.originEvidence !== undefined ? dto.originEvidence.trim() : prev.origin_evidence;
    const nextChannel = dto.originChannel ?? prev.origin_channel;
    const nextPriority = dto.priority ?? prev.priority;
    const nextRequester = dto.requesterId ?? prev.requester_id;
    const nextAssignee =
      dto.assigneeId !== undefined ? dto.assigneeId || null : prev.assignee_id;
    const nextDept = dto.departmentId ?? prev.department_id;
    const nextSystem = dto.systemId !== undefined ? dto.systemId || null : prev.system_id;
    const nextCat =
      dto.categoryId !== undefined ? dto.categoryId || null : prev.category_id;
    const nextDue = dto.dueDate !== undefined ? dto.dueDate || null : prev.due_date;
    const nextTags =
      dto.tags !== undefined ? this.normalizeTags(dto.tags) : prev.tags;

    await this.db.transaction(async (tx) => {
      const upd = await tx.query<any>(
        `UPDATE demands
         SET title = $1,
             description_html = $2,
             description_plain = $3,
             origin_evidence = $4,
             origin_channel = $5,
             priority = $6,
             requester_id = $7,
             assignee_id = $8,
             department_id = $9,
             system_id = $10,
             category_id = $11,
             due_date = $12::timestamptz,
             tags = $13::jsonb,
             updated_at = clock_timestamp()
         WHERE id = $14
         RETURNING *`,
        [
          nextTitle,
          nextHtml,
          nextPlain,
          nextEvidence,
          nextChannel,
          nextPriority,
          nextRequester,
          nextAssignee,
          nextDept,
          nextSystem,
          nextCat,
          nextDue,
          JSON.stringify(nextTags),
          id,
        ],
      );

      await this.auditService.record(
        {
          entityType: 'DEMAND',
          entityId: id,
          action: 'UPDATE',
          previousValues: this.snapshotDemandForAudit(prev),
          newValues: this.snapshotDemandForAudit(upd.rows[0]),
          reason: dto.reason,
        },
        tx,
      );
    });

    return this.getById(id, user);
  }

  async changeStatus(
    id: string,
    dto: ChangeDemandStatusDto,
    user: AuthenticatedUser,
  ): Promise<DemandDetailDto> {
    const curRes = await this.db.query<any>('SELECT * FROM demands WHERE id = $1', [id]);
    if (curRes.rows.length === 0) throw new NotFoundException('Demanda não encontrada.');
    const prev = curRes.rows[0];

    if (prev.deleted_at) {
      throw new ConflictException('Não é possível alterar status de demanda excluída.');
    }

    if (
      user.role === 'FUNCIONARIO' &&
      prev.assignee_id !== user.id &&
      prev.created_by_id !== user.id &&
      prev.requester_id !== user.id
    ) {
      throw new ForbiddenException(
        'Apenas o responsável, solicitante ou gestor pode alterar o status desta demanda.',
      );
    }

    if (dto.status === 'CANCELADA' && (!dto.note || dto.note.trim().length < 5)) {
      throw new BadRequestException(
        'Informe o motivo do cancelamento (mínimo de 5 caracteres).',
      );
    }

    const ctx = getCurrentAuditContext();

    await this.db.transaction(async (tx) => {
      const completedSql =
        dto.status === 'CONCLUIDA'
          ? 'clock_timestamp()'
          : prev.status === 'CONCLUIDA'
            ? 'NULL'
            : 'completed_at';

      const upd = await tx.query<any>(
        `UPDATE demands
         SET status = $1,
             completed_at = ${completedSql},
             updated_at = clock_timestamp()
         WHERE id = $2
         RETURNING *`,
        [dto.status, id],
      );

      const statusNotePlain = dto.note?.trim()
        ? `Status alterado de ${prev.status} para ${dto.status}: ${dto.note.trim()}`
        : `Status alterado de ${prev.status} para ${dto.status}.`;
      const sanitizedNote = sanitizeRichText(`<p>${statusNotePlain}</p>`);

      await tx.query(
        `INSERT INTO demand_comments (
          demand_id, author_id, event_type, content_html, content_plain, origin_surface
        ) VALUES ($1, $2, 'STATUS_NOTE', $3, $4, $5)`,
        [id, user.id, sanitizedNote.html, sanitizedNote.plain, ctx.originSurface],
      );

      await this.auditService.record(
        {
          entityType: 'DEMAND',
          entityId: id,
          action: 'STATUS_CHANGE',
          previousValues: {
            status: prev.status,
            completedAt: prev.completed_at
              ? new Date(prev.completed_at).toISOString()
              : null,
          },
          newValues: {
            status: upd.rows[0].status,
            completedAt: upd.rows[0].completed_at
              ? new Date(upd.rows[0].completed_at).toISOString()
              : null,
          },
          reason: dto.note,
        },
        tx,
      );
    });

    return this.getById(id, user);
  }

  async softDelete(
    id: string,
    dto: SoftDeleteDemandDto,
    user: AuthenticatedUser,
  ): Promise<{ deleted: true; id: string }> {
    const curRes = await this.db.query<any>('SELECT * FROM demands WHERE id = $1', [id]);
    if (curRes.rows.length === 0) throw new NotFoundException('Demanda não encontrada.');
    const prev = curRes.rows[0];

    if (prev.deleted_at) {
      throw new ConflictException('Esta demanda já se encontra excluída logicamente.');
    }
    if (prev.under_audit_hold) {
      throw new ConflictException(
        'Bloqueio de auditoria (Legal Hold) ativo: esta demanda não pode sofrer exclusão lógica.',
      );
    }

    await this.db.transaction(async (tx) => {
      const upd = await tx.query<any>(
        `UPDATE demands
         SET deleted_at = clock_timestamp(),
             deleted_by_id = $1,
             deletion_reason = $2,
             updated_at = clock_timestamp()
         WHERE id = $3
         RETURNING *`,
        [user.id, dto.reason.trim(), id],
      );

      await this.auditService.record(
        {
          entityType: 'DEMAND',
          entityId: id,
          action: 'SOFT_DELETE',
          previousValues: { deletedAt: null },
          newValues: {
            deletedAt: new Date(upd.rows[0].deleted_at).toISOString(),
            deletedById: user.id,
            deletionReason: dto.reason.trim(),
          },
          reason: dto.reason.trim(),
        },
        tx,
      );
    });

    return { deleted: true, id };
  }

  async toggleAuditHold(
    id: string,
    dto: ToggleAuditHoldDto,
    user: AuthenticatedUser,
  ): Promise<DemandDetailDto> {
    const curRes = await this.db.query<any>('SELECT * FROM demands WHERE id = $1', [id]);
    if (curRes.rows.length === 0) throw new NotFoundException('Demanda não encontrada.');
    const prev = curRes.rows[0];

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE demands
         SET under_audit_hold = $1,
             audit_hold_reason = $2,
             updated_at = clock_timestamp()
         WHERE id = $3`,
        [dto.underAuditHold, dto.reason.trim(), id],
      );

      await this.auditService.record(
        {
          entityType: 'DEMAND',
          entityId: id,
          action: 'LEGAL_HOLD_CHANGE',
          previousValues: { underAuditHold: prev.under_audit_hold },
          newValues: { underAuditHold: dto.underAuditHold },
          reason: dto.reason.trim(),
        },
        tx,
      );
    });

    return this.getById(id, user);
  }

  async addComment(
    demandId: string,
    dto: CreateDemandCommentDto,
    user: AuthenticatedUser,
  ): Promise<DemandCommentDto> {
    const demandRes = await this.db.query<any>(
      'SELECT * FROM demands WHERE id = $1 LIMIT 1',
      [demandId],
    );
    if (demandRes.rows.length === 0) {
      throw new NotFoundException('Demanda não encontrada.');
    }
    const demand = demandRes.rows[0];
    if (demand.deleted_at) {
      throw new ConflictException('Não é possível comentar em demanda excluída.');
    }
    if (!this.canEmployeeAccessRow(user, demand)) {
      throw new ForbiddenException('Sem acesso a esta demanda.');
    }

    const sanitized = sanitizeRichText(dto.contentHtml);
    if (!sanitized.plain) {
      throw new BadRequestException('O conteúdo do comentário não pode ser vazio.');
    }

    let eventType: CommentEventType = 'COMMENT';
    if (dto.correctsCommentId) {
      const targetRes = await this.db.query<any>(
        'SELECT id, demand_id FROM demand_comments WHERE id = $1 LIMIT 1',
        [dto.correctsCommentId],
      );
      if (
        targetRes.rows.length === 0 ||
        targetRes.rows[0].demand_id !== demandId
      ) {
        throw new BadRequestException(
          'Comentário original referenciado para retificação não pertence a esta demanda.',
        );
      }
      eventType = 'CORRECTION';
    }

    const ctx = getCurrentAuditContext();

    return this.db.transaction(async (tx) => {
      const ins = await tx.query<any>(
        `INSERT INTO demand_comments (
          demand_id, author_id, event_type, content_html, content_plain,
          corrects_comment_id, origin_surface
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *`,
        [
          demandId,
          user.id,
          eventType,
          sanitized.html,
          sanitized.plain,
          dto.correctsCommentId || null,
          ctx.originSurface,
        ],
      );
      const row = ins.rows[0];

      await this.auditService.record(
        {
          entityType: 'COMMENT',
          entityId: row.id,
          action: eventType === 'CORRECTION' ? 'ADD_CORRECTION' : 'ADD_COMMENT',
          newValues: {
            demandId,
            demandCode: demand.code,
            eventType,
            contentPlain: sanitized.plain,
            correctsCommentId: dto.correctsCommentId || null,
          },
        },
        tx,
      );

      return {
        id: row.id,
        demandId: row.demand_id,
        authorId: user.id,
        authorName: user.name,
        authorRole: user.role,
        eventType: row.event_type,
        contentHtml: row.content_html,
        contentPlain: row.content_plain,
        correctsCommentId: row.corrects_comment_id ?? null,
        correctedByIds: [],
        originSurface: row.origin_surface,
        createdAt: new Date(row.created_at).toISOString(),
      };
    });
  }

  async addRelation(
    demandId: string,
    dto: CreateDemandRelationDto,
    user: AuthenticatedUser,
  ): Promise<DemandDetailDto> {
    if (demandId === dto.targetDemandId) {
      throw new BadRequestException('Uma demanda não pode ser vinculada a si mesma.');
    }

    const check = await this.db.query(
      'SELECT id FROM demands WHERE id IN ($1, $2) AND deleted_at IS NULL',
      [demandId, dto.targetDemandId],
    );
    if (check.rows.length < 2) {
      throw new NotFoundException('Uma das demandas informadas não existe ou foi excluída.');
    }

    await this.db.transaction(async (tx) => {
      const ins = await tx.query<any>(
        `INSERT INTO demand_relations (
          source_demand_id, target_demand_id, relation_type, created_by_id
        ) VALUES ($1, $2, $3, $4)
        RETURNING *`,
        [demandId, dto.targetDemandId, dto.relationType, user.id],
      );

      await this.auditService.record(
        {
          entityType: 'DEMAND',
          entityId: demandId,
          action: 'LINK_DEMAND',
          newValues: {
            relationId: ins.rows[0].id,
            targetDemandId: dto.targetDemandId,
            relationType: dto.relationType,
          },
        },
        tx,
      );
    });

    return this.getById(demandId, user);
  }

  async removeRelation(
    demandId: string,
    relationId: string,
    dto: RemoveDemandRelationDto,
    user: AuthenticatedUser,
  ): Promise<DemandDetailDto> {
    const cur = await this.db.query<any>(
      `SELECT * FROM demand_relations
       WHERE id = $1 AND deleted_at IS NULL
         AND (source_demand_id = $2 OR target_demand_id = $2)`,
      [relationId, demandId],
    );
    if (cur.rows.length === 0) {
      throw new NotFoundException('Vínculo não encontrado.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE demand_relations
         SET deleted_at = clock_timestamp(),
             deleted_by_id = $1,
             deletion_reason = $2
         WHERE id = $3`,
        [user.id, dto.reason.trim(), relationId],
      );

      await this.auditService.record(
        {
          entityType: 'DEMAND',
          entityId: demandId,
          action: 'UNLINK_DEMAND',
          previousValues: {
            relationId,
            relationType: cur.rows[0].relation_type,
          },
          newValues: { unlinked: true },
          reason: dto.reason.trim(),
        },
        tx,
      );
    });

    return this.getById(demandId, user);
  }

  private snapshotDemandForAudit(row: any): Record<string, unknown> {
    return {
      code: row.code,
      title: row.title,
      descriptionPlain: row.description_plain,
      originEvidence: row.origin_evidence,
      originChannel: row.origin_channel,
      priority: row.priority,
      status: row.status,
      requesterId: row.requester_id,
      assigneeId: row.assignee_id,
      departmentId: row.department_id,
      systemId: row.system_id,
      categoryId: row.category_id,
      tags: row.tags,
      dueDate: row.due_date ? new Date(row.due_date).toISOString() : null,
      underAuditHold: row.under_audit_hold,
    };
  }

  private mapSummary(r: any): DemandSummaryDto {
    return {
      id: r.id,
      code: r.code,
      title: r.title,
      priority: r.priority,
      status: r.status,
      originChannel: r.origin_channel,
      originEvidence: r.origin_evidence,
      requesterId: r.requester_id,
      requesterName: r.requester_name,
      assigneeId: r.assignee_id ?? null,
      assigneeName: r.assignee_name ?? null,
      departmentId: r.department_id,
      departmentName: r.department_name,
      systemId: r.system_id ?? null,
      systemName: r.system_name ?? null,
      categoryId: r.category_id ?? null,
      categoryName: r.category_name ?? null,
      tags: Array.isArray(r.tags) ? r.tags : [],
      requestedAt: new Date(r.requested_at).toISOString(),
      dueDate: r.due_date ? new Date(r.due_date).toISOString() : null,
      completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
      underAuditHold: Boolean(r.under_audit_hold),
      deletedAt: r.deleted_at ? new Date(r.deleted_at).toISOString() : null,
      deletionReason: r.deletion_reason ?? null,
      commentsCount: Number(r.comments_count || 0),
      attachmentsCount: Number(r.attachments_count || 0),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }
}
