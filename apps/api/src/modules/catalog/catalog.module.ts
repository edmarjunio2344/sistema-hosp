import {
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  CATEGORY_SCOPES,
  CategoryDto,
  CategoryScope,
  DepartmentDto,
  SystemDto,
} from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { Roles } from '../../common/decorators';

export class CreateDepartmentDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  code: string;
}

export class UpdateDepartmentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  code?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateSystemDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  slug: string;

  @IsOptional()
  @IsArray()
  mappedDomains?: string[];

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateSystemDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsArray()
  mappedDomains?: string[];

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsIn(CATEGORY_SCOPES)
  scope?: CategoryScope;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsIn(CATEGORY_SCOPES)
  scope?: CategoryScope;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Injectable()
export class CatalogService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async listDepartments(): Promise<DepartmentDto[]> {
    const res = await this.db.query<any>(
      'SELECT * FROM departments ORDER BY name ASC',
    );
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      isActive: r.is_active,
    }));
  }

  async createDepartment(dto: CreateDepartmentDto): Promise<DepartmentDto> {
    const code = dto.code.trim().toUpperCase();
    const name = dto.name.trim();
    const dup = await this.db.query(
      'SELECT id FROM departments WHERE lower(name) = lower($1) OR upper(code) = $2',
      [name, code],
    );
    if (dup.rows.length > 0) {
      throw new ConflictException('Setor ou sigla já cadastrados.');
    }

    return this.db.transaction(async (tx) => {
      const ins = await tx.query<any>(
        'INSERT INTO departments (name, code, is_active) VALUES ($1, $2, true) RETURNING *',
        [name, code],
      );
      const row = ins.rows[0];
      await this.auditService.record(
        {
          entityType: 'DEPARTMENT',
          entityId: row.id,
          action: 'CREATE',
          newValues: { name: row.name, code: row.code, isActive: row.is_active },
        },
        tx,
      );
      return { id: row.id, name: row.name, code: row.code, isActive: row.is_active };
    });
  }

  async updateDepartment(id: string, dto: UpdateDepartmentDto): Promise<DepartmentDto> {
    const cur = await this.db.query<any>('SELECT * FROM departments WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Setor não encontrado.');
    const prev = cur.rows[0];

    const nextName = dto.name !== undefined ? dto.name.trim() : prev.name;
    const nextCode = dto.code !== undefined ? dto.code.trim().toUpperCase() : prev.code;
    const nextActive = dto.isActive !== undefined ? dto.isActive : prev.is_active;

    return this.db.transaction(async (tx) => {
      const upd = await tx.query<any>(
        'UPDATE departments SET name = $1, code = $2, is_active = $3 WHERE id = $4 RETURNING *',
        [nextName, nextCode, nextActive, id],
      );
      await this.auditService.record(
        {
          entityType: 'DEPARTMENT',
          entityId: id,
          action: 'UPDATE',
          previousValues: { name: prev.name, code: prev.code, isActive: prev.is_active },
          newValues: { name: nextName, code: nextCode, isActive: nextActive },
        },
        tx,
      );
      const r = upd.rows[0];
      return { id: r.id, name: r.name, code: r.code, isActive: r.is_active };
    });
  }

  async listSystems(): Promise<SystemDto[]> {
    const res = await this.db.query<any>('SELECT * FROM systems ORDER BY name ASC');
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      mappedDomains: Array.isArray(r.mapped_domains) ? r.mapped_domains : [],
      description: r.description ?? null,
      isActive: r.is_active,
    }));
  }

  async findSystemByDomain(hostname: string): Promise<SystemDto | null> {
    const cleanHost = (hostname || '').trim().toLowerCase();
    if (!cleanHost) return null;
    const all = await this.listSystems();
    return (
      all.find(
        (sys) =>
          sys.isActive &&
          sys.mappedDomains.some((dom) => {
            const d = dom.toLowerCase();
            return cleanHost === d || cleanHost.endsWith(`.${d}`);
          }),
      ) ?? null
    );
  }

  async createSystem(dto: CreateSystemDto): Promise<SystemDto> {
    const slug = dto.slug.trim().toLowerCase();
    const name = dto.name.trim();
    const domains = (dto.mappedDomains || []).map((d) => d.trim().toLowerCase()).filter(Boolean);

    const dup = await this.db.query(
      'SELECT id FROM systems WHERE lower(name) = lower($1) OR lower(slug) = $2',
      [name, slug],
    );
    if (dup.rows.length > 0) {
      throw new ConflictException('Sistema ou identificador já cadastrados.');
    }

    return this.db.transaction(async (tx) => {
      const ins = await tx.query<any>(
        `INSERT INTO systems (name, slug, mapped_domains, description, is_active)
         VALUES ($1, $2, $3::jsonb, $4, true)
         RETURNING *`,
        [name, slug, JSON.stringify(domains), dto.description?.trim() || null],
      );
      const r = ins.rows[0];
      await this.auditService.record(
        {
          entityType: 'SYSTEM',
          entityId: r.id,
          action: 'CREATE',
          newValues: {
            name: r.name,
            slug: r.slug,
            mappedDomains: domains,
            description: r.description,
          },
        },
        tx,
      );
      return {
        id: r.id,
        name: r.name,
        slug: r.slug,
        mappedDomains: domains,
        description: r.description,
        isActive: r.is_active,
      };
    });
  }

  async updateSystem(id: string, dto: UpdateSystemDto): Promise<SystemDto> {
    const cur = await this.db.query<any>('SELECT * FROM systems WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Sistema não encontrado.');
    const prev = cur.rows[0];

    const nextName = dto.name !== undefined ? dto.name.trim() : prev.name;
    const nextDomains =
      dto.mappedDomains !== undefined
        ? dto.mappedDomains.map((d) => d.trim().toLowerCase()).filter(Boolean)
        : prev.mapped_domains;
    const nextDesc =
      dto.description !== undefined ? dto.description.trim() || null : prev.description;
    const nextActive = dto.isActive !== undefined ? dto.isActive : prev.is_active;

    return this.db.transaction(async (tx) => {
      const upd = await tx.query<any>(
        `UPDATE systems
         SET name = $1, mapped_domains = $2::jsonb, description = $3, is_active = $4
         WHERE id = $5
         RETURNING *`,
        [nextName, JSON.stringify(nextDomains), nextDesc, nextActive, id],
      );
      await this.auditService.record(
        {
          entityType: 'SYSTEM',
          entityId: id,
          action: 'UPDATE',
          previousValues: {
            name: prev.name,
            mappedDomains: prev.mapped_domains,
            description: prev.description,
            isActive: prev.is_active,
          },
          newValues: {
            name: nextName,
            mappedDomains: nextDomains,
            description: nextDesc,
            isActive: nextActive,
          },
        },
        tx,
      );
      const r = upd.rows[0];
      return {
        id: r.id,
        name: r.name,
        slug: r.slug,
        mappedDomains: nextDomains,
        description: r.description,
        isActive: r.is_active,
      };
    });
  }

  async listCategories(): Promise<CategoryDto[]> {
    const res = await this.db.query<any>('SELECT * FROM categories ORDER BY name ASC');
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      scope: r.scope,
      isActive: r.is_active,
    }));
  }

  async createCategory(dto: CreateCategoryDto): Promise<CategoryDto> {
    const name = dto.name.trim();
    const scope: CategoryScope = dto.scope || 'BOTH';

    return this.db.transaction(async (tx) => {
      const ins = await tx.query<any>(
        'INSERT INTO categories (name, scope, is_active) VALUES ($1, $2, true) RETURNING *',
        [name, scope],
      );
      const r = ins.rows[0];
      await this.auditService.record(
        {
          entityType: 'CATEGORY',
          entityId: r.id,
          action: 'CREATE',
          newValues: { name: r.name, scope: r.scope },
        },
        tx,
      );
      return { id: r.id, name: r.name, scope: r.scope, isActive: r.is_active };
    });
  }

  async updateCategory(id: string, dto: UpdateCategoryDto): Promise<CategoryDto> {
    const cur = await this.db.query<any>('SELECT * FROM categories WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundException('Categoria não encontrada.');
    const prev = cur.rows[0];

    const nextName = dto.name !== undefined ? dto.name.trim() : prev.name;
    const nextScope = dto.scope !== undefined ? dto.scope : prev.scope;
    const nextActive = dto.isActive !== undefined ? dto.isActive : prev.is_active;

    return this.db.transaction(async (tx) => {
      const upd = await tx.query<any>(
        'UPDATE categories SET name = $1, scope = $2, is_active = $3 WHERE id = $4 RETURNING *',
        [nextName, nextScope, nextActive, id],
      );
      await this.auditService.record(
        {
          entityType: 'CATEGORY',
          entityId: id,
          action: 'UPDATE',
          previousValues: { name: prev.name, scope: prev.scope, isActive: prev.is_active },
          newValues: { name: nextName, scope: nextScope, isActive: nextActive },
        },
        tx,
      );
      const r = upd.rows[0];
      return { id: r.id, name: r.name, scope: r.scope, isActive: r.is_active };
    });
  }

  async listDistinctTags(): Promise<string[]> {
    const res = await this.db.query<{ tag: string }>(
      `SELECT DISTINCT jsonb_array_elements_text(tags) AS tag
       FROM demands
       WHERE deleted_at IS NULL
       ORDER BY tag ASC`,
    );
    return res.rows.map((r) => r.tag);
  }
}

@ApiTags('Catálogos Corporativos')
@ApiBearerAuth()
@Controller('catalog')
export class CatalogController {
  constructor(@Inject(CatalogService) private readonly catalogService: CatalogService) {}

  @Get('departments')
  @ApiOperation({ summary: 'Lista setores/áreas' })
  listDepartments() {
    return this.catalogService.listDepartments();
  }

  @Post('departments')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Cria novo setor/área' })
  createDepartment(@Body() dto: CreateDepartmentDto) {
    return this.catalogService.createDepartment(dto);
  }

  @Patch('departments/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Atualiza setor/área' })
  updateDepartment(@Param('id') id: string, @Body() dto: UpdateDepartmentDto) {
    return this.catalogService.updateDepartment(id, dto);
  }

  @Get('systems')
  @ApiOperation({ summary: 'Lista sistemas corporativos e domínios mapeados' })
  listSystems() {
    return this.catalogService.listSystems();
  }

  @Get('systems/by-domain')
  @ApiOperation({ summary: 'Identifica o sistema corporativo a partir do domínio da aba ativa' })
  findSystemByDomain(@Query('hostname') hostname: string) {
    return this.catalogService.findSystemByDomain(hostname);
  }

  @Post('systems')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Cadastra novo sistema e seus domínios' })
  createSystem(@Body() dto: CreateSystemDto) {
    return this.catalogService.createSystem(dto);
  }

  @Patch('systems/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Atualiza sistema corporativo' })
  updateSystem(@Param('id') id: string, @Body() dto: UpdateSystemDto) {
    return this.catalogService.updateSystem(id, dto);
  }

  @Get('categories')
  @ApiOperation({ summary: 'Lista categorias de demandas e treinamentos' })
  listCategories() {
    return this.catalogService.listCategories();
  }

  @Post('categories')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Cadastra nova categoria' })
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.catalogService.createCategory(dto);
  }

  @Patch('categories/:id')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Atualiza categoria' })
  updateCategory(@Param('id') id: string, @Body() dto: UpdateCategoryDto) {
    return this.catalogService.updateCategory(id, dto);
  }

  @Get('tags')
  @ApiOperation({ summary: 'Lista tags distintas utilizadas nas demandas' })
  listTags() {
    return this.catalogService.listDistinctTags();
  }
}

@Module({
  controllers: [CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
