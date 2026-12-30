import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TaskDetailDto,
  TaskExecutiveSummaryDto,
  TaskPriority,
  TaskRulerStage,
  TaskStatus,
  TaskSummaryDto,
  TaskUpdateDto,
  TaskUpdateEventType,
  UserRole,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';
import {
  AuthenticatedUser,
  CurrentUser,
  getAllowedDepartmentIds,
  Roles,
} from '../../common/decorators';

class CreateTaskDto {
  @IsString()
  @MinLength(3, { message: 'O título deve ter pelo menos 3 caracteres.' })
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsIn(TASK_PRIORITIES)
  priority: TaskPriority;

  @IsOptional()
  @IsUUID('4', { message: 'Selecione um usuário responsável válido.' })
  assigneeId?: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'Selecione um setor válido.' })
  departmentId?: string | null;

  @IsOptional()
  @IsUUID('4')
  superiorManagerId?: string | null;

  @IsDateString({}, { message: 'Informe um prazo válido.' })
  dueDate: string;
}

class UpdateTaskDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: TaskPriority;

  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: TaskStatus;

  @IsOptional()
  assigneeId?: string | null;

  @IsOptional()
  departmentId?: string | null;

  @IsOptional()
  superiorManagerId?: string | null;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;
}

class AddTaskUpdateDto {
  @IsString()
  @IsNotEmpty({ message: 'Descreva o acompanhamento ou comentário.' })
  message: string;

  @IsOptional()
  @IsIn(['ABERTA', 'EM_ANDAMENTO'])
  status?: 'ABERTA' | 'EM_ANDAMENTO';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;
}

class DeliverTaskDto {
  @IsString()
  @MinLength(3, { message: 'Descreva o resumo da entrega realizada.' })
  deliveryNotes: string;
}

class ValidateTaskDto {
  @IsBoolean()
  approved: boolean;

  @IsOptional()
  @IsString()
  notes?: string;
}

function getLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function computeDateFlags(dueDateIso: string, status: TaskStatus) {
  const closed = status === 'CONCLUIDA' || status === 'CANCELADA';
  if (closed) {
    return {
      isOverdue: false,
      overdueDays: 0,
      isDueToday: false,
      isDueSoon48h: false,
      calendarDaysDiff: -999,
      hoursUntilDue: 9999,
    };
  }

  const now = new Date();
  const due = new Date(dueDateIso);
  const todayMidnight = startOfLocalDay(now);
  const dueMidnight = startOfLocalDay(due);
  const calendarDaysDiff = Math.round((todayMidnight - dueMidnight) / (24 * 60 * 60 * 1000));
  const hoursUntilDue = (due.getTime() - now.getTime()) / (60 * 60 * 1000);

  const isOverdue = calendarDaysDiff >= 1;
  const overdueDays = isOverdue ? calendarDaysDiff : 0;
  const isDueToday = calendarDaysDiff === 0;
  const isDueSoon48h = calendarDaysDiff < 0 && hoursUntilDue > 0 && hoursUntilDue <= 48;

  return {
    isOverdue,
    overdueDays,
    isDueToday,
    isDueSoon48h,
    calendarDaysDiff,
    hoursUntilDue,
  };
}

function formatDateBrShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pt-BR');
  } catch {
    return iso;
  }
}

@Injectable()
export class TasksService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TasksService.name);
  private schedulerRef: NodeJS.Timeout | null = null;
  private startupTimerRef: NodeJS.Timeout | null = null;

  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test') {
      this.startupTimerRef = setTimeout(() => {
        this.runScheduledAutomations().catch((e) =>
          this.logger.warn(`Falha na rotina inicial de tarefas: ${e.message}`),
        );
      }, 15_000);
      this.startupTimerRef.unref?.();

      this.schedulerRef = setInterval(() => {
        this.runScheduledAutomations().catch((e) =>
          this.logger.warn(`Falha na rotina periódica de tarefas: ${e.message}`),
        );
      }, 10 * 60 * 1000);
      this.schedulerRef.unref?.();
    }
  }

  onModuleDestroy() {
    if (this.startupTimerRef) {
      clearTimeout(this.startupTimerRef);
      this.startupTimerRef = null;
    }
    if (this.schedulerRef) {
      clearInterval(this.schedulerRef);
      this.schedulerRef = null;
    }
  }

  private async runScheduledAutomations() {
    await this.runCollectionRuler();
    const now = new Date();
    if (now.getHours() >= 7) {
      await this.runDailyExecutiveDigest(false);
    }
  }

  private mapTaskRow(row: any): TaskSummaryDto {
    const dueDateIso = new Date(row.due_date).toISOString();
    const status = row.status as TaskStatus;
    const flags = computeDateFlags(dueDateIso, status);
    const assigneeId: string | null = row.assignee_id ?? null;
    return {
      id: row.id,
      code: row.code,
      title: row.title,
      description: row.description || '',
      priority: row.priority as TaskPriority,
      status,
      progressPercent: Number(row.progress_percent ?? 0),
      targetScope: assigneeId ? 'USER' : 'SECTOR',
      departmentId: row.department_id ?? null,
      departmentName: row.department_name ?? null,
      requesterId: row.requester_id,
      requesterName: row.requester_name || 'Usuário',
      assigneeId,
      assigneeName: assigneeId ? row.assignee_name || 'Usuário' : null,
      handledById: row.handled_by_id ?? null,
      handledByName: row.handled_by_name ?? null,
      superiorManagerId: row.superior_manager_id ?? null,
      superiorManagerName: row.superior_manager_name ?? null,
      dueDate: dueDateIso,
      deliveredAt: row.delivered_at ? new Date(row.delivered_at).toISOString() : null,
      deliveryNotes: row.delivery_notes ?? null,
      validatedAt: row.validated_at ? new Date(row.validated_at).toISOString() : null,
      validatedById: row.validated_by_id ?? null,
      validatedByName: row.validated_by_name ?? null,
      validationNotes: row.validation_notes ?? null,
      isOverdue: flags.isOverdue,
      overdueDays: flags.overdueDays,
      isDueToday: flags.isDueToday,
      isDueSoon48h: flags.isDueSoon48h,
      updatesCount: Number(row.updates_count ?? 0),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  private mapUpdateRow(row: any): TaskUpdateDto {
    return {
      id: row.id,
      taskId: row.task_id,
      eventType: row.event_type as TaskUpdateEventType,
      authorId: row.author_id ?? null,
      authorName: row.author_name || 'Sistema',
      message: row.message,
      previousStatus: (row.previous_status as TaskStatus) ?? null,
      newStatus: (row.new_status as TaskStatus) ?? null,
      progressPercent:
        row.progress_percent !== null && row.progress_percent !== undefined
          ? Number(row.progress_percent)
          : null,
      rulerStage: (row.ruler_stage as TaskRulerStage) ?? null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private async getUserDepartmentIds(userId: string): Promise<string[]> {
    const [uRes, extraRes] = await Promise.all([
      this.db.query<{ department_id: string | null }>(
        'SELECT department_id FROM users WHERE id = $1 LIMIT 1',
        [userId],
      ),
      this.db.query<{ department_id: string }>(
        'SELECT department_id FROM user_department_access WHERE user_id = $1',
        [userId],
      ),
    ]);
    const set = new Set<string>();
    if (uRes.rows[0]?.department_id) set.add(uRes.rows[0].department_id);
    for (const r of extraRes.rows) {
      if (r.department_id) set.add(r.department_id);
    }
    return Array.from(set);
  }

  private async getSectorActiveUserIds(
    departmentId: string,
    excludeUserId?: string,
  ): Promise<string[]> {
    const res = await this.db.query<{ id: string }>(
      `SELECT DISTINCT u.id
       FROM users u
       LEFT JOIN user_department_access uda ON uda.user_id = u.id
       WHERE u.is_active = true
         AND (u.department_id = $1 OR uda.department_id = $1)`,
      [departmentId],
    );
    const allIds = res.rows.map((r) => r.id);
    if (!excludeUserId) return allIds;
    const filtered = allIds.filter((id) => id !== excludeUserId);
    // Se houver outros usuários no setor, exclui o solicitante; caso contrário notifica mesmo assim
    return filtered.length > 0 ? filtered : allIds;
  }

  private buildScopeClause(
    user: AuthenticatedUser,
    params: unknown[],
    alias = 't',
  ): string {
    if (user.role === 'ADMIN' || user.role === 'AUDITOR') {
      return '1=1';
    }
    const allowedDepts = getAllowedDepartmentIds(user);
    params.push(user.id);
    const uIdx = params.length;

    // Tarefas diretas para um usuário específico chegam e aparecem apenas para ele
    // (além do solicitante, gestor superior e Admin/Auditor).
    // Tarefas abertas para um SETOR (assignee_id IS NULL) aparecem para TODOS do setor.
    if (allowedDepts.length > 0) {
      params.push(allowedDepts);
      const dIdx = params.length;
      return `(
        ${alias}.requester_id = $${uIdx}
        OR ${alias}.assignee_id = $${uIdx}
        OR ${alias}.handled_by_id = $${uIdx}
        OR ${alias}.superior_manager_id = $${uIdx}
        OR (${alias}.assignee_id IS NULL AND ${alias}.department_id = ANY($${dIdx}::uuid[]))
      )`;
    }

    return `(
      ${alias}.requester_id = $${uIdx}
      OR ${alias}.assignee_id = $${uIdx}
      OR ${alias}.handled_by_id = $${uIdx}
      OR ${alias}.superior_manager_id = $${uIdx}
    )`;
  }

  private canViewTask(user: AuthenticatedUser, task: TaskSummaryDto): boolean {
    if (user.role === 'ADMIN' || user.role === 'AUDITOR') return true;
    if (
      task.requesterId === user.id ||
      task.assigneeId === user.id ||
      task.handledById === user.id ||
      task.superiorManagerId === user.id
    ) {
      return true;
    }
    if (task.assigneeId === null && task.departmentId) {
      const allowed = getAllowedDepartmentIds(user);
      return allowed.includes(task.departmentId);
    }
    return false;
  }

  private canParticipateTask(user: AuthenticatedUser, task: TaskSummaryDto): boolean {
    if (user.role === 'AUDITOR') return false;
    if (user.role === 'ADMIN') return true;
    if (
      task.assigneeId === user.id ||
      task.handledById === user.id ||
      task.requesterId === user.id ||
      task.superiorManagerId === user.id
    ) {
      return true;
    }
    if (task.assigneeId === null && task.departmentId) {
      const allowed = getAllowedDepartmentIds(user);
      return allowed.includes(task.departmentId);
    }
    return false;
  }

  private canManageTask(user: AuthenticatedUser, task: TaskSummaryDto): boolean {
    if (user.role === 'AUDITOR') return false;
    if (user.role === 'ADMIN') return true;
    if (task.requesterId === user.id || task.superiorManagerId === user.id) return true;
    if (user.role === 'GESTOR' && task.departmentId) {
      const allowed = getAllowedDepartmentIds(user);
      if (allowed.includes(task.departmentId) && task.assigneeId === null) {
        return true;
      }
    }
    return false;
  }

  private async logTaskUpdate(params: {
    taskId: string;
    eventType: TaskUpdateEventType;
    authorId?: string | null;
    authorName: string;
    message: string;
    previousStatus?: TaskStatus | null;
    newStatus?: TaskStatus | null;
    progressPercent?: number | null;
    rulerStage?: TaskRulerStage | null;
  }) {
    await this.db.query(
      `INSERT INTO task_updates (
         task_id, event_type, author_id, author_name, message,
         previous_status, new_status, progress_percent, ruler_stage
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        params.taskId,
        params.eventType,
        params.authorId ?? null,
        params.authorName,
        params.message,
        params.previousStatus ?? null,
        params.newStatus ?? null,
        params.progressPercent ?? null,
        params.rulerStage ?? null,
      ],
    );
  }

  async listAssignableUsers(user: AuthenticatedUser) {
    if (user.role === 'AUDITOR') return [];
    const res = await this.db.query<any>(
      `SELECT u.id, u.name, u.email, u.role, u.department_id, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.is_active = true
       ORDER BY u.name ASC`,
    );
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role as UserRole,
      departmentId: r.department_id ?? null,
      departmentName: r.department_name ?? null,
    }));
  }

  async listTasks(
    user: AuthenticatedUser,
    filters: {
      status?: string;
      priority?: string;
      assigneeId?: string;
      departmentId?: string;
      q?: string;
      onlyOverdue?: string;
      onlyMine?: string;
    } = {},
  ): Promise<TaskSummaryDto[]> {
    const params: unknown[] = [];
    const conditions: string[] = [this.buildScopeClause(user, params, 't')];

    if (filters.status && filters.status !== 'ALL') {
      params.push(filters.status);
      conditions.push(`t.status = $${params.length}`);
    }
    if (filters.priority && filters.priority !== 'ALL') {
      params.push(filters.priority);
      conditions.push(`t.priority = $${params.length}`);
    }
    if (filters.assigneeId) {
      params.push(filters.assigneeId);
      conditions.push(`(t.assignee_id = $${params.length} OR t.handled_by_id = $${params.length})`);
    }
    if (filters.departmentId) {
      params.push(filters.departmentId);
      conditions.push(`t.department_id = $${params.length}`);
    }
    if (filters.onlyMine === 'true') {
      params.push(user.id);
      const uIdx = params.length;
      conditions.push(`(t.assignee_id = $${uIdx} OR t.handled_by_id = $${uIdx})`);
    }
    if (filters.q?.trim()) {
      params.push(`%${filters.q.trim().toLowerCase()}%`);
      const qIdx = params.length;
      conditions.push(
        `(LOWER(t.code) LIKE $${qIdx} OR LOWER(t.title) LIKE $${qIdx} OR LOWER(t.description) LIKE $${qIdx} OR LOWER(COALESCE(ua.name, '')) LIKE $${qIdx} OR LOWER(COALESCE(uh.name, '')) LIKE $${qIdx} OR LOWER(COALESCE(d.name, '')) LIKE $${qIdx})`,
      );
    }

    const res = await this.db.query<any>(
      `SELECT t.*,
              d.name AS department_name,
              ur.name AS requester_name,
              ua.name AS assignee_name,
              uh.name AS handled_by_name,
              us.name AS superior_manager_name,
              uv.name AS validated_by_name,
              (SELECT COUNT(*) FROM task_updates tu WHERE tu.task_id = t.id) AS updates_count
       FROM tasks t
       LEFT JOIN departments d ON d.id = t.department_id
       LEFT JOIN users ur ON ur.id = t.requester_id
       LEFT JOIN users ua ON ua.id = t.assignee_id
       LEFT JOIN users uh ON uh.id = t.handled_by_id
       LEFT JOIN users us ON us.id = t.superior_manager_id
       LEFT JOIN users uv ON uv.id = t.validated_by_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY
         CASE WHEN t.status IN ('CONCLUIDA', 'CANCELADA') THEN 1 ELSE 0 END ASC,
         t.due_date ASC,
         t.created_at DESC`,
      params,
    );

    let items = res.rows.map((r) => this.mapTaskRow(r));
    if (filters.onlyOverdue === 'true') {
      items = items.filter((t) => t.isOverdue);
    }
    return items;
  }

  async getTaskById(user: AuthenticatedUser, id: string): Promise<TaskDetailDto> {
    const res = await this.db.query<any>(
      `SELECT t.*,
              d.name AS department_name,
              ur.name AS requester_name,
              ua.name AS assignee_name,
              uh.name AS handled_by_name,
              us.name AS superior_manager_name,
              uv.name AS validated_by_name,
              (SELECT COUNT(*) FROM task_updates tu WHERE tu.task_id = t.id) AS updates_count
       FROM tasks t
       LEFT JOIN departments d ON d.id = t.department_id
       LEFT JOIN users ur ON ur.id = t.requester_id
       LEFT JOIN users ua ON ua.id = t.assignee_id
       LEFT JOIN users uh ON uh.id = t.handled_by_id
       LEFT JOIN users us ON us.id = t.superior_manager_id
       LEFT JOIN users uv ON uv.id = t.validated_by_id
       WHERE t.id = $1
       LIMIT 1`,
      [id],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Tarefa não encontrada.');
    }
    const summary = this.mapTaskRow(res.rows[0]);
    if (!this.canViewTask(user, summary)) {
      throw new ForbiddenException('Você não possui permissão para visualizar esta tarefa.');
    }

    const updatesRes = await this.db.query<any>(
      `SELECT * FROM task_updates WHERE task_id = $1 ORDER BY created_at DESC`,
      [id],
    );
    const updates = updatesRes.rows.map((u) => this.mapUpdateRow(u));
    const triggeredSet = new Set<TaskRulerStage>();
    for (const u of updates) {
      if (u.rulerStage) triggeredSet.add(u.rulerStage);
    }

    return {
      ...summary,
      updates,
      triggeredRulerStages: Array.from(triggeredSet),
    };
  }

  private async nextTaskCode(): Promise<string> {
    const year = new Date().getFullYear();
    return this.db.transaction(async (tx) => {
      const res = await tx.query<{ last_number: number }>(
        `INSERT INTO task_counters (year, last_number)
         VALUES ($1, 1)
         ON CONFLICT (year) DO UPDATE SET last_number = task_counters.last_number + 1
         RETURNING last_number`,
        [year],
      );
      const seq = String(res.rows[0].last_number).padStart(4, '0');
      return `TAR-${year}-${seq}`;
    });
  }

  async createTask(user: AuthenticatedUser, dto: CreateTaskDto): Promise<TaskDetailDto> {
    if (user.role === 'AUDITOR') {
      throw new ForbiddenException('Perfil Auditor é somente leitura.');
    }

    const hasAssignee = Boolean(dto.assigneeId);
    const hasDepartment = Boolean(dto.departmentId);
    if (!hasAssignee && !hasDepartment) {
      throw new BadRequestException(
        'Selecione um Setor (para todos do setor) ou um Usuário Específico.',
      );
    }

    let assignee: { id: string; name: string; department_id: string | null } | null = null;
    if (hasAssignee) {
      const assigneeRes = await this.db.query<any>(
        'SELECT id, name, department_id, is_active FROM users WHERE id = $1 LIMIT 1',
        [dto.assigneeId],
      );
      const row = assigneeRes.rows[0];
      if (!row || !row.is_active) {
        throw new BadRequestException('Usuário responsável não encontrado ou inativo.');
      }
      assignee = row;
    }

    let resolvedDeptId: string | null = dto.departmentId || assignee?.department_id || null;
    let resolvedDeptName: string | null = null;
    if (resolvedDeptId) {
      const deptRes = await this.db.query<{ id: string; name: string }>(
        'SELECT id, name FROM departments WHERE id = $1 LIMIT 1',
        [resolvedDeptId],
      );
      if (deptRes.rows.length === 0) {
        throw new BadRequestException('Setor selecionado não encontrado.');
      }
      resolvedDeptName = deptRes.rows[0].name;
    }

    const code = await this.nextTaskCode();
    const dueIso = new Date(dto.dueDate).toISOString();

    const ins = await this.db.query<{ id: string }>(
      `INSERT INTO tasks (
         code, title, description, priority, status, progress_percent,
         department_id, requester_id, assignee_id, handled_by_id, superior_manager_id, due_date
       ) VALUES ($1, $2, $3, $4, 'ABERTA', 0, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        code,
        dto.title.trim(),
        (dto.description || '').trim(),
        dto.priority,
        resolvedDeptId,
        user.id,
        assignee ? assignee.id : null,
        assignee ? assignee.id : null,
        dto.superiorManagerId || null,
        dueIso,
      ],
    );

    const taskId = ins.rows[0].id;

    const targetDescription = assignee
      ? `o usuário ${assignee.name}`
      : `o setor ${resolvedDeptName || 'designado'}`;

    await this.logTaskUpdate({
      taskId,
      eventType: 'CRIACAO',
      authorId: user.id,
      authorName: user.name,
      message: `Tarefa aberta para ${targetDescription} com prioridade ${TASK_PRIORITY_LABELS[dto.priority]} e prazo até ${formatDateBrShort(dueIso)}.`,
      newStatus: 'ABERTA',
      progressPercent: 0,
    });

    // REGRA 1 DA RÉGUA: Ao delegar -> Notificar o responsável (usuário específico ou todos do setor)
    let notifiedCount = 0;
    if (assignee) {
      const ok = await this.notifications.notifyUser({
        userId: assignee.id,
        type: 'TASK_DELEGATED',
        title: `Nova tarefa para você: ${code}`,
        body: `${user.name} abriu "${dto.title.trim()}" (Prioridade: ${TASK_PRIORITY_LABELS[dto.priority]}) com prazo até ${formatDateBrShort(dueIso)}.`,
        linkUrl: `/tasks/${taskId}`,
        dedupeKey: `TASK_DELEGATED:${taskId}:${assignee.id}`,
        sendEmail: true,
      });
      if (ok) notifiedCount++;
    } else if (resolvedDeptId) {
      const sectorUsers = await this.getSectorActiveUserIds(resolvedDeptId, user.id);
      for (const uid of sectorUsers) {
        const ok = await this.notifications.notifyUser({
          userId: uid,
          type: 'TASK_DELEGATED',
          title: `Nova tarefa para o setor ${resolvedDeptName || ''}: ${code}`.trim(),
          body: `${user.name} abriu "${dto.title.trim()}" para o setor (Prioridade: ${TASK_PRIORITY_LABELS[dto.priority]}, prazo ${formatDateBrShort(dueIso)}). Clique para assumir o tratamento.`,
          linkUrl: `/tasks/${taskId}`,
          dedupeKey: `TASK_DELEGATED:${taskId}:${uid}`,
          sendEmail: true,
        });
        if (ok) notifiedCount++;
      }
    }

    if (notifiedCount > 0) {
      await this.logTaskUpdate({
        taskId,
        eventType: 'COBRANCA_AUTOMATICA',
        authorName: 'Régua Automática',
        message: assignee
          ? `Ao delegar: responsável ${assignee.name} notificado automaticamente.`
          : `Ao delegar: ${notifiedCount} membro(s) do setor ${resolvedDeptName || ''} notificado(s) automaticamente.`,
        rulerStage: 'DELEGATED',
      });
    }

    await this.audit.record({
      entityType: 'TASK',
      entityId: taskId,
      action: 'TASK_CREATED',
      newValues: {
        code,
        title: dto.title.trim(),
        priority: dto.priority,
        targetScope: assignee ? 'USER' : 'SECTOR',
        assigneeId: assignee?.id ?? null,
        departmentId: resolvedDeptId,
        dueDate: dueIso,
      },
    });

    return this.getTaskById(user, taskId);
  }

  async claimTask(user: AuthenticatedUser, id: string): Promise<TaskDetailDto> {
    if (user.role === 'AUDITOR') {
      throw new ForbiddenException('Perfil Auditor é somente leitura.');
    }
    const existing = await this.getTaskById(user, id);
    if (!this.canParticipateTask(user, existing)) {
      throw new ForbiddenException('Você não possui permissão para assumir esta tarefa.');
    }
    if (existing.status === 'CONCLUIDA' || existing.status === 'CANCELADA') {
      throw new BadRequestException('Esta tarefa já está encerrada.');
    }

    const nextStatus: TaskStatus =
      existing.status === 'ABERTA' ? 'EM_ANDAMENTO' : existing.status;
    const nextProgress = Math.max(existing.progressPercent, 10);

    await this.db.query(
      `UPDATE tasks
       SET handled_by_id = $1,
           status = $2,
           progress_percent = $3,
           updated_at = clock_timestamp()
       WHERE id = $4`,
      [user.id, nextStatus, nextProgress, id],
    );

    await this.logTaskUpdate({
      taskId: id,
      eventType: 'ASSUMIDA',
      authorId: user.id,
      authorName: user.name,
      message: `${user.name} assumiu o tratamento da tarefa.`,
      previousStatus: nextStatus !== existing.status ? existing.status : null,
      newStatus: nextStatus !== existing.status ? nextStatus : null,
      progressPercent: nextProgress,
    });

    if (existing.requesterId && existing.requesterId !== user.id) {
      await this.notifications.notifyUser({
        userId: existing.requesterId,
        type: 'COMMENTED',
        title: `Tarefa assumida: ${existing.code}`,
        body: `${user.name} assumiu o tratamento de "${existing.title}".`,
        linkUrl: `/tasks/${id}`,
      });
    }

    return this.getTaskById(user, id);
  }

  async updateTask(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateTaskDto,
  ): Promise<TaskDetailDto> {
    const existing = await this.getTaskById(user, id);
    if (!this.canManageTask(user, existing)) {
      throw new ForbiddenException('Você não possui permissão para editar os dados desta tarefa.');
    }

    let nextAssigneeId = existing.assigneeId;
    let nextAssigneeName = existing.assigneeName;
    let nextHandledById = existing.handledById;
    let nextDepartmentId =
      dto.departmentId !== undefined ? dto.departmentId : existing.departmentId;

    if (dto.assigneeId !== undefined && dto.assigneeId !== existing.assigneeId) {
      if (dto.assigneeId === null || dto.assigneeId === '') {
        nextAssigneeId = null;
        nextAssigneeName = null;
      } else {
        const aRes = await this.db.query<any>(
          'SELECT id, name, department_id, is_active FROM users WHERE id = $1 LIMIT 1',
          [dto.assigneeId],
        );
        const nextAssignee = aRes.rows[0];
        if (!nextAssignee || !nextAssignee.is_active) {
          throw new BadRequestException('Novo responsável não encontrado ou inativo.');
        }
        nextAssigneeId = nextAssignee.id;
        nextAssigneeName = nextAssignee.name;
        nextHandledById = nextAssignee.id;
        if (dto.departmentId === undefined && nextAssignee.department_id) {
          nextDepartmentId = nextAssignee.department_id;
        }
      }
    }

    const nextTitle = dto.title !== undefined ? dto.title.trim() : existing.title;
    const nextDesc = dto.description !== undefined ? dto.description.trim() : existing.description;
    const nextPriority = dto.priority ?? existing.priority;
    const nextStatus = dto.status ?? existing.status;
    const nextDueDate = dto.dueDate ? new Date(dto.dueDate).toISOString() : existing.dueDate;
    const nextSuperiorId =
      dto.superiorManagerId !== undefined ? dto.superiorManagerId : existing.superiorManagerId;
    const nextProgress =
      dto.progressPercent !== undefined ? dto.progressPercent : existing.progressPercent;

    await this.db.query(
      `UPDATE tasks
       SET title = $1,
           description = $2,
           priority = $3,
           status = $4,
           assignee_id = $5,
           handled_by_id = $6,
           department_id = $7,
           superior_manager_id = $8,
           due_date = $9,
           progress_percent = $10,
           updated_at = clock_timestamp()
       WHERE id = $11`,
      [
        nextTitle,
        nextDesc,
        nextPriority,
        nextStatus,
        nextAssigneeId,
        nextHandledById,
        nextDepartmentId,
        nextSuperiorId || null,
        nextDueDate,
        nextProgress,
        id,
      ],
    );

    if (nextAssigneeId !== existing.assigneeId && nextAssigneeId) {
      await this.logTaskUpdate({
        taskId: id,
        eventType: 'REATRIBUICAO',
        authorId: user.id,
        authorName: user.name,
        message: `Responsável alterado para ${nextAssigneeName}.`,
      });
      await this.notifications.notifyUser({
        userId: nextAssigneeId,
        type: 'TASK_DELEGATED',
        title: `Tarefa delegada para você: ${existing.code}`,
        body: `${user.name} atribuiu "${nextTitle}" (Prioridade: ${TASK_PRIORITY_LABELS[nextPriority]}) com prazo até ${formatDateBrShort(nextDueDate)}.`,
        linkUrl: `/tasks/${id}`,
        dedupeKey: `TASK_REASSIGNED:${id}:${nextAssigneeId}:${Date.now()}`,
        sendEmail: true,
      });
    }

    if (nextStatus !== existing.status) {
      await this.logTaskUpdate({
        taskId: id,
        eventType: 'STATUS_ALTERADO',
        authorId: user.id,
        authorName: user.name,
        message: `Status alterado de ${TASK_STATUS_LABELS[existing.status]} para ${TASK_STATUS_LABELS[nextStatus]}.`,
        previousStatus: existing.status,
        newStatus: nextStatus,
      });
    }

    await this.audit.record({
      entityType: 'TASK',
      entityId: id,
      action: 'TASK_UPDATED',
      previousValues: {
        title: existing.title,
        priority: existing.priority,
        status: existing.status,
        assigneeId: existing.assigneeId,
        dueDate: existing.dueDate,
      },
      newValues: {
        title: nextTitle,
        priority: nextPriority,
        status: nextStatus,
        assigneeId: nextAssigneeId,
        dueDate: nextDueDate,
      },
    });

    return this.getTaskById(user, id);
  }

  async addUpdate(
    user: AuthenticatedUser,
    id: string,
    dto: AddTaskUpdateDto,
  ): Promise<TaskDetailDto> {
    if (user.role === 'AUDITOR') {
      throw new ForbiddenException('Perfil auditor é somente leitura.');
    }
    const existing = await this.getTaskById(user, id);
    if (!this.canParticipateTask(user, existing)) {
      throw new ForbiddenException('Você não pode atualizar esta tarefa.');
    }
    if (existing.status === 'CONCLUIDA' || existing.status === 'CANCELADA') {
      throw new BadRequestException('Esta tarefa já está encerrada.');
    }

    const nextStatus = dto.status ?? (existing.status === 'ABERTA' ? 'EM_ANDAMENTO' : existing.status);
    const nextProgress =
      dto.progressPercent !== undefined ? dto.progressPercent : existing.progressPercent;

    // Se a tarefa é do setor e ninguém assumiu ainda (ou o membro do setor respondeu),
    // registra quem está tratando
    const isTargetMember =
      existing.assigneeId === user.id ||
      (existing.assigneeId === null &&
        Boolean(existing.departmentId && getAllowedDepartmentIds(user).includes(existing.departmentId)));
    const nextHandledById =
      existing.handledById || (isTargetMember ? user.id : null);
    const justClaimed = !existing.handledById && nextHandledById === user.id;

    await this.db.query(
      `UPDATE tasks
       SET status = $1,
           progress_percent = $2,
           handled_by_id = $3,
           updated_at = clock_timestamp()
       WHERE id = $4`,
      [nextStatus, nextProgress, nextHandledById, id],
    );

    if (justClaimed) {
      await this.logTaskUpdate({
        taskId: id,
        eventType: 'ASSUMIDA',
        authorId: user.id,
        authorName: user.name,
        message: `${user.name} assumiu o tratamento da tarefa.`,
      });
    }

    const eventType: TaskUpdateEventType =
      nextStatus !== existing.status
        ? 'STATUS_ALTERADO'
        : nextProgress !== existing.progressPercent
          ? 'PROGRESSO_ALTERADO'
          : 'COMENTARIO';

    await this.logTaskUpdate({
      taskId: id,
      eventType,
      authorId: user.id,
      authorName: user.name,
      message: dto.message.trim(),
      previousStatus: nextStatus !== existing.status ? existing.status : null,
      newStatus: nextStatus !== existing.status ? nextStatus : null,
      progressPercent: nextProgress,
    });

    // Notifica a outra parte envolvida sobre o acompanhamento
    const notifyTargetId =
      user.id === existing.requesterId
        ? nextHandledById || existing.assigneeId
        : existing.requesterId;
    if (notifyTargetId && notifyTargetId !== user.id) {
      await this.notifications.notifyUser({
        userId: notifyTargetId,
        type: 'COMMENTED',
        title: `Atualização na tarefa ${existing.code}`,
        body: `${user.name} (${nextProgress}%): ${dto.message.trim().slice(0, 180)}`,
        linkUrl: `/tasks/${id}`,
      });
    }

    return this.getTaskById(user, id);
  }

  async deliverTask(
    user: AuthenticatedUser,
    id: string,
    dto: DeliverTaskDto,
  ): Promise<TaskDetailDto> {
    if (user.role === 'AUDITOR') {
      throw new ForbiddenException('Perfil auditor é somente leitura.');
    }
    const existing = await this.getTaskById(user, id);
    if (!this.canParticipateTask(user, existing)) {
      throw new ForbiddenException('Sem permissão para registrar a entrega desta tarefa.');
    }
    if (existing.status === 'CONCLUIDA' || existing.status === 'CANCELADA') {
      throw new BadRequestException('Esta tarefa já foi encerrada.');
    }

    const nextHandledById = existing.handledById || user.id;

    await this.db.query(
      `UPDATE tasks
       SET status = 'AGUARDANDO_VALIDACAO',
           progress_percent = 100,
           handled_by_id = $1,
           delivered_at = clock_timestamp(),
           delivery_notes = $2,
           updated_at = clock_timestamp()
       WHERE id = $3`,
      [nextHandledById, dto.deliveryNotes.trim(), id],
    );

    await this.logTaskUpdate({
      taskId: id,
      eventType: 'ENTREGA',
      authorId: user.id,
      authorName: user.name,
      message: dto.deliveryNotes.trim(),
      previousStatus: existing.status,
      newStatus: 'AGUARDANDO_VALIDACAO',
      progressPercent: 100,
    });

    // REGRA 6 DA RÉGUA: Na entrega -> Solicitar validação
    const validatorIds = await this.resolveValidatorRecipients(existing, user.id);
    const stamp = Date.now();
    let notifiedAny = false;
    for (const validatorId of validatorIds) {
      const ok = await this.notifications.notifyUser({
        userId: validatorId,
        type: 'TASK_VALIDATION_REQUESTED',
        title: `Validação solicitada: ${existing.code}`,
        body: `${user.name} entregou a tarefa "${existing.title}" e aguarda sua validação. Resumo: ${dto.deliveryNotes.trim().slice(0, 160)}`,
        linkUrl: `/tasks/${id}`,
        dedupeKey: `TASK_DELIVERED:${id}:${validatorId}:${stamp}`,
        sendEmail: true,
      });
      if (ok) notifiedAny = true;
    }

    if (notifiedAny) {
      await this.logTaskUpdate({
        taskId: id,
        eventType: 'COBRANCA_AUTOMATICA',
        authorName: 'Régua Automática',
        message: 'Na entrega: solicitação de validação enviada automaticamente ao solicitante/gestor.',
        rulerStage: 'DELIVERED_VALIDATION',
      });
    }

    await this.audit.record({
      entityType: 'TASK',
      entityId: id,
      action: 'TASK_DELIVERED',
      previousValues: { status: existing.status },
      newValues: { status: 'AGUARDANDO_VALIDACAO', deliveryNotes: dto.deliveryNotes.trim() },
    });

    return this.getTaskById(user, id);
  }

  async validateTask(
    user: AuthenticatedUser,
    id: string,
    dto: ValidateTaskDto,
  ): Promise<TaskDetailDto> {
    if (user.role === 'AUDITOR') {
      throw new ForbiddenException('Perfil Auditor é somente leitura.');
    }
    const existing = await this.getTaskById(user, id);
    if (!this.canManageTask(user, existing)) {
      throw new ForbiddenException(
        'Apenas quem abriu a tarefa, o gestor superior ou um administrador pode validar a entrega.',
      );
    }
    if (existing.status !== 'AGUARDANDO_VALIDACAO') {
      throw new BadRequestException('Esta tarefa não está aguardando validação.');
    }

    const notes = (dto.notes || '').trim();
    if (!dto.approved && notes.length < 3) {
      throw new BadRequestException(
        'Informe o motivo/ajuste necessário ao devolver a entrega.',
      );
    }

    const notifyTargetId = existing.handledById || existing.assigneeId;

    if (dto.approved) {
      await this.db.query(
        `UPDATE tasks
         SET status = 'CONCLUIDA',
             progress_percent = 100,
             validated_at = clock_timestamp(),
             validated_by_id = $1,
             validation_notes = $2,
             updated_at = clock_timestamp()
         WHERE id = $3`,
        [user.id, notes || 'Entrega validada e concluída.', id],
      );

      await this.logTaskUpdate({
        taskId: id,
        eventType: 'VALIDACAO_APROVADA',
        authorId: user.id,
        authorName: user.name,
        message: notes || 'Entrega aprovada e tarefa concluída.',
        previousStatus: 'AGUARDANDO_VALIDACAO',
        newStatus: 'CONCLUIDA',
        progressPercent: 100,
      });

      if (notifyTargetId && notifyTargetId !== user.id) {
        await this.notifications.notifyUser({
          userId: notifyTargetId,
          type: 'COMMENTED',
          title: `Entrega aprovada: ${existing.code}`,
          body: `${user.name} validou e concluiu a tarefa "${existing.title}".`,
          linkUrl: `/tasks/${id}`,
        });
      }
    } else {
      await this.db.query(
        `UPDATE tasks
         SET status = 'EM_ANDAMENTO',
             progress_percent = 80,
             validation_notes = $1,
             updated_at = clock_timestamp()
         WHERE id = $2`,
        [notes, id],
      );

      await this.logTaskUpdate({
        taskId: id,
        eventType: 'VALIDACAO_DEVOLVIDA',
        authorId: user.id,
        authorName: user.name,
        message: `Entrega devolvida para ajuste: ${notes}`,
        previousStatus: 'AGUARDANDO_VALIDACAO',
        newStatus: 'EM_ANDAMENTO',
        progressPercent: 80,
      });

      if (notifyTargetId) {
        await this.notifications.notifyUser({
          userId: notifyTargetId,
          type: 'TASK_DELEGATED',
          title: `Ajuste solicitado na tarefa ${existing.code}`,
          body: `${user.name} devolveu "${existing.title}" para ajuste: ${notes}`,
          linkUrl: `/tasks/${id}`,
          sendEmail: true,
        });
      }
    }

    await this.audit.record({
      entityType: 'TASK',
      entityId: id,
      action: dto.approved ? 'TASK_VALIDATED' : 'TASK_RETURNED',
      previousValues: { status: 'AGUARDANDO_VALIDACAO' },
      newValues: { status: dto.approved ? 'CONCLUIDA' : 'EM_ANDAMENTO', notes },
    });

    return this.getTaskById(user, id);
  }

  private async resolveValidatorRecipients(
    task: Pick<TaskSummaryDto, 'requesterId' | 'superiorManagerId' | 'departmentId'>,
    deliveredByUserId: string,
  ): Promise<string[]> {
    const recipients = new Set<string>();
    if (task.requesterId && task.requesterId !== deliveredByUserId) {
      recipients.add(task.requesterId);
    }
    if (recipients.size === 0 && task.superiorManagerId && task.superiorManagerId !== deliveredByUserId) {
      recipients.add(task.superiorManagerId);
    }
    if (recipients.size === 0) {
      const managers = await this.resolveSuperiorManagers(
        task.superiorManagerId,
        task.requesterId,
        task.departmentId,
        deliveredByUserId,
      );
      for (const m of managers) recipients.add(m);
    }
    if (recipients.size === 0 && task.requesterId) {
      recipients.add(task.requesterId);
    }
    return Array.from(recipients);
  }

  private async resolveSuperiorManagers(
    superiorManagerId: string | null,
    requesterId: string,
    departmentId: string | null,
    excludeUserId: string | null,
  ): Promise<string[]> {
    if (superiorManagerId && superiorManagerId !== excludeUserId) {
      return [superiorManagerId];
    }

    const recipients = new Set<string>();
    if (requesterId && requesterId !== excludeUserId) {
      recipients.add(requesterId);
    }

    if (departmentId) {
      const coordRes = await this.db.query<{ id: string }>(
        `SELECT DISTINCT u.id
         FROM users u
         LEFT JOIN user_department_access ud ON ud.user_id = u.id
         WHERE u.is_active = true
           AND u.role = 'GESTOR'
           AND (u.department_id = $1 OR ud.department_id = $1)
           ${excludeUserId ? 'AND u.id <> $2' : ''}`,
        excludeUserId ? [departmentId, excludeUserId] : [departmentId],
      );
      for (const r of coordRes.rows) recipients.add(r.id);
    }

    if (recipients.size === 0) {
      const adminRes = await this.db.query<{ id: string }>(
        `SELECT id FROM users WHERE is_active = true AND role = 'ADMIN' ${excludeUserId ? 'AND id <> $1' : ''}`,
        excludeUserId ? [excludeUserId] : [],
      );
      for (const r of adminRes.rows) recipients.add(r.id);
    }

    return Array.from(recipients);
  }

  private async resolveRulerRecipients(row: any): Promise<string[]> {
    if (row.assignee_id) return [row.assignee_id];
    if (row.handled_by_id) return [row.handled_by_id];
    if (row.department_id) {
      return this.getSectorActiveUserIds(row.department_id, row.requester_id);
    }
    return [];
  }

  async runCollectionRuler(): Promise<{
    due48hSent: number;
    dueTodaySent: number;
    overdue1dSent: number;
    overdue3dSent: number;
  }> {
    let due48hSent = 0;
    let dueTodaySent = 0;
    let overdue1dSent = 0;
    let overdue3dSent = 0;

    const res = await this.db.query<any>(
      `SELECT t.*,
              ua.name AS assignee_name,
              uh.name AS handled_by_name,
              d.name AS department_name
       FROM tasks t
       LEFT JOIN users ua ON ua.id = t.assignee_id
       LEFT JOIN users uh ON uh.id = t.handled_by_id
       LEFT JOIN departments d ON d.id = t.department_id
       WHERE t.status IN ('ABERTA', 'EM_ANDAMENTO')`,
    );

    const todayKey = getLocalDateKey(new Date());

    for (const row of res.rows) {
      const dueIso = new Date(row.due_date).toISOString();
      const dueDayKey = getLocalDateKey(new Date(row.due_date));
      const flags = computeDateFlags(dueIso, row.status as TaskStatus);
      const recipients = await this.resolveRulerRecipients(row);
      const ownerLabel =
        row.handled_by_name ||
        row.assignee_name ||
        (row.department_name ? `setor ${row.department_name}` : 'responsável');

      // 2. 48 horas antes -> Lembrar do vencimento
      if (flags.isDueSoon48h) {
        let fired = false;
        for (const uid of recipients) {
          const sent = await this.notifications.notifyUser({
            userId: uid,
            type: 'TASK_DUE_48H',
            title: `Lembrete (48h): ${row.code} vence em breve`,
            body: `A tarefa "${row.title}" (${row.code}) vence em ${formatDateBrShort(dueIso)}. Progresso atual: ${row.progress_percent}%.`,
            linkUrl: `/tasks/${row.id}`,
            dedupeKey: `TASK_DUE_48H:${row.id}:${uid}:${dueDayKey}`,
            sendEmail: true,
          });
          if (sent) {
            due48hSent++;
            fired = true;
          }
        }
        if (fired) {
          await this.logTaskUpdate({
            taskId: row.id,
            eventType: 'COBRANCA_AUTOMATICA',
            authorName: 'Régua Automática',
            message: `48 horas antes: lembrete de vencimento enviado para ${ownerLabel}.`,
            rulerStage: 'DUE_48H',
          });
        }
      }

      // 3. No dia do prazo -> Solicitar conclusão
      if (flags.isDueToday) {
        let fired = false;
        for (const uid of recipients) {
          const sent = await this.notifications.notifyUser({
            userId: uid,
            type: 'TASK_DUE_TODAY',
            title: `Vence hoje — Solicitar conclusão: ${row.code}`,
            body: `Hoje é o prazo final da tarefa "${row.title}" (${row.code}). Atualize o andamento ou registre a entrega para validação.`,
            linkUrl: `/tasks/${row.id}`,
            dedupeKey: `TASK_DUE_TODAY:${row.id}:${uid}:${todayKey}`,
            sendEmail: true,
          });
          if (sent) {
            dueTodaySent++;
            fired = true;
          }
        }
        if (fired) {
          await this.logTaskUpdate({
            taskId: row.id,
            eventType: 'COBRANCA_AUTOMATICA',
            authorName: 'Régua Automática',
            message: `No dia do prazo: solicitação de conclusão enviada para ${ownerLabel}.`,
            rulerStage: 'DUE_TODAY',
          });
        }
      }

      // 4. 1 dia de atraso -> Cobrar o responsável
      if (flags.overdueDays >= 1) {
        let fired = false;
        for (const uid of recipients) {
          const sent = await this.notifications.notifyUser({
            userId: uid,
            type: 'TASK_OVERDUE_1D',
            title: `Cobrança — Tarefa em atraso: ${row.code}`,
            body: `A tarefa "${row.title}" (${row.code}) está com ${flags.overdueDays} ${flags.overdueDays === 1 ? 'dia' : 'dias'} de atraso (prazo: ${formatDateBrShort(dueIso)}). Por favor, regularize ou entregue para validação.`,
            linkUrl: `/tasks/${row.id}`,
            dedupeKey: `TASK_OVERDUE_1D:${row.id}:${uid}:${dueDayKey}`,
            sendEmail: true,
          });
          if (sent) {
            overdue1dSent++;
            fired = true;
          }
        }
        if (fired) {
          await this.logTaskUpdate({
            taskId: row.id,
            eventType: 'COBRANCA_AUTOMATICA',
            authorName: 'Régua Automática',
            message: `1 dia de atraso: cobrança automática enviada para ${ownerLabel}.`,
            rulerStage: 'OVERDUE_1D',
          });
        }
      }

      // 5. 3 dias de atraso -> Notificar o gestor superior
      if (flags.overdueDays >= 3) {
        const superiors = await this.resolveSuperiorManagers(
          row.superior_manager_id ?? null,
          row.requester_id,
          row.department_id ?? null,
          row.handled_by_id || row.assignee_id || null,
        );
        let escalated = false;
        for (const supId of superiors) {
          const sent = await this.notifications.notifyUser({
            userId: supId,
            type: 'TASK_OVERDUE_3D',
            title: `Escalonamento (3+ dias de atraso): ${row.code}`,
            body: `A tarefa "${row.title}" (${row.code}), sob responsabilidade de ${ownerLabel}, atingiu ${flags.overdueDays} dias de atraso (prazo: ${formatDateBrShort(dueIso)}).`,
            linkUrl: `/tasks/${row.id}`,
            dedupeKey: `TASK_OVERDUE_3D:${row.id}:${supId}:${dueDayKey}`,
            sendEmail: true,
          });
          if (sent) {
            overdue3dSent++;
            escalated = true;
          }
        }
        if (escalated) {
          await this.logTaskUpdate({
            taskId: row.id,
            eventType: 'COBRANCA_AUTOMATICA',
            authorName: 'Régua Automática',
            message: `3 dias de atraso: escalonamento enviado automaticamente ao gestor superior (${superiors.length} destinatário${superiors.length === 1 ? '' : 's'}).`,
            rulerStage: 'OVERDUE_3D',
          });
        }
      }
    }

    return { due48hSent, dueTodaySent, overdue1dSent, overdue3dSent };
  }

  async getExecutiveSummary(user: AuthenticatedUser): Promise<TaskExecutiveSummaryDto> {
    const allTasks = await this.listTasks(user);
    const active = allTasks.filter((t) => t.status !== 'CONCLUIDA' && t.status !== 'CANCELADA');
    const overdueTasks = active.filter((t) => t.isOverdue);
    const criticalTasks = active.filter((t) => t.priority === 'CRITICA');
    const dueTodayTasks = active.filter((t) => t.isDueToday);
    const awaitingValidationTasks = active.filter((t) => t.status === 'AGUARDANDO_VALIDACAO');
    const completedCount = allTasks.filter((t) => t.status === 'CONCLUIDA').length;

    const taskIds = allTasks.map((t) => t.id);
    let recentRulerEvents: Array<TaskUpdateDto & { taskCode: string; taskTitle: string }> = [];
    if (taskIds.length > 0) {
      const evRes = await this.db.query<any>(
        `SELECT tu.*, t.code AS task_code, t.title AS task_title
         FROM task_updates tu
         INNER JOIN tasks t ON t.id = tu.task_id
         WHERE tu.event_type = 'COBRANCA_AUTOMATICA'
           AND tu.task_id = ANY($1::uuid[])
         ORDER BY tu.created_at DESC
         LIMIT 25`,
        [taskIds],
      );
      recentRulerEvents = evRes.rows.map((r) => ({
        ...this.mapUpdateRow(r),
        taskCode: r.task_code,
        taskTitle: r.task_title,
      }));
    }

    return {
      generatedAt: new Date().toISOString(),
      scheduledDigestHour: '07:00',
      totalActive: active.length,
      overdueCount: overdueTasks.length,
      criticalCount: criticalTasks.length,
      dueTodayCount: dueTodayTasks.length,
      awaitingValidationCount: awaitingValidationTasks.length,
      completedCount,
      overdueTasks,
      criticalTasks,
      dueTodayTasks,
      awaitingValidationTasks,
      recentRulerEvents,
    };
  }

  async runDailyExecutiveDigest(
    force = false,
    onlyForUser?: AuthenticatedUser,
  ): Promise<{ digestsSent: number }> {
    let digestsSent = 0;
    const todayKey = getLocalDateKey(new Date());

    const recipients: AuthenticatedUser[] = [];
    if (onlyForUser) {
      recipients.push(onlyForUser);
    } else {
      const usersRes = await this.db.query<any>(
        `SELECT id, email, name, role, department_id
         FROM users
         WHERE is_active = true AND role IN ('ADMIN', 'GESTOR')`,
      );
      for (const u of usersRes.rows) {
        const extraDepts = await this.getUserDepartmentIds(u.id);
        recipients.push({
          id: u.id,
          email: u.email,
          name: u.name,
          role: u.role as UserRole,
          departmentId: u.department_id ?? null,
          allowedDepartmentIds: extraDepts,
        });
      }
    }

    for (const target of recipients) {
      const summary = await this.getExecutiveSummary(target);
      const totalHighlights =
        summary.overdueCount +
        summary.criticalCount +
        summary.dueTodayCount +
        summary.awaitingValidationCount;

      if (!force && totalHighlights === 0) continue;

      const parts: string[] = [];
      parts.push(`${summary.overdueCount} atrasada(s)`);
      parts.push(`${summary.criticalCount} crítica(s)`);
      parts.push(`${summary.dueTodayCount} vence(m) hoje`);
      parts.push(`${summary.awaitingValidationCount} aguardando validação`);

      const sent = await this.notifications.notifyUser({
        userId: target.id,
        type: 'TASK_DAILY_DIGEST',
        title: `Resumo Executivo Diário de Tarefas (${new Date().toLocaleDateString('pt-BR')})`,
        body: `Panorama das 07h: ${parts.join(' • ')}. Acesse o painel executivo para acompanhar e validar entregas.`,
        linkUrl: '/tasks/executive',
        dedupeKey: force
          ? `TASK_DAILY_DIGEST_MANUAL:${target.id}:${Date.now()}`
          : `TASK_DAILY_DIGEST:${target.id}:${todayKey}`,
        sendEmail: true,
      });

      if (sent) digestsSent++;
    }

    return { digestsSent };
  }
}

@ApiTags('Módulo de Tarefas & Régua de Cobrança')
@ApiBearerAuth()
@Controller('tasks')
export class TasksController {
  constructor(@Inject(TasksService) private readonly tasksService: TasksService) {}

  @Get('assignable-users')
  @ApiOperation({ summary: 'Lista usuários ativos elegíveis para atribuição de tarefas' })
  assignableUsers(@CurrentUser() user: AuthenticatedUser) {
    return this.tasksService.listAssignableUsers(user);
  }

  @Get('executive-summary')
  @Roles('ADMIN', 'GESTOR', 'AUDITOR')
  @ApiOperation({ summary: 'Retorna o Resumo Executivo Diário (atrasadas, críticas, vencem hoje e aguardando validação)' })
  executiveSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.tasksService.getExecutiveSummary(user);
  }

  @Post('run-ruler')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Executa imediatamente a régua automática de cobrança (48h, dia, 1d atraso, 3d atraso)' })
  runRuler() {
    return this.tasksService.runCollectionRuler();
  }

  @Post('send-daily-digest')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Dispara imediatamente o Resumo Executivo Diário para o usuário atual' })
  sendDailyDigest(@CurrentUser() user: AuthenticatedUser) {
    return this.tasksService.runDailyExecutiveDigest(true, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lista tarefas visíveis (usuário específico e setor) para o usuário autenticado' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('assigneeId') assigneeId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('q') q?: string,
    @Query('onlyOverdue') onlyOverdue?: string,
    @Query('onlyMine') onlyMine?: string,
  ) {
    return this.tasksService.listTasks(user, {
      status,
      priority,
      assigneeId,
      departmentId,
      q,
      onlyOverdue,
      onlyMine,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtém detalhes, quem está tratando, histórico e disparos da régua' })
  getById(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.tasksService.getTaskById(user, id);
  }

  @Post()
  @ApiOperation({ summary: 'Abre tarefa para um setor ou para um usuário específico (Admin, Coordenador ou Colaborador)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTaskDto) {
    return this.tasksService.createTask(user, dto);
  }

  @Post(':id/claim')
  @ApiOperation({ summary: 'Assume o tratamento de uma tarefa do setor e registra quem está tratando' })
  claim(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.tasksService.claimTask(user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualiza prazo, prioridade, status ou responsável da tarefa' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasksService.updateTask(user, id, dto);
  }

  @Post(':id/updates')
  @ApiOperation({ summary: 'Registra acompanhamento, progresso (%) ou início da execução' })
  addUpdate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AddTaskUpdateDto,
  ) {
    return this.tasksService.addUpdate(user, id, dto);
  }

  @Post(':id/deliver')
  @ApiOperation({ summary: 'Marca a tarefa como entregue e solicita validação automaticamente' })
  deliver(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: DeliverTaskDto,
  ) {
    return this.tasksService.deliverTask(user, id, dto);
  }

  @Post(':id/validate')
  @ApiOperation({ summary: 'Aprova a entrega (Concluída) ou devolve para ajuste' })
  validate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ValidateTaskDto,
  ) {
    return this.tasksService.validateTask(user, id, dto);
  }
}

@Module({
  controllers: [TasksController],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}
