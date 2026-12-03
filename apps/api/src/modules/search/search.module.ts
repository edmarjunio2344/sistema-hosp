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
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import PDFDocument from 'pdfkit';
import {
  CHANNEL_LABELS,
  PRIORITY_LABELS,
  SavedSearchDto,
  SearchDemandItemDto,
  SearchDemandsResponseDto,
  STATUS_LABELS,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import {
  AllowAuditorPost,
  AuthenticatedUser,
  CurrentUser,
  getAllowedDepartmentIds,
  Roles,
} from '../../common/decorators';

function stripAccents(str: string): string {
  return (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightTerms(text: string, query: string): string {
  const safe = escapeHtml(text || '');
  const tokens = stripAccents(query || '')
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9-]/g, ''))
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return safe;

  // Destaca palavras considerando tolerância a acentos
  return safe
    .split(/(\s+)/)
    .map((chunk) => {
      const norm = stripAccents(chunk).toLowerCase();
      if (tokens.some((tok) => norm.includes(tok) || (tok.length >= 4 && norm.includes(tok.slice(0, tok.length - 1))))) {
        return `<mark>${chunk}</mark>`;
      }
      return chunk;
    })
    .join('');
}

export interface SearchDemandsQuery {
  q?: string;
  from?: string;
  to?: string;
  requesterId?: string;
  assigneeId?: string;
  departmentId?: string;
  systemId?: string;
  categoryId?: string;
  status?: string;
  priority?: string;
  tag?: string;
  sort?: 'relevance' | 'date_desc' | 'date_asc' | 'due_asc';
  includeDeleted?: boolean;
  page?: number;
  pageSize?: number;
}

@Injectable()
export class SearchService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async searchDemands(
    user: AuthenticatedUser,
    query: SearchDemandsQuery,
  ): Promise<SearchDemandsResponseDto> {
    const startMs = Date.now();
    const conditions: string[] = [];
    const params: unknown[] = [];

    const allowDeleted = Boolean(query.includeDeleted) && user.role !== 'FUNCIONARIO';
    if (!allowDeleted) {
      conditions.push('d.deleted_at IS NULL');
    }

    if (user.role === 'FUNCIONARIO' || user.role === 'GESTOR') {
      const allowed = getAllowedDepartmentIds(user);
      if (allowed.length > 0) {
        params.push(allowed);
        conditions.push(`d.department_id = ANY($${params.length}::uuid[])`);
      } else {
        conditions.push('1 = 0');
      }
    }

    if (query.from) {
      params.push(query.from);
      conditions.push(`d.requested_at >= $${params.length}::timestamptz`);
    }
    if (query.to) {
      params.push(query.to);
      conditions.push(`d.requested_at <= $${params.length}::timestamptz`);
    }
    if (query.requesterId) {
      params.push(query.requesterId);
      conditions.push(`d.requester_id = $${params.length}`);
    }
    if (query.assigneeId) {
      params.push(query.assigneeId);
      conditions.push(`d.assignee_id = $${params.length}`);
    }
    if (query.departmentId) {
      params.push(query.departmentId);
      conditions.push(`d.department_id = $${params.length}`);
    }
    if (query.systemId) {
      params.push(query.systemId);
      conditions.push(`d.system_id = $${params.length}`);
    }
    if (query.categoryId) {
      params.push(query.categoryId);
      conditions.push(`d.category_id = $${params.length}`);
    }
    if (query.status) {
      params.push(query.status);
      conditions.push(`d.status = $${params.length}`);
    }
    if (query.priority) {
      params.push(query.priority);
      conditions.push(`d.priority = $${params.length}`);
    }
    if (query.tag && query.tag.trim()) {
      params.push(query.tag.trim().toLowerCase());
      conditions.push(`d.tags ? $${params.length}`);
    }

    const qTrim = (query.q || '').trim();
    let scoreSql = '1.0::float8';

    if (qTrim.length > 0) {
      params.push(qTrim);
      const qIdx = params.length;

      // Full-Text em português sem acentos + Trigram word_similarity (typos) cobrindo título, descrição, evidência, tags, comentários e nomes de anexos
      const corpusSql = `
        coalesce(d.code, '') || ' ' ||
        coalesce(d.title, '') || ' ' ||
        coalesce(d.description_plain, '') || ' ' ||
        coalesce(d.origin_evidence, '') || ' ' ||
        coalesce(d.tags::text, '') || ' ' ||
        coalesce(cmt.all_comments, '') || ' ' ||
        coalesce(att.all_attachments, '')
      `;

      conditions.push(`(
        to_tsvector('portuguese', unaccent(${corpusSql})) @@ websearch_to_tsquery('portuguese', unaccent($${qIdx}))
        OR unaccent(lower(${corpusSql})) LIKE '%' || unaccent(lower($${qIdx})) || '%'
        OR word_similarity(unaccent(lower($${qIdx})), unaccent(lower(${corpusSql}))) >= 0.35
      )`);

      scoreSql = `(
        ts_rank_cd(
          to_tsvector('portuguese', unaccent(${corpusSql})),
          websearch_to_tsquery('portuguese', unaccent($${qIdx}))
        ) * 3.0
        + word_similarity(unaccent(lower($${qIdx})), unaccent(lower(d.title))) * 2.5
        + word_similarity(unaccent(lower($${qIdx})), unaccent(lower(${corpusSql}))) * 1.5
        + CASE WHEN d.code ILIKE '%' || $${qIdx} || '%' THEN 5.0 ELSE 0.0 END
      )`;
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderSql = 'd.created_at DESC';
    if (query.sort === 'date_asc') orderSql = 'd.created_at ASC';
    else if (query.sort === 'due_asc') orderSql = 'd.due_date ASC NULLS LAST';
    else if (query.sort === 'relevance' || (qTrim.length > 0 && !query.sort)) {
      orderSql = 'relevance_score DESC, d.created_at DESC';
    }

    const page = Math.max(1, Number(query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize || 25)));
    const offset = (page - 1) * pageSize;

    const baseFrom = `
      FROM demands d
      JOIN users req ON req.id = d.requester_id
      LEFT JOIN users asg ON asg.id = d.assignee_id
      JOIN departments dep ON dep.id = d.department_id
      LEFT JOIN systems sys ON sys.id = d.system_id
      LEFT JOIN categories cat ON cat.id = d.category_id
      LEFT JOIN LATERAL (
        SELECT string_agg(dc.content_plain, ' ') AS all_comments,
               COUNT(*)::int AS comments_count
        FROM demand_comments dc
        WHERE dc.demand_id = d.id
      ) cmt ON true
      LEFT JOIN LATERAL (
        SELECT string_agg(a.original_name, ' ') AS all_attachments,
               COUNT(*)::int AS attachments_count
        FROM attachments a
        WHERE a.demand_id = d.id
      ) att ON true
    `;

    const countRes = await this.db.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total ${baseFrom} ${whereSql}`,
      params,
    );

    const rowsRes = await this.db.query<any>(
      `SELECT
        d.*,
        req.name AS requester_name,
        asg.name AS assignee_name,
        dep.name AS department_name,
        sys.name AS system_name,
        cat.name AS category_name,
        coalesce(cmt.comments_count, 0) AS comments_count,
        coalesce(att.attachments_count, 0) AS attachments_count,
        coalesce(cmt.all_comments, '') AS all_comments,
        coalesce(att.all_attachments, '') AS all_attachments,
        (${scoreSql}) AS relevance_score
       ${baseFrom}
       ${whereSql}
       ORDER BY ${orderSql}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset],
    );

    const qNorm = stripAccents(qTrim).toLowerCase();

    const items: SearchDemandItemDto[] = rowsRes.rows.map((r) => {
      const matchedIn: string[] = [];
      let snippetSource = r.description_plain || '';

      if (qNorm) {
        const tokens = qNorm.split(/\s+/).filter((t) => t.length >= 2);
        const hit = (txt: string) => {
          const n = stripAccents(txt || '').toLowerCase();
          return tokens.some((tok) => n.includes(tok) || (tok.length >= 4 && n.includes(tok.slice(0, tok.length - 1))));
        };
        if (hit(r.code) || hit(r.title)) matchedIn.push('Título/Código');
        if (hit(r.description_plain)) matchedIn.push('Descrição');
        if (hit(r.origin_evidence)) {
          matchedIn.push('Evidência de Origem');
          if (!hit(r.description_plain)) snippetSource = r.origin_evidence;
        }
        if (hit(JSON.stringify(r.tags || []))) matchedIn.push('Tags');
        if (hit(r.all_comments)) {
          matchedIn.push('Comentários');
          if (!hit(r.description_plain)) snippetSource = r.all_comments;
        }
        if (hit(r.all_attachments)) {
          matchedIn.push('Anexos');
          if (!hit(r.description_plain) && !hit(r.all_comments)) {
            snippetSource = `Anexo: ${r.all_attachments}`;
          }
        }
        if (matchedIn.length === 0) matchedIn.push('Similaridade Fonética/Digitação');
      }

      const trimmedSnippet =
        snippetSource.length > 220 ? `${snippetSource.slice(0, 220)}…` : snippetSource;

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
        relevanceScore: Number(Number(r.relevance_score || 0).toFixed(3)),
        headlineTitle: qTrim ? highlightTerms(r.title, qTrim) : escapeHtml(r.title),
        headlineSnippet: qTrim
          ? highlightTerms(trimmedSnippet, qTrim)
          : escapeHtml(trimmedSnippet),
        matchedIn,
      };
    });

    return {
      items,
      total: Number(countRes.rows[0]?.total || 0),
      page,
      pageSize,
      tookMs: Date.now() - startMs,
    };
  }

  async exportCsv(user: AuthenticatedUser, query: SearchDemandsQuery): Promise<string> {
    const data = await this.searchDemands(user, { ...query, page: 1, pageSize: 500 });
    await this.auditService.record({
      entityType: 'SEARCH',
      entityId: user.id,
      action: 'EXPORT_SEARCH_CSV',
      newValues: { query: query.q || '', totalExported: data.items.length },
    });

    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      'Código',
      'Título',
      'Status',
      'Prioridade',
      'Canal',
      'Setor',
      'Sistema',
      'Solicitante',
      'Responsável',
      'Solicitado Em',
      'Prazo',
      'Tags',
      'Evidência de Origem',
    ];
    const lines = [header.map(esc).join(';')];
    for (const d of data.items) {
      lines.push(
        [
          d.code,
          d.title,
          STATUS_LABELS[d.status],
          PRIORITY_LABELS[d.priority],
          CHANNEL_LABELS[d.originChannel],
          d.departmentName,
          d.systemName || '',
          d.requesterName,
          d.assigneeName || '',
          d.requestedAt,
          d.dueDate || '',
          d.tags.join(', '),
          d.originEvidence,
        ]
          .map(esc)
          .join(';'),
      );
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  async exportPdf(user: AuthenticatedUser, query: SearchDemandsQuery): Promise<Buffer> {
    const data = await this.searchDemands(user, { ...query, page: 1, pageSize: 200 });
    await this.auditService.record({
      entityType: 'SEARCH',
      entityId: user.id,
      action: 'EXPORT_SEARCH_PDF',
      newValues: { query: query.q || '', totalExported: data.items.length },
    });

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(15).font('Helvetica-Bold').text('Relatório de Busca de Demandas');
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#555555')
        .text(
          `Emitido por: ${user.name} (${user.email}) | Data/Hora Servidor: ${new Date().toLocaleString('pt-BR')} | Total: ${data.items.length}`,
        );
      if (query.q) {
        doc.text(`Termo pesquisado: "${query.q}"`);
      }
      doc.moveDown(1);
      doc.fillColor('#000000');

      for (const item of data.items) {
        doc
          .fontSize(10)
          .font('Helvetica-Bold')
          .text(`${item.code} — ${item.title}`);
        doc
          .fontSize(8.5)
          .font('Helvetica')
          .fillColor('#333333')
          .text(
            `Status: ${STATUS_LABELS[item.status]} | Prioridade: ${PRIORITY_LABELS[item.priority]} | Setor: ${item.departmentName} | Sistema: ${item.systemName || 'Geral'}`,
          );
        doc.text(
          `Solicitante: ${item.requesterName} | Responsável: ${item.assigneeName || 'Não atribuído'} | Canal: ${CHANNEL_LABELS[item.originChannel]}`,
        );
        doc.text(`Evidência: ${item.originEvidence}`);
        doc.moveDown(0.6);
        doc.fillColor('#000000');
      }

      doc.end();
    });
  }

  async listSavedSearches(userId: string): Promise<SavedSearchDto[]> {
    const res = await this.db.query<any>(
      'SELECT * FROM saved_searches WHERE user_id = $1 ORDER BY created_at DESC',
      [userId],
    );
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      queryParams: r.query_params || {},
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createSavedSearch(
    userId: string,
    name: string,
    queryParams: Record<string, string>,
  ): Promise<SavedSearchDto> {
    if (!name || name.trim().length < 2) {
      throw new BadRequestException('Informe um nome para a busca salva.');
    }
    const res = await this.db.query<any>(
      `INSERT INTO saved_searches (user_id, name, query_params)
       VALUES ($1, $2, $3::jsonb) RETURNING *`,
      [userId, name.trim().slice(0, 120), JSON.stringify(queryParams || {})],
    );
    const r = res.rows[0];
    return {
      id: r.id,
      name: r.name,
      queryParams: r.query_params || {},
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async deleteSavedSearch(userId: string, id: string) {
    const res = await this.db.query(
      'DELETE FROM saved_searches WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Busca salva não encontrada.');
    }
    return { deleted: true };
  }
}

@ApiTags('Busca Avançada Full-Text')
@ApiBearerAuth()
@Controller('search')
export class SearchController {
  constructor(@Inject(SearchService) private readonly searchService: SearchService) {}

  @Get('demands')
  @ApiOperation({
    summary:
      'Busca full-text tolerante a acentos e typos em título, descrição, comentários, tags e anexos',
  })
  searchDemands(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') q?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('requesterId') requesterId?: string,
    @Query('assigneeId') assigneeId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('systemId') systemId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('tag') tag?: string,
    @Query('sort') sort?: 'relevance' | 'date_desc' | 'date_asc' | 'due_asc',
    @Query('includeDeleted') includeDeleted?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.searchService.searchDemands(user, {
      q,
      from,
      to,
      requesterId,
      assigneeId,
      departmentId,
      systemId,
      categoryId,
      status,
      priority,
      tag,
      sort,
      includeDeleted: includeDeleted === 'true',
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 25,
    });
  }

  @Get('demands/export')
  @Roles('ADMIN', 'GESTOR', 'AUDITOR')
  @ApiOperation({ summary: 'Exporta o resultado da busca filtrada em CSV ou PDF' })
  async exportSearch(
    @CurrentUser() user: AuthenticatedUser,
    @Query('format') format: string = 'csv',
    @Query('q') q?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('requesterId') requesterId?: string,
    @Query('assigneeId') assigneeId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('systemId') systemId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('tag') tag?: string,
    @Res() res?: Response,
  ) {
    const query: SearchDemandsQuery = {
      q,
      from,
      to,
      requesterId,
      assigneeId,
      departmentId,
      systemId,
      categoryId,
      status,
      priority,
      tag,
    };

    if (format.toLowerCase() === 'pdf') {
      const pdf = await this.searchService.exportPdf(user, query);
      res!.setHeader('Content-Type', 'application/pdf');
      res!.setHeader(
        'Content-Disposition',
        'attachment; filename="busca-demandas.pdf"',
      );
      return res!.send(pdf);
    }

    const csv = await this.searchService.exportCsv(user, query);
    res!.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res!.setHeader(
      'Content-Disposition',
      'attachment; filename="busca-demandas.csv"',
    );
    return res!.send(csv);
  }

  @Get('saved')
  @ApiOperation({ summary: 'Lista buscas salvas do usuário atual' })
  listSaved(@CurrentUser() user: AuthenticatedUser) {
    return this.searchService.listSavedSearches(user.id);
  }

  @Post('saved')
  @AllowAuditorPost()
  @ApiOperation({ summary: 'Salva um conjunto de filtros como busca rápida pessoal' })
  createSaved(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { name: string; queryParams: Record<string, string> },
  ) {
    return this.searchService.createSavedSearch(user.id, body.name, body.queryParams);
  }

  @Delete('saved/:id')
  @AllowAuditorPost()
  @ApiOperation({ summary: 'Remove busca salva pessoal' })
  deleteSaved(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.searchService.deleteSavedSearch(user.id, id);
  }
}

@Module({
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
