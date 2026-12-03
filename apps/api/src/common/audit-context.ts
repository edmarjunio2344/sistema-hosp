import { AsyncLocalStorage } from 'node:async_hooks';
import { OriginSurface, UserRole } from '@rdt/shared';

export interface RequestAuditContext {
  actorId: string | null;
  actorEmail: string;
  actorRole: UserRole | 'SYSTEM' | 'ANONYMOUS';
  ipAddress: string;
  userAgent: string;
  originSurface: OriginSurface;
}

export const auditContextStorage = new AsyncLocalStorage<RequestAuditContext>();

export function getCurrentAuditContext(): RequestAuditContext {
  return (
    auditContextStorage.getStore() ?? {
      actorId: null,
      actorEmail: 'system@interno.local',
      actorRole: 'SYSTEM',
      ipAddress: '127.0.0.1',
      userAgent: 'internal-system-process',
      originSurface: 'SYSTEM',
    }
  );
}
