import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import PDFDocument from 'pdfkit';
import {
  PRIORITY_LABELS,
  ReportsOverviewDto,
  RetentionPolicyDto,
  STATUS_LABELS,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, CurrentUser, Roles } from '../../common/decorators';

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async getOverview(from?: string, to?: string): Promise<ReportsOverviewDto> {
    const params: unknown[] = [];
    const dateConds: string[] = [];
    if (from) {
      params.push(from);
      dateConds.push(`d.requested_at >= $${params.length}::timestamptz`);
    }
    if (to) {
      params.push(to);
      dateConds.push(`d.requested_at <= $${params.length}::timestamptz`);
    }
    const dateWhere = dateConds.length > 0 ? `AND ${dateConds.join(' AND ')}` : '';

    const [
      totalsRes,
      byStatusRes,
      byPriorityRes,
      byDeptRes,
      bySysRes,
      byPersonRes,
      byMonthRes,
      trainingCompRes,
      tsRes,
    ] = await Promise.all([
      this.db.query<any>(
        `SELECT
          COUNT(*) FILTER (WHERE d.deleted_at IS NULL)::int AS active_demands,
          COUNT(*) FILTER (WHERE d.deleted_at IS NULL AND d.status NOT IN ('CONCLUIDA','CANCELADA'))::int AS open_demands,
          COUNT(*) FILTER (WHERE d.deleted_at IS NULL AND d.status = 'CONCLUIDA')::int AS completed_demands,
          COUNT(*) FILTER (WHERE d.deleted_at IS NULL AND d.status NOT IN ('CONCLUIDA','CANCELADA') AND d.due_date < clock_timestamp())::int AS overdue_demands,
          COUNT(*) FILTER (WHERE d.deleted_at IS NOT NULL)::int AS soft_deleted_demands,
          COUNT(*) FILTER (WHERE d.under_audit_hold = true)::int AS under_audit_hold,
          (SELECT COUNT(*)::int FROM trainings WHERE deleted_at IS NULL AND current_published_version_id IS NOT NULL) AS published_trainings,
          (SELECT COUNT(*)::int FROM training_acknowledgments) AS total_acks
         FROM demands d
         WHERE 1=1 ${dateWhere}`,
        params,
      ),
      this.db.query<any>(
        `SELECT d.status, COUNT(*)::int AS count
         FROM demands d
         WHERE d.deleted_at IS NULL ${dateWhere}
         GROUP BY d.status`,
        params,
      ),
      this.db.query<any>(
        `SELECT d.priority, COUNT(*)::int AS count
         FROM demands d
         WHERE d.deleted_at IS NULL ${dateWhere}
         GROUP BY d.priority`,
        params,
      ),
      this.db.query<any>(
        `SELECT dep.name AS department_name,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE d.status NOT IN ('CONCLUIDA','CANCELADA'))::int AS open,
                COUNT(*) FILTER (WHERE d.status NOT IN ('CONCLUIDA','CANCELADA') AND d.due_date < clock_timestamp())::int AS overdue
         FROM demands d
         JOIN departments dep ON dep.id = d.department_id
         WHERE d.deleted_at IS NULL ${dateWhere}
         GROUP BY dep.name
         ORDER BY total DESC`,
        params,
      ),
      this.db.query<any>(
        `SELECT coalesce(sys.name, 'Geral / Sem sistema') AS system_name,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE d.status NOT IN ('CONCLUIDA','CANCELADA'))::int AS open
         FROM demands d
         LEFT JOIN systems sys ON sys.id = d.system_id
         WHERE d.deleted_at IS NULL ${dateWhere}
         GROUP BY system_name
         ORDER BY total DESC`,
        params,
      ),
      this.db.query<any>(
        `SELECT u.id AS user_id, u.name AS user_name,
                COUNT(DISTINCT da.id)::int AS assigned_total,
                COUNT(DISTINCT da.id) FILTER (WHERE da.status = 'CONCLUIDA')::int AS completed_total,
                COUNT(DISTINCT dr.id)::int AS requested_total
         FROM users u
         LEFT JOIN demands da ON da.assignee_id = u.id AND da.deleted_at IS NULL
         LEFT JOIN demands dr ON dr.requester_id = u.id AND dr.deleted_at IS NULL
         WHERE u.is_active = true
         GROUP BY u.id, u.name
         HAVING COUNT(DISTINCT da.id) > 0 OR COUNT(DISTINCT dr.id) > 0
         ORDER BY assigned_total DESC, requested_total DESC`,
      ),
      this.db.query<any>(
        `SELECT to_char(d.requested_at, 'YYYY-MM') AS month,
                COUNT(*)::int AS created,
                COUNT(*) FILTER (WHERE d.status = 'CONCLUIDA')::int AS completed
         FROM demands d
         WHERE d.deleted_at IS NULL ${dateWhere}
         GROUP BY month
         ORDER BY month ASC`,
        params,
      ),
      this.db.query<any>(
        `SELECT t.id AS training_id, t.code, tv.title, tv.version_number,
                (SELECT COUNT(*)::int FROM training_acknowledgments ta WHERE ta.training_version_id = tv.id) AS ack_count,
                (SELECT COUNT(*)::int FROM users WHERE is_active = true AND role <> 'AUDITOR') AS active_users
         FROM trainings t
         JOIN training_versions tv ON tv.id = t.current_published_version_id
         WHERE t.deleted_at IS NULL
         ORDER BY t.code ASC`,
      ),
      this.db.query<{ ts: Date | string }>('SELECT clock_timestamp() AS ts'),
    ]);

    const t = totalsRes.rows[0] || {};
    return {
      generatedAt: new Date(tsRes.rows[0].ts).toISOString(),
      totals: {
        activeDemands: Number(t.active_demands || 0),
        openDemands: Number(t.open_demands || 0),
        completedDemands: Number(t.completed_demands || 0),
        overdueDemands: Number(t.overdue_demands || 0),
        softDeletedDemands: Number(t.soft_deleted_demands || 0),
        underAuditHold: Number(t.under_audit_hold || 0),
        publishedTrainings: Number(t.published_trainings || 0),
        totalAcknowledgments: Number(t.total_acks || 0),
      },
      byStatus: byStatusRes.rows.map((r) => ({ status: r.status, count: Number(r.count) })),
      byPriority: byPriorityRes.rows.map((r) => ({
        priority: r.priority,
        count: Number(r.count),
      })),
      byDepartment: byDeptRes.rows.map((r) => ({
        departmentName: r.department_name,
        total: Number(r.total),
        open: Number(r.open),
        overdue: Number(r.overdue),
      })),
      bySystem: bySysRes.rows.map((r) => ({
        systemName: r.system_name,
        total: Number(r.total),
        open: Number(r.open),
      })),
      byPerson: byPersonRes.rows.map((r) => ({
        userId: r.user_id,
        userName: r.user_name,
        assignedTotal: Number(r.assigned_total),
        completedTotal: Number(r.completed_total),
        requestedTotal: Number(r.requested_total),
      })),
      byMonth: byMonthRes.rows.map((r) => ({
        month: r.month,
        created: Number(r.created),
        completed: Number(r.completed),
      })),
      trainingCompliance: trainingCompRes.rows.map((r) => ({
        trainingId: r.training_id,
        code: r.code,
        title: r.title,
        versionNumber: Number(r.version_number),
        acknowledgmentsCount: Number(r.ack_count),
        activeUsersCount: Number(r.active_users),
      })),
    };
  }

  async exportOverviewPdf(user: AuthenticatedUser, from?: string, to?: string): Promise<Buffer> {
    const data = await this.getOverview(from, to);
    await this.auditService.record({
      entityType: 'REPORT',
      entityId: user.id,
      action: 'EXPORT_REPORT_PDF',
      newValues: { from: from || null, to: to || null },
    });

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.font('Helvetica-Bold').fontSize(15).text('Gestão de Comunicação — Relatório Gerencial e de Auditoria');
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#555')
        .text(
          `Emitido por: ${user.name} (${user.email}) | Data Servidor: ${new Date(data.generatedAt).toLocaleString('pt-BR')}`,
        );
      doc.moveDown(1);
      doc.fillColor('#000');

      doc.font('Helvetica-Bold').fontSize(11).text('Resumo Executivo');
      doc.font('Helvetica').fontSize(9.5);
      doc.text(
        `Demandas Ativas: ${data.totals.activeDemands} | Em Aberto: ${data.totals.openDemands} | Concluídas: ${data.totals.completedDemands} | Atrasadas: ${data.totals.overdueDemands}`,
      );
      doc.text(
        `Excluídas Logicamente: ${data.totals.softDeletedDemands} | Sob Bloqueio Legal Hold: ${data.totals.underAuditHold} | Treinamentos Publicados: ${data.totals.publishedTrainings} | Aceites "Li e Entendi": ${data.totals.totalAcknowledgments}`,
      );
      doc.moveDown(0.8);

      doc.font('Helvetica-Bold').fontSize(11).text('Por Status');
      doc.font('Helvetica').fontSize(9);
      for (const s of data.byStatus) {
        doc.text(`• ${STATUS_LABELS[s.status]}: ${s.count}`);
      }
      doc.moveDown(0.6);

      doc.font('Helvetica-Bold').fontSize(11).text('Por Prioridade');
      doc.font('Helvetica').fontSize(9);
      for (const p of data.byPriority) {
        doc.text(`• ${PRIORITY_LABELS[p.priority]}: ${p.count}`);
      }
      doc.moveDown(0.6);

      doc.font('Helvetica-Bold').fontSize(11).text('Por Sistema');
      doc.font('Helvetica').fontSize(9);
      for (const s of data.bySystem) {
        doc.text(`• ${s.systemName}: ${s.total} total (${s.open} em aberto)`);
      }
      doc.moveDown(0.6);

      doc.font('Helvetica-Bold').fontSize(11).text('Por Colaborador');
      doc.font('Helvetica').fontSize(9);
      for (const p of data.byPerson) {
        doc.text(
          `• ${p.userName}: ${p.assignedTotal} atribuídas (${p.completedTotal} concluídas) | ${p.requestedTotal} solicitadas`,
        );
      }

      doc.end();
    });
  }

  async listRetentionPolicies(): Promise<RetentionPolicyDto[]> {
    const res = await this.db.query<any>(
      'SELECT * FROM retention_policies ORDER BY entity_scope ASC',
    );
    return res.rows.map((r) => ({
      id: r.id,
      entityScope: r.entity_scope,
      label: r.label,
      retentionDays: Number(r.retention_days),
      autoAnonymizeEnabled: Boolean(r.auto_anonymize_enabled),
      blockUnderAuditHold: Boolean(r.block_under_audit_hold),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }

  async updateRetentionPolicy(
    scope: string,
    body: { retentionDays?: number; autoAnonymizeEnabled?: boolean },
    user: AuthenticatedUser,
  ): Promise<RetentionPolicyDto> {
    const cur = await this.db.query<any>(
      'SELECT * FROM retention_policies WHERE entity_scope = $1 LIMIT 1',
      [scope],
    );
    if (cur.rows.length === 0) {
      throw new NotFoundException('Política de retenção não encontrada.');
    }
    const prev = cur.rows[0];
    const nextDays =
      body.retentionDays !== undefined ? Number(body.retentionDays) : prev.retention_days;
    if (nextDays < 30) {
      throw new BadRequestException('Retenção mínima permitida é de 30 dias.');
    }
    if (scope === 'AUDIT_LOGS' && body.autoAnonymizeEnabled) {
      throw new BadRequestException(
        'A trilha de auditoria append-only não admite anonimização automática destrutiva.',
      );
    }

    const nextAuto =
      body.autoAnonymizeEnabled !== undefined
        ? Boolean(body.autoAnonymizeEnabled)
        : prev.auto_anonymize_enabled;

    return this.db.transaction(async (tx) => {
      const upd = await tx.query<any>(
        `UPDATE retention_policies
         SET retention_days = $1, auto_anonymize_enabled = $2, updated_by_id = $3, updated_at = clock_timestamp()
         WHERE entity_scope = $4 RETURNING *`,
        [nextDays, nextAuto, user.id, scope],
      );
      await this.auditService.record(
        {
          entityType: 'LGPD_POLICY',
          entityId: scope,
          action: 'UPDATE_RETENTION_POLICY',
          previousValues: {
            retentionDays: prev.retention_days,
            autoAnonymizeEnabled: prev.auto_anonymize_enabled,
          },
          newValues: { retentionDays: nextDays, autoAnonymizeEnabled: nextAuto },
        },
        tx,
      );
      const r = upd.rows[0];
      return {
        id: r.id,
        entityScope: r.entity_scope,
        label: r.label,
        retentionDays: Number(r.retention_days),
        autoAnonymizeEnabled: Boolean(r.auto_anonymize_enabled),
        blockUnderAuditHold: Boolean(r.block_under_audit_hold),
        updatedAt: new Date(r.updated_at).toISOString(),
      };
    });
  }

  async getRetentionPreview() {
    const policies = await this.listRetentionPolicies();
    const closedPolicy = policies.find((p) => p.entityScope === 'DEMANDS_CLOSED');
    const days = closedPolicy?.retentionDays ?? 1825;

    const res = await this.db.query<any>(
      `SELECT
        COUNT(*) FILTER (WHERE status IN ('CONCLUIDA','CANCELADA') AND coalesce(completed_at, updated_at) < clock_timestamp() - ($1 || ' days')::interval AND under_audit_hold = false)::int AS eligible_for_retention,
        COUNT(*) FILTER (WHERE under_audit_hold = true)::int AS blocked_by_audit_hold
       FROM demands`,
      [String(days)],
    );

    return {
      retentionDaysEvaluated: days,
      eligibleForRetention: Number(res.rows[0]?.eligible_for_retention || 0),
      blockedByAuditHold: Number(res.rows[0]?.blocked_by_audit_hold || 0),
      policies,
    };
  }
}

@ApiTags('Relatórios Gerenciais e Conformidade LGPD')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reportsService: ReportsService) {}

  @Get('overview')
  @Roles('ADMIN', 'GESTOR', 'AUDITOR')
  @ApiOperation({
    summary: 'Indicadores por período, pessoa, setor, sistema, status e adesão a treinamentos',
  })
  getOverview(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reportsService.getOverview(from, to);
  }

  @Get('overview/export')
  @Roles('ADMIN', 'GESTOR', 'AUDITOR')
  @ApiOperation({ summary: 'Exporta o Relatório Gerencial consolidado em PDF' })
  async exportOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Res() res?: Response,
  ) {
    const pdf = await this.reportsService.exportOverviewPdf(user, from, to);
    res!.setHeader('Content-Type', 'application/pdf');
    res!.setHeader(
      'Content-Disposition',
      'attachment; filename="relatorio-gerencial-auditoria.pdf"',
    );
    return res!.send(pdf);
  }

  @Get('lgpd/retention')
  @Roles('ADMIN', 'AUDITOR')
  @ApiOperation({
    summary: 'Consulta políticas de retenção LGPD e prévia de registros protegidos por Legal Hold',
  })
  getRetention() {
    return this.reportsService.getRetentionPreview();
  }

  @Patch('lgpd/retention/:scope')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Atualiza prazo de retenção LGPD para um escopo' })
  updateRetention(
    @Param('scope') scope: string,
    @Body() body: { retentionDays?: number; autoAnonymizeEnabled?: boolean },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reportsService.updateRetentionPolicy(scope, body, user);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
