import {
  Controller,
  Get,
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import nodemailer from 'nodemailer';
import {
  NC_STAGE_LABELS,
  NcStage,
  NotificationDto,
  OMBUDSMAN_STAGE_LABELS,
  OmbudsmanStage,
  PendingNotificationsSummaryDto,
  PendingQualityAlertItemDto,
  TASK_STATUS_LABELS,
  TaskStatus,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import {
  AllowAuditorPost,
  AuthenticatedUser,
  CurrentUser,
  getAllowedDepartmentIds,
  Roles,
} from '../../common/decorators';

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private intervalRef: NodeJS.Timeout | null = null;

  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test') {
      // Verifica prazos automaticamente a cada 15 minutos
      this.intervalRef = setInterval(() => {
        this.runDeadlineCheck().catch((e) =>
          this.logger.warn(`Falha na rotina periódica de prazos: ${e.message}`),
        );
      }, 15 * 60 * 1000);
    }
  }

  onModuleDestroy() {
    if (this.intervalRef) {
      clearInterval(this.intervalRef);
      this.intervalRef = null;
    }
  }

  private async trySendEmail(toEmail: string, subject: string, text: string): Promise<boolean> {
    const host = process.env.SMTP_HOST;
    if (!host || process.env.NODE_ENV === 'test') return false;
    try {
      const transporter = nodemailer.createTransport({
        host,
        port: Number(process.env.SMTP_PORT || 1025),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
        connectionTimeout: 2500,
      });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || 'Gestão de Comunicação <noreply@empresa.com.br>',
        to: toEmail,
        subject,
        text,
      });
      return true;
    } catch {
      return false;
    }
  }

  async notifyUser(params: {
    userId: string;
    type: NotificationDto['type'];
    title: string;
    body: string;
    linkUrl?: string;
    dedupeKey?: string;
    sendEmail?: boolean;
  }): Promise<boolean> {
    try {
      const ins = await this.db.query<{ id: string }>(
        `INSERT INTO notifications (user_id, type, title, body, link_url, dedupe_key)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (dedupe_key) DO NOTHING
         RETURNING id`,
        [
          params.userId,
          params.type,
          params.title,
          params.body,
          params.linkUrl || null,
          params.dedupeKey || null,
        ],
      );
      if (ins.rows.length === 0) return false;

      if (params.sendEmail) {
        const uRes = await this.db.query<{ email: string }>(
          'SELECT email FROM users WHERE id = $1 LIMIT 1',
          [params.userId],
        );
        if (uRes.rows[0]?.email) {
          const sent = await this.trySendEmail(
            uRes.rows[0].email,
            `[Registro Confiável] ${params.title}`,
            `${params.body}\n\nAcesse no painel: ${process.env.WEB_URL || 'http://localhost:5173'}${params.linkUrl || '/demands'}`,
          );
          if (sent) {
            await this.db.query(
              'UPDATE notifications SET emailed_at = clock_timestamp() WHERE id = $1',
              [ins.rows[0].id],
            );
          }
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  async runDeadlineCheck(): Promise<{ dueSoonCreated: number; overdueCreated: number }> {
    const todayKey = new Date().toISOString().slice(0, 10);
    let dueSoonCreated = 0;
    let overdueCreated = 0;

    const res = await this.db.query<any>(
      `SELECT id, code, title, due_date, assignee_id, requester_id
       FROM demands
       WHERE deleted_at IS NULL
         AND status NOT IN ('CONCLUIDA', 'CANCELADA')
         AND due_date IS NOT NULL
         AND due_date <= clock_timestamp() + interval '48 hours'`,
    );

    const nowMs = Date.now();
    for (const d of res.rows) {
      const recipientId = d.assignee_id || d.requester_id;
      if (!recipientId) continue;

      const dueMs = new Date(d.due_date).getTime();
      const isOverdue = dueMs < nowMs;
      const type = isOverdue ? 'OVERDUE' : 'DUE_SOON';
      const title = isOverdue
        ? `Prazo vencido: ${d.code}`
        : `Prazo próximo (48h): ${d.code}`;
      const body = isOverdue
        ? `A demanda "${d.title}" (${d.code}) está com o prazo expirado desde ${new Date(d.due_date).toLocaleDateString('pt-BR')}.`
        : `A demanda "${d.title}" (${d.code}) vence em breve (${new Date(d.due_date).toLocaleDateString('pt-BR')}).`;

      const created = await this.notifyUser({
        userId: recipientId,
        type,
        title,
        body,
        linkUrl: `/demands/${d.id}`,
        dedupeKey: `${type}:${d.id}:${recipientId}:${todayKey}`,
        sendEmail: true,
      });

      if (created) {
        if (isOverdue) overdueCreated++;
        else dueSoonCreated++;
      }
    }

    // Varredura de prazos também para Não Conformidades (RNC) pendentes
    try {
      const rncRes = await this.db.query<any>(
        `SELECT id, code, title, response_due_date, responsible_user_id
         FROM quality_records
         WHERE stage <> 'ENCERRADA'
           AND response_due_date IS NOT NULL
           AND response_due_date <= clock_timestamp() + interval '48 hours'`,
      );
      for (const r of rncRes.rows) {
        if (!r.responsible_user_id) continue;
        const isOverdue = new Date(r.response_due_date).getTime() < nowMs;
        const type = isOverdue ? 'OVERDUE' : 'DUE_SOON';
        const created = await this.notifyUser({
          userId: r.responsible_user_id,
          type,
          title: isOverdue ? `RNC vencida: ${r.code}` : `RNC com prazo próximo: ${r.code}`,
          body: `A Não Conformidade "${r.title}" (${r.code}) requer atenção.`,
          linkUrl: `/quality/${r.id}`,
          dedupeKey: `RNC:${type}:${r.id}:${r.responsible_user_id}:${todayKey}`,
          sendEmail: true,
        });
        if (created) {
          if (isOverdue) overdueCreated++;
          else dueSoonCreated++;
        }
      }
    } catch {
      // ignora caso tabela ainda não exista em testes antigos
    }

    // Varredura de prazos para Ouvidoria pendente
    try {
      const ombRes = await this.db.query<any>(
        `SELECT id, code, title, response_due_date, responsible_user_id
         FROM quality_ombudsman_records
         WHERE stage <> 'CONCLUIDA'
           AND response_due_date IS NOT NULL
           AND response_due_date <= clock_timestamp() + interval '48 hours'`,
      );
      for (const o of ombRes.rows) {
        if (!o.responsible_user_id) continue;
        const isOverdue = new Date(o.response_due_date).getTime() < nowMs;
        const type = isOverdue ? 'OVERDUE' : 'DUE_SOON';
        const created = await this.notifyUser({
          userId: o.responsible_user_id,
          type,
          title: isOverdue
            ? `Ouvidoria vencida: ${o.code}`
            : `Ouvidoria com prazo próximo: ${o.code}`,
          body: `A manifestação da Ouvidoria "${o.title}" (${o.code}) está pendente.`,
          linkUrl: `/quality/ombudsman/${o.id}`,
          dedupeKey: `OUV:${type}:${o.id}:${o.responsible_user_id}:${todayKey}`,
          sendEmail: true,
        });
        if (created) {
          if (isOverdue) overdueCreated++;
          else dueSoonCreated++;
        }
      }
    } catch {
      // ignora caso tabela ainda não exista
    }

    return { dueSoonCreated, overdueCreated };
  }

  async getPendingSummaryForUser(
    user: AuthenticatedUser,
  ): Promise<PendingNotificationsSummaryDto> {
    const allowedDepts = getAllowedDepartmentIds(user);
    const qDeptRes = await this.db.query<{ id: string }>(
      `SELECT id FROM departments WHERE code = 'QUA' OR LOWER(name) = 'qualidade' LIMIT 1`,
    );
    const qDeptId = qDeptRes.rows[0]?.id || null;
    const isQuality =
      user.role === 'ADMIN' || (Boolean(qDeptId) && allowedDepts.includes(qDeptId!));

    const items: PendingQualityAlertItemDto[] = [];
    let pendingRncCount = 0;
    let pendingOmbudsmanCount = 0;
    let pendingTasksCount = 0;

    // 1. Não Conformidades (RNC) pendentes
    try {
      let rncSql = `
        SELECT qr.id, qr.code, qr.title, qr.stage, qr.response_due_date, qr.created_at,
               d.name AS department_name
        FROM quality_records qr
        LEFT JOIN departments d ON d.id = qr.target_department_id
        WHERE qr.stage <> 'ENCERRADA'
      `;
      const rncParams: unknown[] = [];
      if (!isQuality && user.role !== 'AUDITOR') {
        rncParams.push(user.id);
        const uIdx = rncParams.length;
        if (user.role === 'FUNCIONARIO') {
          // Colaborador só é notificado das RNCs que ele mesmo abriu ou que foram atribuídas a ele
          rncSql += ` AND (qr.responsible_user_id = $${uIdx} OR qr.reporter_id = $${uIdx} OR qr.anonymous_creator_id = $${uIdx})`;
        } else if (allowedDepts.length > 0) {
          rncParams.push(allowedDepts);
          rncSql += ` AND (qr.responsible_user_id = $${uIdx} OR qr.target_department_id = ANY($${rncParams.length}::uuid[]))`;
        } else {
          rncSql += ` AND qr.responsible_user_id = $${uIdx}`;
        }
      }
      rncSql += ' ORDER BY qr.created_at DESC LIMIT 30';
      const rncRes = await this.db.query<any>(rncSql, rncParams);
      pendingRncCount = rncRes.rows.length;
      for (const r of rncRes.rows) {
        items.push({
          kind: 'RNC',
          id: r.id,
          code: r.code,
          title: r.title,
          stage: r.stage,
          stageLabel: NC_STAGE_LABELS[r.stage as NcStage] || r.stage,
          departmentName: r.department_name || null,
          dueDate: r.response_due_date ? new Date(r.response_due_date).toISOString() : null,
          linkUrl: `/quality/${r.id}`,
          createdAt: new Date(r.created_at).toISOString(),
        });
      }
    } catch {
      // ignora se migração 005 não aplicada
    }

    // 2. Manifestações da Ouvidoria pendentes (Colaborador não acessa Ouvidoria)
    if (user.role !== 'FUNCIONARIO' || isQuality) {
      try {
        let ombSql = `
          SELECT o.id, o.code, o.title, o.stage, o.response_due_date, o.created_at,
                 d.name AS department_name
          FROM quality_ombudsman_records o
          LEFT JOIN departments d ON d.id = o.department_id
          WHERE o.stage <> 'CONCLUIDA'
        `;
        const ombParams: unknown[] = [];
        if (!isQuality && user.role !== 'AUDITOR') {
          ombParams.push(user.id);
          const uIdx = ombParams.length;
          if (allowedDepts.length > 0) {
            ombParams.push(allowedDepts);
            ombSql += ` AND (o.responsible_user_id = $${uIdx} OR o.department_id = ANY($${ombParams.length}::uuid[]))`;
          } else {
            ombSql += ` AND o.responsible_user_id = $${uIdx}`;
          }
        }
        ombSql += ' ORDER BY o.created_at DESC LIMIT 30';
        const ombRes = await this.db.query<any>(ombSql, ombParams);
        pendingOmbudsmanCount = ombRes.rows.length;
        for (const o of ombRes.rows) {
          items.push({
            kind: 'OMBUDSMAN',
            id: o.id,
            code: o.code,
            title: o.title,
            stage: o.stage,
            stageLabel: OMBUDSMAN_STAGE_LABELS[o.stage as OmbudsmanStage] || o.stage,
            departmentName: o.department_name || null,
            dueDate: o.response_due_date ? new Date(o.response_due_date).toISOString() : null,
            linkUrl: `/quality/ombudsman/${o.id}`,
            createdAt: new Date(o.created_at).toISOString(),
          });
        }
      } catch {
        // ignora se migração 011 não aplicada
      }
    }

    // 3. Tarefas pendentes (respeitando destino Usuário Específico vs Setor)
    try {
      let taskSql = `
        SELECT t.id, t.code, t.title, t.status, t.due_date, t.created_at,
               t.assignee_id, t.handled_by_id, t.requester_id, d.name AS department_name
        FROM tasks t
        LEFT JOIN departments d ON d.id = t.department_id
        WHERE t.status IN ('ABERTA', 'EM_ANDAMENTO', 'AGUARDANDO_VALIDACAO')
      `;
      const taskParams: unknown[] = [];

      if (user.role === 'FUNCIONARIO') {
        taskParams.push(user.id);
        const uIdx = taskParams.length;
        if (allowedDepts.length > 0) {
          taskParams.push(allowedDepts);
          const dIdx = taskParams.length;
          taskSql += ` AND (
            (t.status IN ('ABERTA', 'EM_ANDAMENTO') AND (
              t.assignee_id = $${uIdx}
              OR t.handled_by_id = $${uIdx}
              OR (t.assignee_id IS NULL AND t.handled_by_id IS NULL AND t.department_id = ANY($${dIdx}::uuid[]))
            ))
            OR (t.status = 'AGUARDANDO_VALIDACAO' AND t.requester_id = $${uIdx})
          )`;
        } else {
          taskSql += ` AND (
            (t.status IN ('ABERTA', 'EM_ANDAMENTO') AND (t.assignee_id = $${uIdx} OR t.handled_by_id = $${uIdx}))
            OR (t.status = 'AGUARDANDO_VALIDACAO' AND t.requester_id = $${uIdx})
          )`;
        }
      } else if (user.role === 'GESTOR') {
        taskParams.push(user.id);
        const uIdx = taskParams.length;
        if (allowedDepts.length > 0) {
          taskParams.push(allowedDepts);
          const dIdx = taskParams.length;
          taskSql += ` AND (
            (t.status IN ('ABERTA', 'EM_ANDAMENTO') AND (
              t.assignee_id = $${uIdx}
              OR t.handled_by_id = $${uIdx}
              OR (t.assignee_id IS NULL AND t.handled_by_id IS NULL AND t.department_id = ANY($${dIdx}::uuid[]))
            ))
            OR (t.status = 'AGUARDANDO_VALIDACAO' AND (
              t.requester_id = $${uIdx}
              OR t.superior_manager_id = $${uIdx}
              OR (t.assignee_id IS NULL AND t.department_id = ANY($${dIdx}::uuid[]))
            ))
            OR (t.status IN ('ABERTA', 'EM_ANDAMENTO') AND t.due_date < clock_timestamp() AND (
              t.requester_id = $${uIdx}
              OR t.superior_manager_id = $${uIdx}
              OR (t.assignee_id IS NULL AND t.department_id = ANY($${dIdx}::uuid[]))
            ))
          )`;
        } else {
          taskSql += ` AND (
            (t.status IN ('ABERTA', 'EM_ANDAMENTO') AND (t.assignee_id = $${uIdx} OR t.handled_by_id = $${uIdx}))
            OR (t.status = 'AGUARDANDO_VALIDACAO' AND (t.requester_id = $${uIdx} OR t.superior_manager_id = $${uIdx}))
            OR (t.status IN ('ABERTA', 'EM_ANDAMENTO') AND t.due_date < clock_timestamp() AND (t.requester_id = $${uIdx} OR t.superior_manager_id = $${uIdx}))
          )`;
        }
      } else if (user.role === 'ADMIN') {
        taskParams.push(user.id);
        const uIdx = taskParams.length;
        taskSql += ` AND (
          ((t.assignee_id = $${uIdx} OR t.handled_by_id = $${uIdx}) AND t.status IN ('ABERTA', 'EM_ANDAMENTO'))
          OR t.status = 'AGUARDANDO_VALIDACAO'
          OR (t.status IN ('ABERTA', 'EM_ANDAMENTO') AND t.due_date < clock_timestamp())
        )`;
      }

      taskSql += ' ORDER BY t.due_date ASC, t.created_at DESC LIMIT 30';
      const taskRes = await this.db.query<any>(taskSql, taskParams);
      pendingTasksCount = taskRes.rows.length;

      const now = new Date();
      const todayMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
      ).getTime();

      for (const t of taskRes.rows) {
        const due = new Date(t.due_date);
        const dueMidnight = new Date(
          due.getFullYear(),
          due.getMonth(),
          due.getDate(),
        ).getTime();
        const daysDiff = Math.round((todayMidnight - dueMidnight) / (24 * 60 * 60 * 1000));

        let stageLabel = TASK_STATUS_LABELS[t.status as TaskStatus] || t.status;
        if (t.status === 'AGUARDANDO_VALIDACAO') {
          stageLabel = 'Aguardando validação';
        } else if (daysDiff >= 1) {
          stageLabel = `Atrasada (${daysDiff}d)`;
        } else if (daysDiff === 0) {
          stageLabel = 'Vence hoje';
        }

        items.push({
          kind: 'TASK',
          id: t.id,
          code: t.code,
          title: t.title,
          stage: t.status,
          stageLabel,
          departmentName: t.department_name || null,
          dueDate: due.toISOString(),
          linkUrl: `/tasks/${t.id}`,
          createdAt: new Date(t.created_at).toISOString(),
        });
      }
    } catch {
      // ignora se migração 019 ainda não foi aplicada
    }

    items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return {
      totalPending: pendingRncCount + pendingOmbudsmanCount + pendingTasksCount,
      pendingRncCount,
      pendingOmbudsmanCount,
      pendingTasksCount,
      items,
    };
  }

  async listForUser(userId: string): Promise<NotificationDto[]> {
    const res = await this.db.query<any>(
      `SELECT * FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId],
    );
    return res.rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      linkUrl: r.link_url ?? null,
      readAt: r.read_at ? new Date(r.read_at).toISOString() : null,
      emailedAt: r.emailed_at ? new Date(r.emailed_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async markRead(userId: string, id: string) {
    await this.db.query(
      'UPDATE notifications SET read_at = clock_timestamp() WHERE id = $1 AND user_id = $2',
      [id, userId],
    );
    return { read: true };
  }

  async markAllRead(userId: string) {
    await this.db.query(
      'UPDATE notifications SET read_at = clock_timestamp() WHERE user_id = $1 AND read_at IS NULL',
      [userId],
    );
    return { readAll: true };
  }
}

@ApiTags('Notificações e Alertas de Prazo')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    @Inject(NotificationsService)
    private readonly notificationsService: NotificationsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista notificações do usuário logado (Painel e Extensão)' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.listForUser(user.id);
  }

  @Get('pending-summary')
  @ApiOperation({
    summary: 'Retorna pendências ativas de RNC e Ouvidoria para manter notificação ativa no sistema',
  })
  pendingSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.getPendingSummaryForUser(user);
  }

  @Patch(':id/read')
  @AllowAuditorPost()
  @ApiOperation({ summary: 'Marca uma notificação pessoal como lida' })
  markRead(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.notificationsService.markRead(user.id, id);
  }

  @Post('read-all')
  @AllowAuditorPost()
  @ApiOperation({ summary: 'Marca todas as notificações pessoais como lidas' })
  markAllRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.markAllRead(user.id);
  }

  @Post('run-deadline-check')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({
    summary: 'Dispara imediatamente a varredura de prazos próximos e vencidos (in-app + SMTP)',
  })
  runCheck() {
    return this.notificationsService.runDeadlineCheck();
  }
}

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
