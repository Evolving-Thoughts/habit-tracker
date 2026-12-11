import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { IdempotencyService } from './idempotency.service';

const HOUR_MS = 3_600_000;

/** Removes keys that ran out once an hour (docs/idempotency.md). */
@Injectable()
export class IdempotencyWorker implements OnModuleInit, OnModuleDestroy {
  private interval?: NodeJS.Timeout;
  private running?: Promise<void>;
  private readonly logger = new Logger('Idempotency');

  constructor(private readonly keys: IdempotencyService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.interval = setInterval(() => void this.tick(), HOUR_MS);
    this.interval.unref();
    void this.tick();
  }

  tick(): Promise<void> {
    this.running ??= this.keys
      .removeExpired()
      .then(() => undefined)
      .catch(() =>
        this.logger.warn(
          'Abgelaufene Schlüssel nicht entfernt; später erneut.',
        ),
      )
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.interval) clearInterval(this.interval);
    await this.running;
  }
}
