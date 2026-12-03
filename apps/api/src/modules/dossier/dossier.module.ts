import { Controller, Get, Inject, Injectable, Module, Param, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import PDFDocument from 'pdfkit';
import {
  CHANNEL_LABELS,
  PRIORITY_LABELS,
  RELATION_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
} from '@rdt/shared';
import { DemandsService } from '../demands/demands.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators';
import { DemandsModule } from '../demands/demands.module';

function fmtPtBr(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'medium',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(iso));
}

@Injectable()
export class DossierService {
  constructor(
    @Inject(DemandsService) private readonly demandsService: DemandsService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async generateDemandDossierPdf(
    demandId: string,
    user: AuthenticatedUser,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const demand = await this.demandsService.getById(demandId, user);
    const auditLogs = await this.auditService.getEntityHistory('DEMAND', demandId);
    const integrity = await this.auditService.verifyIntegrity();

    const exportAudit = await this.auditService.record({
      entityType: 'DEMAND',
      entityId: demand.id,
      action: 'EXPORT_DOSSIER',
      newValues: {
        demandCode: demand.code,
        exportedBy: user.email,
        attachmentsIncluded: demand.attachments.length,
        commentsIncluded: demand.comments.length,
        chainValidAtExport: integrity.valid,
      },
    });

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        margin: 42,
        size: 'A4',
        info: {
          Title: `Gestão de Comunicação — Registro ${demand.code}`,
          Author: 'Gestão de Comunicação — Hospital de Olhos do Norte de Minas',
          Subject: demand.title,
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Cabeçalho Institucional — Paleta Hospital de Olhos do Norte de Minas
      doc
        .rect(42, 36, 511, 62)
        .fill('#005a8d');
      doc
        .rect(42, 94, 511, 4)
        .fill('#0095da');
      doc
        .fillColor('#ffffff')
        .font('Helvetica-Bold')
        .fontSize(12.5)
        .text(`GESTÃO DE COMUNICAÇÃO — HOSPITAL DE OLHOS — ${demand.code}`, 54, 46);
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .text(
          `Gerado em: ${fmtPtBr(exportAudit.occurredAt)}`,
          54,
          66,
        );
      doc.text(
        `Exportado por: ${user.name} (${user.email})`,
        54,
        78,
      );

      doc.moveDown(2.2);
      doc.fillColor('#0f172a');

      // Avisos de Proteção / Arquivamento
      if (demand.underAuditHold) {
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#92400e')
          .text(
            '[REGISTRO PROTEGIDO] Esta informação está travada contra arquivamento e remoção automática.',
          );
        doc.moveDown(0.5);
      }
      if (demand.deletedAt) {
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#991b1b')
          .text(
            `[INFORMAÇÃO ARQUIVADA] Em ${fmtPtBr(demand.deletedAt)} por ${demand.deletedByName || 'Gestor'} — Motivo: "${demand.deletionReason}"`,
          );
        doc.moveDown(0.5);
      }

      // 1. Dados Principais
      doc.fillColor('#005a8d').font('Helvetica-Bold').fontSize(11).text('1. DETALHES DA INFORMAÇÃO');
      doc.moveTo(42, doc.y + 2).lineTo(553, doc.y + 2).stroke('#cbd5e1');
      doc.moveDown(0.4);

      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text(demand.title);
      doc.moveDown(0.3);
      doc.font('Helvetica').fontSize(9);
      doc.text(`Código: ${demand.code}   |   Situação: ${STATUS_LABELS[demand.status]}   |   Relevância: ${PRIORITY_LABELS[demand.priority]}`);
      doc.text(`Setor: ${demand.departmentName}   |   Sistema: ${demand.systemName || 'Geral'}   |   Categoria: ${demand.categoryName || '—'}`);
      doc.text(`Responsável pela criação: ${demand.requesterName}   |   Pessoa de referência: ${demand.assigneeName || '—'}   |   Cadastrado por: ${demand.createdByName}`);
      doc.text(`Registrado em: ${fmtPtBr(demand.requestedAt)}   |   Em vigor desde: ${fmtPtBr(demand.completedAt)}`);
      if (demand.tags.length > 0) {
        doc.text(`Palavras-chave: ${demand.tags.map((t) => `#${t}`).join('  ')}`);
      }
      doc.moveDown(0.5);

      doc.font('Helvetica-Bold').fontSize(9.5).text(`Origem da Informação (${CHANNEL_LABELS[demand.originChannel]}):`);
      doc.font('Helvetica').fontSize(9).text(demand.originEvidence);
      doc.moveDown(0.5);

      doc.font('Helvetica-Bold').fontSize(9.5).text('Descrição Completa:');
      doc.font('Helvetica').fontSize(9).text(demand.descriptionPlain);
      doc.moveDown(0.8);

      // 2. Informações Relacionadas
      if (demand.relations.length > 0) {
        doc.fillColor('#005a8d').font('Helvetica-Bold').fontSize(11).text('2. INFORMAÇÕES RELACIONADAS');
        doc.moveTo(42, doc.y + 2).lineTo(553, doc.y + 2).stroke('#cbd5e1');
        doc.moveDown(0.4);
        doc.fillColor('#0f172a').font('Helvetica').fontSize(9);
        for (const rel of demand.relations) {
          doc.text(
            `• [${RELATION_LABELS[rel.relationType]}] ${rel.relatedDemandCode} — ${rel.relatedDemandTitle} (${STATUS_LABELS[rel.relatedDemandStatus]})`,
          );
        }
        doc.moveDown(0.8);
      }

      // 3. Histórico e Comentários
      doc.fillColor('#005a8d').font('Helvetica-Bold').fontSize(11).text(`3. HISTÓRICO E COMENTÁRIOS (${demand.comments.length})`);
      doc.moveTo(42, doc.y + 2).lineTo(553, doc.y + 2).stroke('#cbd5e1');
      doc.moveDown(0.4);
      doc.fillColor('#0f172a').font('Helvetica').fontSize(8.8);

      if (demand.comments.length === 0) {
        doc.text('Nenhum comentário ou atualização registrada.');
      } else {
        for (const c of demand.comments) {
          const tag =
            c.eventType === 'CORRECTION'
              ? '[CORREÇÃO]'
              : c.eventType === 'STATUS_NOTE'
                ? '[SITUAÇÃO]'
                : '[COMENTÁRIO]';
          doc
            .font('Helvetica-Bold')
            .text(
              `${fmtPtBr(c.createdAt)} — ${c.authorName} ${tag}`,
            );
          if (c.correctsCommentId) {
            doc
              .font('Helvetica-Oblique')
              .fontSize(8)
              .text(`Atualiza o comentário anterior ID: ${c.correctsCommentId}`);
          }
          doc.font('Helvetica').fontSize(8.8).text(c.contentPlain);
          doc.moveDown(0.4);
        }
      }
      doc.moveDown(0.5);

      // 4. Anexos e Comprovantes
      doc.fillColor('#005a8d').font('Helvetica-Bold').fontSize(11).text(`4. ANEXOS E COMPROVANTES (${demand.attachments.length})`);
      doc.moveTo(42, doc.y + 2).lineTo(553, doc.y + 2).stroke('#cbd5e1');
      doc.moveDown(0.4);
      doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5);

      if (demand.attachments.length === 0) {
        doc.text('Nenhum arquivo anexado.');
      } else {
        for (const att of demand.attachments) {
          doc
            .font('Helvetica-Bold')
            .text(
              `• ${att.originalName} (${att.mimeType} — ${(att.sizeBytes / 1024).toFixed(1)} KB)`,
            );
          doc
            .font('Helvetica')
            .text(
              `  Enviado por: ${att.uploadedByName} em ${fmtPtBr(att.createdAt)}${
                att.replacesAttachmentId ? ` | Nova versão do arquivo: ${att.replacesAttachmentId}` : ''
              }`,
            );
          doc.font('Courier').fontSize(7.5).text(`  Código SHA-256: ${att.sha256Hash}`);
          doc.font('Helvetica').fontSize(8.5).moveDown(0.35);
        }
      }
      doc.moveDown(0.6);

      // 5. Comprovante de Integridade do Registro
      doc.fillColor('#005a8d').font('Helvetica-Bold').fontSize(11).text('5. COMPROVANTE DE INTEGRIDADE DO HISTÓRICO');
      doc.moveTo(42, doc.y + 2).lineTo(553, doc.y + 2).stroke('#cbd5e1');
      doc.moveDown(0.4);
      doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5);
      doc.text(
        `Situação do histórico no momento da emissão: ${
          integrity.valid
            ? 'INTACTO (' + integrity.totalEntriesChecked + ' registros conferidos)'
            : 'ATENÇÃO — INCONSISTÊNCIAS ENCONTRADAS (' + integrity.issues.length + ')'
        }`,
      );
      doc.text(`Protocolo de emissão: #${exportAudit.seqId}`);
      doc.font('Courier').fontSize(7.5).text(`Código de verificação: ${exportAudit.entryHash}`);
      doc.moveDown(0.4);

      doc.font('Helvetica-Bold').fontSize(8.5).text(`Registro de alterações desta informação (${auditLogs.length}):`);
      doc.font('Helvetica').fontSize(8);
      for (const log of auditLogs.slice(0, 20)) {
        doc.text(
          `#${log.seqId} | ${fmtPtBr(log.occurredAt)} | ${log.action} | ${log.actorEmailSnapshot}`,
        );
        doc.font('Courier').fontSize(7).text(`   Verificação: ${log.entryHash}`);
        doc.font('Helvetica').fontSize(8);
      }

      doc.end();
    });

    return {
      buffer,
      filename: `informacao-${demand.code}.pdf`,
    };
  }
}

@ApiTags('Dossiê Probatório em PDF')
@ApiBearerAuth()
@Controller('demands')
export class DossierController {
  constructor(@Inject(DossierService) private readonly dossierService: DossierService) {}

  @Get(':id/dossier.pdf')
  @ApiOperation({
    summary:
      'Gera o Dossiê da Demanda em PDF com linha do tempo completa, SHA-256 dos anexos e selo de integridade',
  })
  async downloadDossier(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.dossierService.generateDemandDossierPdf(
      id,
      user,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buffer);
  }
}

@Module({
  imports: [DemandsModule],
  controllers: [DossierController],
  providers: [DossierService],
  exports: [DossierService],
})
export class DossierModule {}
