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
  PROCESS_DOC_STATUS_LABELS,
  PROCESS_DOC_STATUSES,
  PROCESS_DOC_TYPE_LABELS,
  PROCESS_DOC_TYPES,
  ProcessDocStatus,
  ProcessDocType,
  ProcessDocumentDto,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { AttachmentsModule } from '../attachments/attachments.module';
import { StorageService } from '../attachments/storage.service';
import { AuthenticatedUser, CurrentUser, Roles } from '../../common/decorators';

const MAX_DOC_BYTES = 25 * 1024 * 1024;
const BLOCKED_EXTENSIONS = new Set([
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

function parseBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.toLowerCase() === 'true' || v === '1';
  return false;
}

function parseReviewCycleMonths(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 1 || n > 120) return null;
  return n;
}

function resolveReviewDueDate(rawDate: unknown, cycleMonths: number | null): Date | null {
  if (rawDate !== undefined && rawDate !== null && String(rawDate).trim() !== '') {
    const dt = new Date(String(rawDate));
    if (Number.isNaN(dt.getTime())) {
      throw new BadRequestException('Data de próxima revisão inválida.');
    }
    return dt;
  }
  if (cycleMonths) {
    const dt = new Date();
    dt.setMonth(dt.getMonth() + cycleMonths);
    return dt;
  }
  return null;
}

@Injectable()
export class QualityDocumentsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(StorageService) private readonly storageService: StorageService,
  ) {}

  private mapRow(doc: any): ProcessDocumentDto {
    return {
      id: doc.id,
      processId: doc.process_id || null,
      processCode: doc.process_code || null,
      processName: doc.process_name || null,
      departmentId: doc.department_id || null,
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
    };
  }

  async list(filters: {
    q?: string;
    docType?: string;
    status?: string;
    departmentId?: string;
    scope?: string;
    origin?: string;
    reviewStatus?: string;
  }): Promise<ProcessDocumentDto[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.docType && PROCESS_DOC_TYPES.includes(filters.docType as ProcessDocType)) {
      params.push(filters.docType);
      conditions.push(`doc.doc_type = $${params.length}`);
    }
    if (filters.status && PROCESS_DOC_STATUSES.includes(filters.status as ProcessDocStatus)) {
      params.push(filters.status);
      conditions.push(`doc.status = $${params.length}`);
    }
    if (filters.departmentId) {
      params.push(filters.departmentId);
      conditions.push(
        `(doc.department_id = $${params.length} OR doc.applies_to_all_departments = true)`,
      );
    }
    if (filters.scope === 'ALL_SECTORS') {
      conditions.push(`doc.applies_to_all_departments = true`);
    } else if (filters.scope === 'SPECIFIC') {
      conditions.push(`doc.applies_to_all_departments = false`);
    }
    if (filters.origin === 'PROCESS') {
      conditions.push(`doc.process_id IS NOT NULL`);
    } else if (filters.origin === 'STANDALONE') {
      conditions.push(`doc.process_id IS NULL`);
    }
    if (filters.reviewStatus === 'EXPIRED') {
      conditions.push(`doc.review_due_date IS NOT NULL AND doc.review_due_date < clock_timestamp()`);
    } else if (filters.reviewStatus === 'DUE_SOON') {
      conditions.push(
        `doc.review_due_date IS NOT NULL AND doc.review_due_date >= clock_timestamp() AND doc.review_due_date <= clock_timestamp() + INTERVAL '30 days'`,
      );
    } else if (filters.reviewStatus === 'OK') {
      conditions.push(
        `doc.review_due_date IS NOT NULL AND doc.review_due_date > clock_timestamp() + INTERVAL '30 days'`,
      );
    } else if (filters.reviewStatus === 'NONE') {
      conditions.push(`doc.review_due_date IS NULL`);
    }
    if (filters.q?.trim()) {
      params.push(`%${filters.q.trim()}%`);
      conditions.push(
        `(doc.title ILIKE $${params.length}
          OR COALESCE(doc.doc_code, '') ILIKE $${params.length}
          OR doc.original_name ILIKE $${params.length}
          OR COALESCE(doc.notes, '') ILIKE $${params.length}
          OR COALESCE(p.code, '') ILIKE $${params.length}
          OR COALESCE(p.name, '') ILIKE $${params.length}
          OR COALESCE(d.name, '') ILIKE $${params.length})`,
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db.query<any>(
      `SELECT doc.*,
              p.code AS process_code,
              p.name AS process_name,
              COALESCE(d.name, pd.name) AS department_name,
              COALESCE(doc.department_id, p.department_id) AS department_id,
              u.name AS uploaded_by_name
       FROM quality_process_documents doc
       LEFT JOIN quality_processes p ON p.id = doc.process_id
       LEFT JOIN departments d ON d.id = doc.department_id
       LEFT JOIN departments pd ON pd.id = p.department_id
       LEFT JOIN users u ON u.id = doc.uploaded_by_id
       ${where}
       ORDER BY doc.created_at DESC`,
      params,
    );

    return res.rows.map((r) => this.mapRow(r));
  }

  async getById(id: string): Promise<ProcessDocumentDto> {
    const res = await this.db.query<any>(
      `SELECT doc.*,
              p.code AS process_code,
              p.name AS process_name,
              COALESCE(d.name, pd.name) AS department_name,
              COALESCE(doc.department_id, p.department_id) AS department_id,
              u.name AS uploaded_by_name
       FROM quality_process_documents doc
       LEFT JOIN quality_processes p ON p.id = doc.process_id
       LEFT JOIN departments d ON d.id = doc.department_id
       LEFT JOIN departments pd ON pd.id = p.department_id
       LEFT JOIN users u ON u.id = doc.uploaded_by_id
       WHERE doc.id = $1
       LIMIT 1`,
      [id],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Documento não encontrado.');
    }
    return this.mapRow(res.rows[0]);
  }

  async create(
    file: Express.Multer.File,
    body: any,
    user: AuthenticatedUser,
  ): Promise<ProcessDocumentDto> {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('Selecione um arquivo válido para upload.');
    }
    if (file.size > MAX_DOC_BYTES) {
      throw new BadRequestException('Arquivo excede o limite de 25 MB.');
    }

    const originalName = Buffer.from(file.originalname || 'documento', 'latin1')
      .toString('utf8')
      .slice(0, 255);
    const ext = path.extname(originalName).toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext)) {
      throw new BadRequestException(`Tipo de arquivo não permitido por segurança (${ext}).`);
    }

    const docType: ProcessDocType = PROCESS_DOC_TYPES.includes(body?.docType)
      ? body.docType
      : 'POP';
    const status: ProcessDocStatus = PROCESS_DOC_STATUSES.includes(body?.status)
      ? body.status
      : 'VIGENTE';
    const title =
      String(body?.title || '').trim() || path.basename(originalName, ext) || originalName;
    const docCode = body?.docCode ? String(body.docCode).trim().slice(0, 60) : null;
    const version = String(body?.version || '1.0').trim().slice(0, 20) || '1.0';
    const appliesToAllDepartments = parseBool(body?.appliesToAllDepartments);
    const processId = body?.processId ? String(body.processId).trim() : null;
    let departmentId = body?.departmentId ? String(body.departmentId).trim() : null;

    if (processId) {
      const pRes = await this.db.query<{ id: string; department_id: string }>(
        'SELECT id, department_id FROM quality_processes WHERE id = $1 LIMIT 1',
        [processId],
      );
      if (pRes.rows.length === 0) {
        throw new BadRequestException('Processo vinculado não encontrado.');
      }
      if (!departmentId) {
        departmentId = pRes.rows[0].department_id;
      }
    }

    if (!appliesToAllDepartments && !departmentId) {
      throw new BadRequestException(
        'Informe o Setor Responsável ou marque o documento como aplicável a Todos os Setores.',
      );
    }

    const reviewCycleMonths = parseReviewCycleMonths(body?.reviewCycleMonths);
    const reviewDueDate = resolveReviewDueDate(body?.reviewDueDate, reviewCycleMonths);

    const sha256Hash = createHash('sha256').update(file.buffer).digest('hex');
    const folder = processId ? `quality-processes/${processId}` : 'quality-documents';
    const storageKey = `${folder}/${randomUUID()}${ext}`;
    const mimeType = file.mimetype || 'application/octet-stream';

    await this.storageService.putObject(storageKey, file.buffer, mimeType);

    const createdId = await this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO quality_process_documents
           (process_id, department_id, applies_to_all_departments, doc_type, doc_code, title, version, status, review_cycle_months, review_due_date, notes, original_name, mime_type, size_bytes, storage_key, sha256_hash, uploaded_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         RETURNING id`,
        [
          processId,
          departmentId,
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
      if (processId) {
        await tx.query(
          'UPDATE quality_processes SET updated_at = clock_timestamp() WHERE id = $1',
          [processId],
        );
      }
      await this.auditService.record(
        {
          entityType: 'QUALITY_DOCUMENT',
          entityId: res.rows[0].id,
          action: 'CREATE',
          newValues: {
            processId,
            departmentId,
            appliesToAllDepartments,
            docType,
            docCode,
            title,
            version,
            status,
            reviewCycleMonths,
            originalName,
            sha256Hash,
          },
        },
        tx,
      );
      return res.rows[0].id;
    });

    return this.getById(createdId);
  }

  async update(id: string, body: any): Promise<ProcessDocumentDto> {
    const existing = await this.getById(id);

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
    const appliesToAllDepartments =
      body?.appliesToAllDepartments !== undefined
        ? parseBool(body.appliesToAllDepartments)
        : existing.appliesToAllDepartments;
    const processId =
      body?.processId !== undefined ? body.processId || null : existing.processId;
    const departmentId =
      body?.departmentId !== undefined ? body.departmentId || null : existing.departmentId;

    if (!appliesToAllDepartments && !departmentId) {
      throw new BadRequestException(
        'Informe o Setor Responsável ou marque o documento como aplicável a Todos os Setores.',
      );
    }

    const reviewCycleMonths =
      body?.reviewCycleMonths !== undefined
        ? parseReviewCycleMonths(body.reviewCycleMonths)
        : existing.reviewCycleMonths;
    const reviewDueDate =
      body?.reviewDueDate !== undefined
        ? body.reviewDueDate
          ? resolveReviewDueDate(body.reviewDueDate, null)
          : null
        : existing.reviewDueDate
          ? new Date(existing.reviewDueDate)
          : null;

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_process_documents
         SET process_id = $1,
             department_id = $2,
             applies_to_all_departments = $3,
             doc_type = $4,
             doc_code = $5,
             title = $6,
             version = $7,
             status = $8,
             review_cycle_months = $9,
             review_due_date = $10,
             notes = $11,
             updated_at = clock_timestamp()
         WHERE id = $12`,
        [
          processId,
          departmentId,
          appliesToAllDepartments,
          docType,
          body?.docCode !== undefined
            ? body.docCode
              ? String(body.docCode).trim().slice(0, 60)
              : null
            : existing.docCode,
          title.slice(0, 250),
          version,
          status,
          reviewCycleMonths,
          reviewDueDate,
          body?.notes !== undefined
            ? body.notes
              ? String(body.notes).trim()
              : null
            : existing.notes,
          id,
        ],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_DOCUMENT',
          entityId: id,
          action: 'UPDATE',
          previousValues: {
            title: existing.title,
            version: existing.version,
            status: existing.status,
            appliesToAllDepartments: existing.appliesToAllDepartments,
          },
          newValues: {
            title,
            version,
            status,
            appliesToAllDepartments,
          },
        },
        tx,
      );
    });

    return this.getById(id);
  }

  async replaceFile(
    id: string,
    file: Express.Multer.File,
    body: any,
    user: AuthenticatedUser,
  ): Promise<ProcessDocumentDto> {
    const existing = await this.getById(id);
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('Selecione o novo arquivo para substituir.');
    }
    if (file.size > MAX_DOC_BYTES) {
      throw new BadRequestException('Arquivo excede o limite de 25 MB.');
    }

    const originalName = Buffer.from(file.originalname || 'documento', 'latin1')
      .toString('utf8')
      .slice(0, 255);
    const ext = path.extname(originalName).toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext)) {
      throw new BadRequestException(`Tipo de arquivo não permitido por segurança (${ext}).`);
    }

    const nextVersion =
      String(body?.version || '').trim().slice(0, 20) || existing.version;
    const status: ProcessDocStatus =
      body?.status !== undefined && PROCESS_DOC_STATUSES.includes(body.status)
        ? body.status
        : existing.status;
    const reviewCycleMonths =
      body?.reviewCycleMonths !== undefined
        ? parseReviewCycleMonths(body.reviewCycleMonths)
        : existing.reviewCycleMonths;
    const reviewDueDate =
      body?.reviewDueDate !== undefined && String(body.reviewDueDate).trim() !== ''
        ? resolveReviewDueDate(body.reviewDueDate, null)
        : reviewCycleMonths
          ? resolveReviewDueDate(null, reviewCycleMonths)
          : existing.reviewDueDate
            ? new Date(existing.reviewDueDate)
            : null;

    const sha256Hash = createHash('sha256').update(file.buffer).digest('hex');
    const folder = existing.processId
      ? `quality-processes/${existing.processId}`
      : 'quality-documents';
    const storageKey = `${folder}/${randomUUID()}${ext}`;
    const mimeType = file.mimetype || 'application/octet-stream';

    await this.storageService.putObject(storageKey, file.buffer, mimeType);

    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE quality_process_documents
         SET version = $1,
             status = $2,
             review_cycle_months = $3,
             review_due_date = $4,
             notes = COALESCE($5, notes),
             original_name = $6,
             mime_type = $7,
             size_bytes = $8,
             storage_key = $9,
             sha256_hash = $10,
             uploaded_by_id = $11,
             updated_at = clock_timestamp()
         WHERE id = $12`,
        [
          nextVersion,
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
          id,
        ],
      );
      await this.auditService.record(
        {
          entityType: 'QUALITY_DOCUMENT',
          entityId: id,
          action: 'NEW_VERSION',
          previousValues: {
            version: existing.version,
            originalName: existing.originalName,
            sha256Hash: existing.sha256Hash,
          },
          newValues: {
            version: nextVersion,
            originalName,
            sha256Hash,
          },
        },
        tx,
      );
    });

    return this.getById(id);
  }

  async delete(id: string): Promise<{ deleted: true }> {
    const existing = await this.getById(id);
    await this.db.transaction(async (tx) => {
      await tx.query('DELETE FROM quality_process_documents WHERE id = $1', [id]);
      await this.auditService.record(
        {
          entityType: 'QUALITY_DOCUMENT',
          entityId: id,
          action: 'DELETE',
          previousValues: {
            title: existing.title,
            docCode: existing.docCode,
            originalName: existing.originalName,
          },
        },
        tx,
      );
    });
    return { deleted: true };
  }

  async download(id: string): Promise<{
    buffer: Buffer;
    originalName: string;
    mimeType: string;
  }> {
    const res = await this.db.query<any>(
      'SELECT original_name, mime_type, storage_key FROM quality_process_documents WHERE id = $1 LIMIT 1',
      [id],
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

  async exportCsv(filters: {
    q?: string;
    docType?: string;
    status?: string;
    departmentId?: string;
    scope?: string;
    origin?: string;
    reviewStatus?: string;
  }): Promise<string> {
    const docs = await this.list(filters);
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      'Código',
      'Tipo',
      'Título',
      'Versão',
      'Status',
      'Abrangência',
      'Setor Responsável',
      'Processo Vinculado',
      'Periodicidade Revisão (meses)',
      'Próxima Revisão',
      'Arquivo',
      'SHA-256',
    ];
    const lines = [header.map(esc).join(';')];
    for (const d of docs) {
      lines.push(
        [
          d.docCode || '—',
          PROCESS_DOC_TYPE_LABELS[d.docType] || d.docType,
          d.title,
          d.version,
          PROCESS_DOC_STATUS_LABELS[d.status] || d.status,
          d.appliesToAllDepartments ? 'Todos os Setores (Institucional)' : 'Setor Específico',
          d.departmentName || (d.appliesToAllDepartments ? 'Todos os Setores' : '—'),
          d.processCode ? `${d.processCode} - ${d.processName || ''}` : 'Documento Geral',
          d.reviewCycleMonths ?? '',
          d.reviewDueDate ? new Date(d.reviewDueDate).toLocaleDateString('pt-BR') : '—',
          d.originalName,
          d.sha256Hash,
        ]
          .map(esc)
          .join(';'),
      );
    }
    return '\uFEFF' + lines.join('\r\n');
  }
}

@ApiTags('Qualidade — Gestão de Documentos (Lista Mestra)')
@ApiBearerAuth()
@Controller('quality-documents')
export class QualityDocumentsController {
  constructor(
    @Inject(QualityDocumentsService)
    private readonly service: QualityDocumentsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista Mestra unificada de todos os documentos da Qualidade e Processos' })
  list(
    @Query('q') q?: string,
    @Query('docType') docType?: string,
    @Query('status') status?: string,
    @Query('departmentId') departmentId?: string,
    @Query('scope') scope?: string,
    @Query('origin') origin?: string,
    @Query('reviewStatus') reviewStatus?: string,
  ) {
    return this.service.list({ q, docType, status, departmentId, scope, origin, reviewStatus });
  }

  @Get('export.csv')
  @ApiOperation({ summary: 'Exporta a Lista Mestra de Documentos em CSV' })
  async exportCsv(
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('docType') docType?: string,
    @Query('status') status?: string,
    @Query('departmentId') departmentId?: string,
    @Query('scope') scope?: string,
    @Query('origin') origin?: string,
    @Query('reviewStatus') reviewStatus?: string,
  ) {
    const csv = await this.service.exportCsv({
      q,
      docType,
      status,
      departmentId,
      scope,
      origin,
      reviewStatus,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lista-mestra-documentos.csv"');
    res.send(csv);
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Faz download do arquivo do documento' })
  async download(@Param('id') id: string, @Res() res: Response) {
    const { buffer, originalName, mimeType } = await this.service.download(id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(originalName)}`,
    );
    res.send(buffer);
  }

  @Post()
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOC_BYTES } }))
  @ApiOperation({ summary: 'Cadastra novo documento na Gestão Documental' })
  create(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.create(file, body, user);
  }

  @Patch(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza metadados, setor responsável, abrangência e prazo de revisão' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.service.update(id, body);
  }

  @Post(':id/replace-file')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOC_BYTES } }))
  @ApiOperation({ summary: 'Envia uma nova versão do arquivo para o documento' })
  replaceFile(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.replaceFile(id, file, body, user);
  }

  @Delete(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove um documento da gestão documental' })
  delete(@Param('id') id: string) {
    return this.service.delete(id);
  }
}

@Module({
  imports: [AttachmentsModule],
  controllers: [QualityDocumentsController],
  providers: [QualityDocumentsService],
  exports: [QualityDocumentsService],
})
export class QualityDocumentsModule {}
