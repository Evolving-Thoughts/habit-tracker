import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, MoreThan, Repository } from 'typeorm';
import { SessionEntity } from '../auth/auth.entities';
import { tokenHash } from '../auth/auth.crypto';
import { Clock } from '../common/clock';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { FcmTransport } from './fcm.transport';
import { WakeTokenEntity } from './wake.entity';

/** Several writes in a row (a drag, a quick add) wake a phone once. */
export const WAKE_DEBOUNCE_MS = 2_000;

/**
 * `soon`: after the debounce, together with what follows. `now`: at once,
 * for what the phone shows right away (the stopwatch); whatever was
 * already waiting goes out with it.
 */
export type WakeWhen = 'soon' | 'now';

/**
 * A person's changes waiting to wake their phones: which apps made them
 * (`null` for the server itself, a calendar sync). Absent: nothing waits.
 */
type Pending = {
  timer: ReturnType<typeof setTimeout>;
  origins: Set<string | null>;
};

/**
 * Wakes a person's phones when their data changed elsewhere
 * (docs/phone-wake.md), so the stopwatch notification, the widgets and the
 * reminders catch up while the app is closed. A wake-up carries nothing
 * but "changed": the phone asks the server with its own session. Each
 * person's wake-ups are sent on their own and each phone's on its own, so
 * one dead token or one failing person stops no one else.
 */
@Injectable()
export class WakeService implements OnModuleDestroy {
  private readonly logger = new Logger(WakeService.name);
  private readonly pending = new Map<string, Pending>();

  constructor(
    @InjectRepository(WakeTokenEntity)
    private readonly tokens: Repository<WakeTokenEntity>,
    private readonly transport: FcmTransport,
    private readonly unitOfWork: UserUnitOfWork,
    private readonly clock: Clock,
  ) {}

  get configured(): boolean {
    return this.transport.configured;
  }

  /**
   * This phone wants wake-ups for the person signed in with this session.
   * A token another person still holds with a live session is theirs; one
   * whose session ended moves over (a phone that changed accounts).
   */
  async register(
    userId: string,
    sessionHash: string,
    token: string,
    clientId: string | null,
  ): Promise<void> {
    if (!this.transport.configured) return;
    await this.locked(userId, async (manager) => {
      const now = this.clock.now();
      const session = await manager.findOneBy(SessionEntity, {
        userId,
        hash: sessionHash,
        expiresAt: MoreThan(now),
      });
      if (!session) throw new UnauthorizedException('Bitte erneut anmelden.');
      const hash = tokenHash(token);
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`wake:${hash}`],
      );
      const row = await manager.findOneBy(WakeTokenEntity, { tokenHash: hash });
      if (row && row.userId !== userId) {
        const live = await manager.findOneBy(SessionEntity, {
          hash: row.sessionHash,
          userId: row.userId,
          expiresAt: MoreThan(now),
        });
        if (live)
          throw new ConflictException(
            'Dieses Handy ist noch mit einem anderen Konto angemeldet.',
          );
      }
      if (row) await manager.delete(WakeTokenEntity, { id: row.id });
      await manager.insert(WakeTokenEntity, {
        userId,
        sessionHash,
        tokenHash: hash,
        token,
        clientId,
      });
    });
  }

  /** Something of this person changed; `origin` is the app that did it. */
  changed(
    userId: string,
    origin: string | null,
    when: WakeWhen = 'soon',
  ): void {
    if (!this.transport.configured) return;
    const waiting = this.pending.get(userId);
    if (when === 'now') {
      const origins = new Set(waiting?.origins);
      origins.add(origin);
      if (waiting) clearTimeout(waiting.timer);
      this.pending.delete(userId);
      void this.wake(userId, origins);
      return;
    }
    if (waiting) {
      waiting.origins.add(origin);
      return;
    }
    const timer = setTimeout(() => {
      const due = this.pending.get(userId);
      this.pending.delete(userId);
      if (due) void this.wake(userId, due.origins);
    }, WAKE_DEBOUNCE_MS);
    timer.unref();
    this.pending.set(userId, { timer, origins: new Set([origin]) });
  }

  onModuleDestroy(): void {
    for (const { timer } of this.pending.values()) clearTimeout(timer);
    this.pending.clear();
  }

  /** Never throws: a failed wake-up leaves the phone to its own pass. */
  private async wake(userId: string, origins: Set<string | null>) {
    let rows: WakeTokenEntity[];
    try {
      rows = await this.tokens
        .createQueryBuilder('w')
        .addSelect('w.token')
        .innerJoin('w.session', 's')
        .where('w.userId = :userId', { userId })
        .andWhere('s.userId = :userId', { userId })
        .andWhere('s.expiresAt > :now', { now: this.clock.now() })
        .getMany();
    } catch {
      this.logger.warn('Could not read the phones to wake.');
      return;
    }
    await Promise.all(
      rows
        .filter((row) => !madeOnlyThere(row, origins))
        .map(async (row) => {
          const result = await this.transport.send(row.token);
          if (result !== 'gone') return;
          await this.tokens.delete({ id: row.id, userId }).catch(() => {
            this.logger.warn('Could not forget a dead wake token.');
          });
        }),
    );
  }

  private locked<T>(
    userId: string,
    operation: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    return this.unitOfWork.run(userId, operation).catch((error: unknown) => {
      if (error instanceof HttpException) throw error;
      // SQL errors can carry the token: never pass the original on.
      throw new ServiceUnavailableException('Gerät momentan nicht erreichbar.');
    });
  }
}

/** The phone made every one of these changes itself: it already knows. */
function madeOnlyThere(
  row: WakeTokenEntity,
  origins: Set<string | null>,
): boolean {
  return (
    row.clientId !== null && origins.size === 1 && origins.has(row.clientId)
  );
}
