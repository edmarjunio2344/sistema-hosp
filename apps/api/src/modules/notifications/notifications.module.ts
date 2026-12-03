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
import { NotificationDto } from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import {
  AllowAuditorPost,
  AuthenticatedUser,
  CurrentUser,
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

    return { dueSoonCreated, overdueCreated };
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
