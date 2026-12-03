import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser, Roles } from '../../common/decorators';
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
import { DemandsService } from './demands.service';

@ApiTags('Gestão de Demandas')
@ApiBearerAuth()
@Controller('demands')
export class DemandsController {
  constructor(@Inject(DemandsService) private readonly demandsService: DemandsService) {}

  @Get()
  @ApiOperation({ summary: 'Lista demandas para as visões Lista, Kanban e Calendário' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('departmentId') departmentId?: string,
    @Query('systemId') systemId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('assigneeId') assigneeId?: string,
    @Query('requesterId') requesterId?: string,
    @Query('includeDeleted') includeDeleted?: string,
    @Query('q') q?: string,
  ) {
    return this.demandsService.list(user, {
      status,
      priority,
      departmentId,
      systemId,
      categoryId,
      assigneeId,
      requesterId,
      includeDeleted: includeDeleted === 'true',
      q,
    });
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Detalhes completos da demanda com linha do tempo imutável e vínculos',
  })
  getById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.demandsService.getById(id, user);
  }

  @Post()
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Registra nova demanda com numeração sequencial atômica' })
  create(@Body() dto: CreateDemandDto, @CurrentUser() user: AuthenticatedUser) {
    return this.demandsService.create(dto, user);
  }

  @Patch(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualiza dados da demanda gravando antes/depois na auditoria' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateDemandDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.demandsService.update(id, dto, user);
  }

  @Post(':id/status')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({
    summary: 'Altera o status da demanda registrando nota automática e carimbo de conclusão',
  })
  changeStatus(
    @Param('id') id: string,
    @Body() dto: ChangeDemandStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.demandsService.changeStatus(id, dto, user);
  }

  @Delete(':id')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({
    summary: 'Exclusão lógica (soft delete) com motivo obrigatório e bloqueio Legal Hold',
  })
  softDelete(
    @Param('id') id: string,
    @Body() dto: SoftDeleteDemandDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.demandsService.softDelete(id, dto, user);
  }

  @Patch(':id/audit-hold')
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Ativa ou desativa bloqueio de auditoria (impede exclusão e retenção LGPD)',
  })
  toggleAuditHold(
    @Param('id') id: string,
    @Body() dto: ToggleAuditHoldDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.demandsService.toggleAuditHold(id, dto, user);
  }

  @Post(':id/comments')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({
    summary: 'Adiciona comentário ou retificação imutável na linha do tempo da demanda',
  })
  addComment(
    @Param('id') id: string,
    @Body() dto: CreateDemandCommentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.demandsService.addComment(id, dto, user);
  }

  @Post(':id/relations')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Vincula outra demanda relacionada' })
  addRelation(
    @Param('id') id: string,
    @Body() dto: CreateDemandRelationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.demandsService.addRelation(id, dto, user);
  }

  @Delete(':id/relations/:relationId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remove vínculo entre demandas via exclusão lógica justificada' })
  removeRelation(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @Body() dto: RemoveDemandRelationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.demandsService.removeRelation(id, relationId, dto, user);
  }
}
