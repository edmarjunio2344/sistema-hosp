import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import { AttachmentDto, AttachmentVerifyDto } from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, CurrentUser, getAllowedDepartmentIds, Roles } from '../../common/decorators';
import { sha256Hex } from '../../common/crypto.util';
import { StorageService } from './storage.service';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_MIME_PREFIXES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'message/rfc822',
  'application/vnd.ms-outlook',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'audio/mp4',
  'text/plain',
  'text/csv',
  'application/octet-stream',
];

function detectSafeMime(buffer: Buffer, declaredMime: string, filename: string): string {
  const ext = path.extname(filename || '').toLowerCase();
  // Bloqueio explícito de executáveis e scripts perigosos
  const blockedExts = ['.exe', '.bat', '.cmd', '.sh', '.ps1', '.msi', '.js', '.vbs', '.html', '.htm', '.svg'];
  if (blockedExts.includes(ext)) {
    throw new BadRequestException(
      `Tipo de arquivo não permitido por política de segurança (${ext}).`,
    );
  }

  // Validação por magic bytes para formatos críticos
  if (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF') {
    return 'application/pdf';
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  if (ext === '.eml') return 'message/rfc822';
  if (ext === '.msg') return 'application/vnd.ms-outlook';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.txt') return 'text/plain';
  if (ext === '.csv') return 'text/csv';

  const normalized = (declaredMime || 'application/octet-stream').toLowerCase();
  if (!ALLOWED_MIME_PREFIXES.includes(normalized)) {
    throw new BadRequestException(`MIME type não permitido: ${normalized}`);
  }
  return normalized;
}

@Injectable()
export class AttachmentsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  async upload(
    file: Express.Multer.File,
    params: {
      demandId?: string;
      commentId?: string;
      trainingStepId?: string;
      replacesAttachmentId?: string;
      annotationsJson?: string;
    },
    user: AuthenticatedUser,
  ): Promise<AttachmentDto> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Nenhum arquivo enviado.');
    }
    if (file.buffer.length > MAX_UPLOAD_BYTES) {
      throw new BadRequestException('Arquivo excede o limite de 25 MB.');
    }

    const originalName = path.basename(file.originalname || 'evidencia.bin').slice(0, 240);
    const mimeType = detectSafeMime(file.buffer, file.mimetype, originalName);
    const sha256Hash = sha256Hex(file.buffer);

    if (params.demandId) {
      const dRes = await this.db.query<any>(
        'SELECT id, department_id, requester_id, assignee_id, created_by_id, deleted_at FROM demands WHERE id = $1',
        [params.demandId],
      );
      if (dRes.rows.length === 0 || dRes.rows[0].deleted_at) {
        throw new NotFoundException('Demanda não encontrada ou excluída.');
      }
      const d = dRes.rows[0];
      if (
        user.role === 'FUNCIONARIO' &&
        d.department_id !== user.departmentId &&
        d.requester_id !== user.id &&
        d.assignee_id !== user.id &&
        d.created_by_id !== user.id
      ) {
        throw new ForbiddenException('Sem acesso para anexar nesta demanda.');
      }
    }

    let annotationsParsed: any = null;
    if (params.annotationsJson) {
      try {
        annotationsParsed = JSON.parse(params.annotationsJson);
      } catch {
        throw new BadRequestException('JSON de anotações inválido.');
      }
    }

    const now = new Date();
    const ext = path.extname(originalName).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const storageKey = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}_${sha256Hash.slice(0, 12)}${ext}`;

    await this.storage.putObject(storageKey, file.buffer, mimeType);

    return this.db.transaction(async (tx) => {
      const ins = await tx.query<any>(
        `INSERT INTO attachments (
          demand_id, comment_id, training_step_id,
          original_name, mime_type, size_bytes, storage_key, sha256_hash,
          replaces_attachment_id, annotations_json, uploaded_by_id
        ) VALUES (
          $1, $2, $3,
          $4, $5, $6, $7, $8,
          $9, $10::jsonb, $11
        ) RETURNING *`,
        [
          params.demandId || null,
          params.commentId || null,
          params.trainingStepId || null,
          originalName,
          mimeType,
          file.buffer.length,
          storageKey,
          sha256Hash,
          params.replacesAttachmentId || null,
          annotationsParsed ? JSON.stringify(annotationsParsed) : null,
          user.id,
        ],
      );
      const row = ins.rows[0];

      await this.auditService.record(
        {
          entityType: 'ATTACHMENT',
          entityId: row.id,
          action: params.replacesAttachmentId ? 'REPLACE_ATTACHMENT' : 'UPLOAD_ATTACHMENT',
          newValues: {
            demandId: row.demand_id,
            commentId: row.comment_id,
            trainingStepId: row.training_step_id,
            originalName: row.original_name,
            mimeType: row.mime_type,
            sizeBytes: Number(row.size_bytes),
            sha256Hash: row.sha256_hash,
            replacesAttachmentId: row.replaces_attachment_id,
          },
        },
        tx,
      );

      return {
        id: row.id,
        demandId: row.demand_id,
        commentId: row.comment_id,
        trainingStepId: row.training_step_id,
        originalName: row.original_name,
        mimeType: row.mime_type,
        sizeBytes: Number(row.size_bytes),
        sha256Hash: row.sha256_hash,
        replacesAttachmentId: row.replaces_attachment_id ?? null,
        uploadedById: user.id,
        uploadedByName: user.name,
        createdAt: new Date(row.created_at).toISOString(),
      };
    });
  }

  async getFileForDownload(id: string, user: AuthenticatedUser) {
    const res = await this.db.query<any>(
      `SELECT att.*, d.department_id, d.requester_id, d.assignee_id, d.created_by_id
       FROM attachments att
       LEFT JOIN demands d ON d.id = att.demand_id
       WHERE att.id = $1 LIMIT 1`,
      [id],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Anexo não encontrado.');
    }
    const row = res.rows[0];

    if (
      row.demand_id &&
      (user.role === 'FUNCIONARIO' || user.role === 'GESTOR') &&
      !getAllowedDepartmentIds(user).includes(row.department_id)
    ) {
      throw new ForbiddenException('Sem permissão para baixar este anexo.');
    }

    const buffer = await this.storage.getObject(row.storage_key);
    return {
      buffer,
      originalName: row.original_name as string,
      mimeType: row.mime_type as string,
      sha256Hash: row.sha256_hash as string,
    };
  }

  async verifyAttachmentHash(id: string): Promise<AttachmentVerifyDto> {
    const res = await this.db.query<any>(
      'SELECT id, original_name, storage_key, sha256_hash FROM attachments WHERE id = $1 LIMIT 1',
      [id],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Anexo não encontrado.');
    }
    const row = res.rows[0];
    const buffer = await this.storage.getObject(row.storage_key);
    const actualSha256 = sha256Hex(buffer);
    const tsRes = await this.db.query<{ ts: Date | string }>('SELECT clock_timestamp() AS ts');

    return {
      attachmentId: row.id,
      originalName: row.original_name,
      expectedSha256: row.sha256_hash,
      actualSha256,
      valid: actualSha256 === row.sha256_hash,
      verifiedAt: new Date(tsRes.rows[0].ts).toISOString(),
    };
  }
}

@ApiTags('Anexos e Evidências (SHA-256)')
@ApiBearerAuth()
@Controller('attachments')
export class AttachmentsController {
  constructor(
    @Inject(AttachmentsService) private readonly attachmentsService: AttachmentsService,
  ) {}

  @Post('upload')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Faz upload imutável de anexo (print, PDF, e-mail, áudio) com cálculo SHA-256',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES },
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body()
    body: {
      demandId?: string;
      commentId?: string;
      trainingStepId?: string;
      replacesAttachmentId?: string;
      annotationsJson?: string;
    },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attachmentsService.upload(file, body, user);
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Download autenticado de anexo com cabeçalho X-Content-SHA256' })
  async download(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const file = await this.attachmentsService.getFileForDownload(id, user);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(file.originalName)}"`,
    );
    res.setHeader('X-Content-SHA256', file.sha256Hash);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(file.buffer);
  }

  @Get(':id/verify')
  @Roles('ADMIN', 'AUDITOR', 'GESTOR')
  @ApiOperation({
    summary: 'Recalcula o hash SHA-256 do arquivo armazenado e confronta com o banco',
  })
  verify(@Param('id') id: string) {
    return this.attachmentsService.verifyAttachmentHash(id);
  }
}

@Module({
  controllers: [AttachmentsController],
  providers: [StorageService, AttachmentsService],
  exports: [StorageService, AttachmentsService],
})
export class AttachmentsModule {}
