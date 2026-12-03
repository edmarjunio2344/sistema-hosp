import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { OriginSurface, UserRole } from '@rdt/shared';
import {
  ALLOW_AUDITOR_POST_KEY,
  AuthenticatedUser,
  IS_PUBLIC_KEY,
  ROLES_KEY,
} from './decorators';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DatabaseService) private readonly db: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token de autenticação ausente ou inválido.');
    }

    const token = authHeader.slice(7).trim();
    const secret =
      process.env.JWT_ACCESS_SECRET ||
      'rdt_dev_access_secret_key_change_in_prod_2026_secure';

    let decoded: jwt.JwtPayload;
    try {
      decoded = jwt.verify(token, secret) as jwt.JwtPayload;
    } catch {
      throw new UnauthorizedException('Sessão expirada ou token inválido.');
    }

    if (decoded.type !== 'access' || !decoded.sub) {
      throw new UnauthorizedException('Tipo de token inválido.');
    }

    const userRes = await this.db.query<{
      id: string;
      email: string;
      name: string;
      role: UserRole;
      department_id: string | null;
      is_active: boolean;
    }>(
      'SELECT id, email, name, role, department_id, is_active FROM users WHERE id = $1 LIMIT 1',
      [decoded.sub],
    );

    if (userRes.rows.length === 0 || !userRes.rows[0].is_active) {
      throw new UnauthorizedException('Usuário inativo ou não encontrado.');
    }

    const row = userRes.rows[0];
    const accessRes = await this.db.query<{ department_id: string }>(
      'SELECT department_id FROM user_department_access WHERE user_id = $1',
      [row.id],
    );
    const deptSet = new Set<string>();
    if (row.department_id) deptSet.add(row.department_id);
    for (const a of accessRes.rows) {
      if (a.department_id) deptSet.add(a.department_id);
    }

    const user: AuthenticatedUser = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      departmentId: row.department_id,
      allowedDepartmentIds: Array.from(deptSet),
    };
    req.user = user;

    // Bloqueio global em profundidade para perfil AUDITOR em verbos mutáveis
    const method = (req.method || 'GET').toUpperCase();
    if (
      user.role === 'AUDITOR' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
    ) {
      const allowAuditor = this.reflector.getAllAndOverride<boolean>(
        ALLOW_AUDITOR_POST_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (!allowAuditor) {
        throw new ForbiddenException(
          'Perfil Auditor possui acesso estritamente somente leitura.',
        );
      }
    }

    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }
    const req = context.switchToHttp().getRequest();
    const user: AuthenticatedUser | undefined = req.user;
    if (!user) {
      throw new UnauthorizedException('Usuário não autenticado.');
    }
    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenException(
        `Acesso negado: requer um dos perfis [${requiredRoles.join(', ')}].`,
      );
    }
    return true;
  }
}

export function extractRequestOriginSurface(req: any): OriginSurface {
  const header = String(req.headers['x-client-surface'] || '').toUpperCase();
  if (header === 'EXTENSION') return 'EXTENSION';
  return 'WEB';
}

export function extractClientIp(req: any): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim().slice(0, 80);
  }
  return String(req.ip || req.socket?.remoteAddress || '127.0.0.1').slice(0, 80);
}
