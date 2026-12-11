import {
  ConflictException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, IsNull } from 'typeorm';
import { Clock } from '../common/clock';
import { IdempotencyKeyEntity, type StoredAnswer } from './idempotency.entity';

/** How long a key answers again: longer than any train tunnel. */
export const KEY_LIFETIME_MS = 24 * 60 * 60 * 1000;
/** How long a repeat waits for the first try of its key to finish. */
export const WAIT_FOR_FIRST_MS = 5000;
const POLL_MS = 100;

export const KEY_REUSED = 'IDEMPOTENCY_KEY_REUSED';
export const KEY_IN_PROGRESS = 'IDEMPOTENCY_IN_PROGRESS';

/** Run the write (the key is now reserved), or answer as the first time. */
export type Claim = { kind: 'run' } | { kind: 'replay'; answer: StoredAnswer };

/** One write's identity: method, path with query and body. */
export function fingerprintOf(
  method: string,
  path: string,
  body: unknown,
): string {
  return createHash('sha256')
    .update(JSON.stringify([method.toUpperCase(), path, body ?? null]))
    .digest('hex');
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * The keys of writes (docs/idempotency.md). Every query names the person,
 * so one person's key never reaches, answers or blocks another's write.
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger('Idempotency');

  constructor(
    private readonly db: DataSource,
    private readonly clock: Clock,
  ) {}

  private expiredBefore(): Date {
    return new Date(this.clock.now().getTime() - KEY_LIFETIME_MS);
  }

  /**
   * Reserves the key for this write, or waits for the first try of it: its
   * answer comes back as it was; a first try that failed frees the key, and
   * this one runs. The same key for a different write is refused.
   */
  async claim(
    userId: string,
    key: string,
    fingerprint: string,
    waitMs = WAIT_FOR_FIRST_MS,
  ): Promise<Claim> {
    const giveUpAt = Date.now() + waitMs;
    for (;;) {
      if (await this.reserve(userId, key, fingerprint)) return { kind: 'run' };
      const held = await this.db
        .getRepository(IdempotencyKeyEntity)
        .findOneBy({ userId, key });
      if (held) {
        if (held.fingerprint !== fingerprint)
          throw new UnprocessableEntityException({
            message:
              'Diese Änderung wurde mit dem Schlüssel einer anderen Änderung gesendet. Lade die Seite neu und versuch es noch einmal.',
            code: KEY_REUSED,
          });
        if (held.answer) return { kind: 'replay', answer: held.answer };
      }
      if (Date.now() >= giveUpAt)
        throw new ConflictException({
          message:
            'Diese Änderung wird gerade noch gespeichert. Ob sie angekommen ist, zeigt ein Neuladen gleich.',
          code: KEY_IN_PROGRESS,
        });
      await sleep(POLL_MS);
    }
  }

  /** Takes the key if it is free or ran out; true if this write has it now. */
  private async reserve(
    userId: string,
    key: string,
    fingerprint: string,
  ): Promise<boolean> {
    const rows: unknown[] = await this.db.query(
      `WITH taken AS (
         INSERT INTO "idempotency_keys" ("userId", "key", "fingerprint", "answer", "createdAt")
         VALUES ($1, $2, $3, NULL, $4)
         ON CONFLICT ("userId", "key") DO UPDATE
           SET "fingerprint" = EXCLUDED."fingerprint",
               "answer" = NULL,
               "createdAt" = EXCLUDED."createdAt"
           WHERE "idempotency_keys"."createdAt" < $5
         RETURNING 1
       )
       SELECT * FROM taken`,
      [userId, key, fingerprint, this.clock.now(), this.expiredBefore()],
    );
    return rows.length > 0;
  }

  /** The write succeeded: its answer is what the key gives from now on. */
  async complete(userId: string, key: string, body: unknown): Promise<void> {
    const answer: StoredAnswer = body === undefined ? {} : { body };
    await this.db.query(
      `UPDATE "idempotency_keys" SET "answer" = $3::jsonb
       WHERE "userId" = $1 AND "key" = $2`,
      [userId, key, JSON.stringify(answer)],
    );
  }

  /** The write failed and changed nothing: the key may run again. */
  async release(userId: string, key: string): Promise<void> {
    await this.db
      .getRepository(IdempotencyKeyEntity)
      .delete({ userId, key, answer: IsNull() });
  }

  /**
   * Removes keys that ran out, person by person: a failure for one leaves
   * the others to go. Returns how many people's keys could not be removed.
   */
  async removeExpired(): Promise<number> {
    const before = this.expiredBefore();
    const owners: { userId: string }[] = await this.db
      .getRepository(IdempotencyKeyEntity)
      .createQueryBuilder('entry')
      .select('DISTINCT "entry"."userId"', 'userId')
      .where('"entry"."createdAt" < :before', { before })
      .getRawMany();
    let failed = 0;
    for (const { userId } of owners)
      try {
        await this.db
          .getRepository(IdempotencyKeyEntity)
          .createQueryBuilder()
          .delete()
          .where('"userId" = :userId AND "createdAt" < :before', {
            userId,
            before,
          })
          .execute();
      } catch {
        failed += 1;
        this.logger.warn('Abgelaufene Schlüssel einer Person blieben stehen.');
      }
    return failed;
  }
}
