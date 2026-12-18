import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  DEMAND_PRIORITIES,
  DEMAND_RELATION_TYPES,
  DEMAND_STATUSES,
  DemandPriority,
  DemandRelationType,
  DemandStatus,
  ORIGIN_CHANNELS,
  OriginChannel,
} from '@rdt/shared';

export class CreateDemandDto {
  @IsString()
  @MinLength(5, { message: 'O título deve ter pelo menos 5 caracteres.' })
  @MaxLength(300)
  title: string;

  @IsString()
  @IsNotEmpty({ message: 'A descrição detalhada é obrigatória.' })
  descriptionHtml: string;

  @IsString()
  @MinLength(5, {
    message: 'Descreva a evidência de origem (onde/como a demanda foi solicitada).',
  })
  originEvidence: string;

  @IsIn(ORIGIN_CHANNELS)
  originChannel: OriginChannel;

  @IsIn(DEMAND_PRIORITIES)
  priority: DemandPriority;

  @IsOptional()
  @IsUUID()
  requesterId?: string;

  @IsOptional()
  @IsUUID()
  assigneeId?: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'Selecione o setor responsável.' })
  departmentId?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true, message: 'Setor inválido selecionado.' })
  departmentIds?: string[];

  @IsOptional()
  @IsUUID()
  systemId?: string | null;

  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @IsOptional()
  @IsString()
  dueDate?: string | null;

  @IsOptional()
  @IsArray()
  tags?: string[];
}

export class UpdateDemandDto {
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  descriptionHtml?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  originEvidence?: string;

  @IsOptional()
  @IsIn(ORIGIN_CHANNELS)
  originChannel?: OriginChannel;

  @IsOptional()
  @IsIn(DEMAND_PRIORITIES)
  priority?: DemandPriority;

  @IsOptional()
  requesterId?: string;

  @IsOptional()
  assigneeId?: string | null;

  @IsOptional()
  departmentId?: string;

  @IsOptional()
  systemId?: string | null;

  @IsOptional()
  categoryId?: string | null;

  @IsOptional()
  dueDate?: string | null;

  @IsOptional()
  @IsArray()
  tags?: string[];

  @IsOptional()
  @IsString()
  reason?: string;
}

export class ChangeDemandStatusDto {
  @IsIn(DEMAND_STATUSES)
  status: DemandStatus;

  @IsOptional()
  @IsString()
  note?: string;
}

export class SoftDeleteDemandDto {
  @IsString()
  @MinLength(10, {
    message: 'Informe um motivo detalhado (mínimo de 10 caracteres) para a exclusão lógica.',
  })
  reason: string;
}

export class ToggleAuditHoldDto {
  @IsBoolean()
  underAuditHold: boolean;

  @IsString()
  @MinLength(5, { message: 'Informe a justificativa do bloqueio/desbloqueio de auditoria.' })
  reason: string;
}

export class CreateDemandCommentDto {
  @IsString()
  @MinLength(2, { message: 'O comentário não pode estar vazio.' })
  contentHtml: string;

  @IsOptional()
  @IsUUID()
  correctsCommentId?: string;
}

export class CreateDemandRelationDto {
  @IsUUID()
  targetDemandId: string;

  @IsIn(DEMAND_RELATION_TYPES)
  relationType: DemandRelationType;
}

export class RemoveDemandRelationDto {
  @IsString()
  @MinLength(5, { message: 'Informe o motivo para desvincular as demandas.' })
  reason: string;
}
