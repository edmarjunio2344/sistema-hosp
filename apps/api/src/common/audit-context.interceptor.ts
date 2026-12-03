import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { auditContextStorage, RequestAuditContext } from './audit-context';
import { AuthenticatedUser } from './decorators';
import { extractClientIp, extractRequestOriginSurface } from './guards';

@Injectable()
export class AuditContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const user: AuthenticatedUser | undefined = req.user;

    const ctx: RequestAuditContext = {
      actorId: user?.id ?? null,
      actorEmail: user?.email ?? 'anonymous@externo',
      actorRole: user?.role ?? 'ANONYMOUS',
      ipAddress: extractClientIp(req),
      userAgent: String(req.headers['user-agent'] || 'unknown').slice(0, 500),
      originSurface: extractRequestOriginSurface(req),
    };

    return new Observable((subscriber) => {
      auditContextStorage.run(ctx, () => {
        next.handle().subscribe(subscriber);
      });
    });
  }
}
