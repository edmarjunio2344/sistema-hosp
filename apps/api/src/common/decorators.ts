import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { UserRole } from '@rdt/shared';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const ALLOW_AUDITOR_POST_KEY = 'allowAuditorPost';
export const AllowAuditorPost = () => SetMetadata(ALLOW_AUDITOR_POST_KEY, true);

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  departmentId: string | null;
  allowedDepartmentIds?: string[];
}

export function getAllowedDepartmentIds(user: AuthenticatedUser): string[] {
  const set = new Set<string>(user.allowedDepartmentIds || []);
  if (user.departmentId) set.add(user.departmentId);
  return Array.from(set);
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
