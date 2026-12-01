import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PushService } from './push.service';
@Injectable()
export class PushWorker implements OnModuleInit, OnModuleDestroy {
  private interval?: NodeJS.Timeout;
  private running?: Promise<void>;
  private readonly logger = new Logger('TimerPush');
  constructor(private readonly push: PushService) {}
  onModuleInit(): void {
    const enabled =
      process.env.PUSH_WORKER_ENABLED ??
      (process.env.NODE_ENV === 'test' ? 'false' : 'true');
    if (enabled !== 'true' || !this.push.config().configured) return;
    this.interval = setInterval(() => {
      void this.tick();
    }, 1000);
    this.interval.unref();
    void this.tick();
  }
  tick(): Promise<void> {
    this.running ??= this.process().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }
  /**
   * Each task on its own: one that fails (a lost connection, a bad row)
   * leaves the other kinds and the sending to run in the same pass.
   */
  private async process(): Promise<void> {
    const tasks: [string, () => Promise<void>][] = [
      ['timer', () => this.push.enqueueDue()],
      ['day-best', () => this.push.enqueueDayBestReminders()],
      ['challenge', () => this.push.enqueueChallengeReminders()],
      ['send', () => this.push.sendPending()],
    ];
    for (const [name, task] of tasks)
      try {
        await task();
      } catch {
        this.logger.warn(
          `Push-Verarbeitung (${name}) fehlgeschlagen; wird erneut geprüft.`,
        );
      }
  }
  async onModuleDestroy(): Promise<void> {
    if (this.interval) clearInterval(this.interval);
    await this.running;
  }
}
