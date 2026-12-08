import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, tap } from 'rxjs';
import type { AuthRequest } from '../auth/auth.guard';
import { LiveService } from './live.service';
import { WAKES_NOW } from './wakes-now.decorator';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** At most this much of a client's id is passed on; it is only an echo. */
const ORIGIN_LENGTH = 64;

/**
 * Every write that succeeded tells the person's other open apps, whatever
 * it changed: a quest, a daily, the stopwatch, a setting. A failed write
 * changed nothing and says nothing.
 */
@Injectable()
export class LiveInterceptor implements NestInterceptor {
  constructor(
    private readonly live: LiveService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<AuthRequest>();
    if (READS.has(req.method)) return next.handle();
    const now = this.reflector.get<boolean>(WAKES_NOW, context.getHandler());
    return next.handle().pipe(
      tap(() => {
        const userId = req.authUser?.id;
        if (!userId) return;
        const origin = req.headers['x-client-id'];
        this.live.notify(
          userId,
          typeof origin === 'string' ? origin.slice(0, ORIGIN_LENGTH) : null,
          now ? 'now' : 'soon',
        );
      }),
    );
  }
}
