import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { randomBytes } from 'node:crypto';
import { USER_ROLES, UserDto, UserInviteDto, UserRole } from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../../common/crypto.util';
import { AuthenticatedUser, CurrentUser, getAllowedDepartmentIds, Roles } from '../../common/decorators';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8, { message: 'A senha deve ter ao menos 8 caracteres.' })
  password: string;

  @IsIn(USER_ROLES)
  role: UserRole;

  @IsOptional()
  @IsUUID()
  departmentId?: string | null;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  email?: string;

  @IsOptional()
  @IsIn(USER_ROLES)
  role?: UserRole;

  @IsOptional()
  departmentId?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(8)
  newPassword?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  allowedDepartmentIds?: string[];
}

export class UpdateUserDepartmentsDto {
  @IsArray()
  @IsUUID('4', { each: true })
  departmentIds: string[];
}

export class CreateInviteDto {
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsIn(USER_ROLES)
  role?: UserRole;

  @IsOptional()
  @IsEmail()
  emailHint?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  maxUses?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  expiresInDays?: number;
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async listAll(): Promise<UserDto[]> {
    const [res, accessRes] = await Promise.all([
      this.db.query<any>(
        `SELECT u.*, d.name AS department_name
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         ORDER BY u.name ASC`,
      ),
      this.db.query<{ user_id: string; department_id: string; department_name: string }>(
        `SELECT uda.user_id, uda.department_id, d.name AS department_name
         FROM user_department_access uda
         JOIN departments d ON d.id = uda.department_id
         ORDER BY d.name ASC`,
      ),
    ]);

    const accessMap = new Map<string, { ids: string[]; names: string[] }>();
    for (const a of accessRes.rows) {
      const entry = accessMap.get(a.user_id) || { ids: [], names: [] };
      entry.ids.push(a.department_id);
      entry.names.push(a.department_name);
      accessMap.set(a.user_id, entry);
    }

    return res.rows.map((r) => {
      const extra = accessMap.get(r.id) || { ids: [], names: [] };
      return this.mapRow(r, extra.ids, extra.names);
    });
  }

  async listDirectory() {
    const res = await this.db.query<any>(
      `SELECT u.id, u.name, u.role, u.department_id, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.is_active = true
       ORDER BY u.name ASC`,
    );
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      role: r.role as UserRole,
      departmentId: r.department_id,
      departmentName: r.department_name ?? null,
    }));
  }

  async create(dto: CreateUserDto): Promise<UserDto> {
    const email = dto.email.trim().toLowerCase();
    const exists = await this.db.query('SELECT id FROM users WHERE lower(email) = $1', [
      email,
    ]);
    if (exists.rows.length > 0) {
      throw new ConflictException('Já existe um usuário com este e-mail.');
    }

    const passwordHash = hashPassword(dto.password);

    return this.db.transaction(async (tx) => {
      const ins = await tx.query<any>(
        `INSERT INTO users (name, email, password_hash, role, department_id, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         RETURNING *`,
        [dto.name.trim(), email, passwordHash, dto.role, dto.departmentId || null],
      );
      const user = ins.rows[0];

      await this.auditService.record(
        {
          entityType: 'USER',
          entityId: user.id,
          action: 'CREATE',
          newValues: {
            name: user.name,
            email: user.email,
            role: user.role,
            departmentId: user.department_id,
            isActive: user.is_active,
          },
        },
        tx,
      );

      return this.mapRow(user);
    });
  }

  async update(id: string, dto: UpdateUserDto): Promise<UserDto> {
    const existingRes = await this.db.query<any>(
      'SELECT * FROM users WHERE id = $1 LIMIT 1',
      [id],
    );
    if (existingRes.rows.length === 0) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    const prev = existingRes.rows[0];

    const nextName = dto.name !== undefined ? dto.name.trim() : prev.name;
    const nextEmail =
      dto.email !== undefined ? dto.email.trim().toLowerCase() : prev.email;
    const nextRole = dto.role !== undefined ? dto.role : prev.role;
    const nextDept =
      dto.departmentId !== undefined ? dto.departmentId || null : prev.department_id;
    const nextActive = dto.isActive !== undefined ? dto.isActive : prev.is_active;
    const nextPassHash = dto.newPassword
      ? hashPassword(dto.newPassword)
      : prev.password_hash;

    if (!nextName) {
      throw new BadRequestException('Nome inválido.');
    }
    if (nextEmail !== prev.email) {
      const dup = await this.db.query(
        'SELECT id FROM users WHERE lower(email) = $1 AND id <> $2 LIMIT 1',
        [nextEmail, id],
      );
      if (dup.rows.length > 0) {
        throw new ConflictException('Já existe outro usuário com este e-mail.');
      }
    }

    return this.db.transaction(async (tx) => {
      const upd = await tx.query<any>(
        `UPDATE users
         SET name = $1,
             email = $2,
             role = $3,
             department_id = $4,
             is_active = $5,
             password_hash = $6,
             updated_at = clock_timestamp()
         WHERE id = $7
         RETURNING *`,
        [nextName, nextEmail, nextRole, nextDept, nextActive, nextPassHash, id],
      );

      await this.auditService.record(
        {
          entityType: 'USER',
          entityId: id,
          action: 'UPDATE',
          previousValues: {
            name: prev.name,
            email: prev.email,
            role: prev.role,
            departmentId: prev.department_id,
            isActive: prev.is_active,
          },
          newValues: {
            name: nextName,
            email: nextEmail,
            role: nextRole,
            departmentId: nextDept,
            isActive: nextActive,
            passwordChanged: Boolean(dto.newPassword),
          },
        },
        tx,
      );

      return this.mapRow(upd.rows[0]);
    });
  }

  async setUserAllowedDepartments(
    targetUserId: string,
    departmentIds: string[],
    actor: AuthenticatedUser,
  ): Promise<UserDto> {
    const existingRes = await this.db.query<any>(
      `SELECT u.*, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1 LIMIT 1`,
      [targetUserId],
    );
    if (existingRes.rows.length === 0) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    const targetUser = existingRes.rows[0];
    const cleanIds = Array.from(
      new Set(departmentIds.filter((id) => Boolean(id) && id !== targetUser.department_id)),
    );

    await this.db.transaction(async (tx) => {
      const prevRes = await tx.query<{ department_id: string }>(
        'SELECT department_id FROM user_department_access WHERE user_id = $1',
        [targetUserId],
      );
      const prevIds = prevRes.rows.map((r) => r.department_id);

      await tx.query('DELETE FROM user_department_access WHERE user_id = $1', [
        targetUserId,
      ]);

      for (const deptId of cleanIds) {
        await tx.query(
          `INSERT INTO user_department_access (user_id, department_id, granted_by_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id, department_id) DO NOTHING`,
          [targetUserId, deptId, actor.id],
        );
      }

      await this.auditService.record(
        {
          entityType: 'USER',
          entityId: targetUserId,
          action: 'UPDATE_SECTOR_ACCESS',
          previousValues: { extraDepartmentIds: prevIds },
          newValues: { extraDepartmentIds: cleanIds },
        },
        tx,
      );
    });

    const all = await this.listAll();
    return all.find((u) => u.id === targetUserId)!;
  }

  async listInvites(actor: AuthenticatedUser): Promise<UserInviteDto[]> {
    const whereSql =
      actor.role === 'ADMIN'
        ? ''
        : 'WHERE inv.created_by_id = $1 OR inv.department_id = $2';
    const params =
      actor.role === 'ADMIN' ? [] : [actor.id, actor.departmentId || '00000000-0000-0000-0000-000000000000'];

    const res = await this.db.query<any>(
      `SELECT inv.*, d.name AS department_name, u.name AS created_by_name
       FROM user_invites inv
       JOIN departments d ON d.id = inv.department_id
       JOIN users u ON u.id = inv.created_by_id
       ${whereSql}
       ORDER BY inv.created_at DESC
       LIMIT 50`,
      params,
    );

    return res.rows.map((r) => ({
      id: r.id,
      token: r.token,
      departmentId: r.department_id,
      departmentName: r.department_name,
      role: r.role,
      createdByName: r.created_by_name,
      emailHint: r.email_hint ?? null,
      maxUses: Number(r.max_uses),
      usesCount: Number(r.uses_count),
      expiresAt: new Date(r.expires_at).toISOString(),
      revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createInvite(dto: CreateInviteDto, actor: AuthenticatedUser): Promise<UserInviteDto> {
    const targetDeptId =
      actor.role === 'ADMIN' ? dto.departmentId || actor.departmentId : actor.departmentId;
    if (!targetDeptId) {
      throw new BadRequestException('Selecione um setor para o convite.');
    }

    const allowed = getAllowedDepartmentIds(actor);
    if (
      actor.role !== 'ADMIN' &&
      dto.departmentId &&
      !allowed.includes(dto.departmentId)
    ) {
      throw new ForbiddenException('Coordenadores só podem convidar colaboradores para seu próprio setor.');
    }

    const finalDeptId =
      actor.role !== 'ADMIN' && dto.departmentId && allowed.includes(dto.departmentId)
        ? dto.departmentId
        : targetDeptId;

    const targetRole: UserRole =
      actor.role === 'ADMIN' ? dto.role || 'FUNCIONARIO' : 'FUNCIONARIO';

    const maxUses = dto.maxUses ?? 20;
    const expiresDays = dto.expiresInDays ?? 7;
    const token = randomBytes(24).toString('hex');

    const createdId = await this.db.transaction(async (tx) => {
      const ins = await tx.query<any>(
        `INSERT INTO user_invites (token, department_id, role, created_by_id, email_hint, max_uses, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp() + ($7 || ' days')::interval)
         RETURNING id`,
        [
          token,
          finalDeptId,
          targetRole,
          actor.id,
          dto.emailHint ? dto.emailHint.trim().toLowerCase() : null,
          maxUses,
          String(expiresDays),
        ],
      );
      const id = ins.rows[0].id as string;

      await this.auditService.record(
        {
          entityType: 'USER',
          entityId: id,
          action: 'CREATE_INVITE',
          newValues: {
            departmentId: finalDeptId,
            role: targetRole,
            maxUses,
            expiresDays,
          },
        },
        tx,
      );

      return id;
    });

    const list = await this.listInvites(actor);
    return list.find((i) => i.id === createdId)!;
  }

  async revokeInvite(id: string, actor: AuthenticatedUser): Promise<{ revoked: boolean }> {
    const res = await this.db.query<any>(
      'SELECT * FROM user_invites WHERE id = $1 LIMIT 1',
      [id],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Convite não encontrado.');
    }
    const inv = res.rows[0];
    if (actor.role !== 'ADMIN' && inv.created_by_id !== actor.id) {
      throw new ForbiddenException('Sem permissão para cancelar este convite.');
    }

    await this.db.query(
      'UPDATE user_invites SET revoked_at = clock_timestamp() WHERE id = $1',
      [id],
    );
    return { revoked: true };
  }

  private mapRow(
    r: any,
    allowedDepartmentIds: string[] = [],
    allowedDepartmentNames: string[] = [],
  ): UserDto {
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role,
      departmentId: r.department_id,
      departmentName: r.department_name ?? null,
      allowedDepartmentIds,
      allowedDepartmentNames,
      twoFactorEnabled: r.two_factor_enabled,
      isActive: r.is_active,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }
}

@ApiTags('Usuários e Perfis')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(@Inject(UsersService) private readonly usersService: UsersService) {}

  @Get('directory')
  @ApiOperation({ summary: 'Diretório enxuto de colaboradores ativos para seleção em demandas' })
  async directory() {
    return this.usersService.listDirectory();
  }

  @Get('invites')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Lista links de convite gerados' })
  async listInvites(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.listInvites(user);
  }

  @Post('invites')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Gera link de convite para criação de conta de colaborador' })
  async createInvite(
    @Body() dto: CreateInviteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.createInvite(dto, user);
  }

  @Delete('invites/:id')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Cancela um link de convite' })
  async revokeInvite(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.revokeInvite(id, user);
  }

  @Get()
  @Roles('ADMIN', 'GESTOR', 'AUDITOR')
  @ApiOperation({ summary: 'Lista completa de usuários e perfis' })
  async list() {
    return this.usersService.listAll();
  }

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Cadastra novo usuário corporativo' })
  async create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Atualiza perfil, setor, status ou senha de um usuário' })
  async update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto);
  }

  @Put(':id/departments')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Libera setores adicionais à parte para um usuário' })
  async updateAllowedDepartments(
    @Param('id') id: string,
    @Body() dto: UpdateUserDepartmentsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.setUserAllowedDepartments(id, dto.departmentIds, user);
  }
}

@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
