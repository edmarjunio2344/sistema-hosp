import { Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AllowAuditorPost, Roles } from '../../common/decorators';
import { AuditService } from './audit.service';

@ApiTags('Auditoria e Integridade')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(@Inject(AuditService) private readonly auditService: AuditService) {}

  @Get('logs')
  @Roles('ADMIN', 'AUDITOR')
  @ApiOperation({ summary: 'Consulta paginada e filtrável da trilha de auditoria imutável' })
  async listLogs(
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('actorId') actorId?: string,
    @Query('action') action?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.auditService.listLogs({
      entityType,
      entityId,
      actorId,
      action,
      from,
      to,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 30,
    });
  }

  @Get('entity/:entityType/:entityId')
  @Roles('ADMIN', 'GESTOR', 'AUDITOR')
  @ApiOperation({ summary: 'Retorna todo o histórico antes/depois de uma entidade específica' })
  async getEntityHistory(
    @Param('entityType') entityType: string,
    @Param('entityId') entityId: string,
  ) {
    return this.auditService.getEntityHistory(entityType.toUpperCase(), entityId);
  }

  @Post('verify-integrity')
  @Roles('ADMIN', 'AUDITOR')
  @AllowAuditorPost()
  @ApiOperation({
    summary: 'Verifica matematicamente todo o Hash Chain SHA-256 e continuidade sequencial do banco',
  })
  async verifyIntegrity() {
    return this.auditService.verifyIntegrity();
  }
}
