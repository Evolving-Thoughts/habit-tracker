import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import {
  catchError,
  defer,
  from,
  mergeMap,
  Observable,
  of,
  throwError,
} from 'rxjs';
import type { AuthRequest } from '../auth/auth.guard';
import { fingerprintOf, IdempotencyService } from './idempotency.service';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const IDEMPOTENCY_HEADER = 'idempotency-key';
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

/**
 * A signed-in write with an `Idempotency-Key` runs once per person and key
 * (docs/idempotency.md): a repeat gets the first answer; a failed try frees
 * the key for the next. Without the header a write runs as before.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Idempotency');

  constructor(private readonly keys: IdempotencyService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const header = req.headers[IDEMPOTENCY_HEADER];
    const userId = req.authUser?.id;
    if (READS.has(req.method) || header === undefined || !userId)
      return next.handle();
    if (typeof header !== 'string' || !KEY_PATTERN.test(header))
      throw new BadRequestException('Ungültiger Idempotency-Key.');
    const key = header;
    const fingerprint = fingerprintOf(req.method, req.originalUrl, req.body);
    return defer(() => this.keys.claim(userId, key, fingerprint)).pipe(
      mergeMap((claim) =>
        claim.kind === 'replay'
          ? of(claim.answer.body)
          : next.handle().pipe(
              mergeMap((body) => from(this.keep(userId, key, body))),
              catchError((error: unknown) =>
                from(this.free(userId, key)).pipe(
                  mergeMap(() => throwError(() => error)),
                ),
              ),
            ),
      ),
    );
  }

  /** The write is done; a failure to store its answer must not undo it. */
  private async keep(userId: string, key: string, body: unknown) {
    try {
      await this.keys.complete(userId, key, body);
    } catch {
      this.logger.warn('Antwort zu einem Schlüssel nicht gespeichert.');
    }
    return body;
  }

  private async free(userId: string, key: string): Promise<void> {
    try {
      await this.keys.release(userId, key);
    } catch {
      this.logger.warn('Schlüssel nach Fehler nicht freigegeben.');
    }
  }
}
