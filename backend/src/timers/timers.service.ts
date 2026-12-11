import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { TodoEntity } from '../todos/entities/todo.entity';
import { resumeQuestWork } from '../todos/quest-commands';
import { HabitOccurrenceEntity } from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitSchedulingService } from '../habits/scheduling/habit-scheduling.service';
import { TimerEntity } from './timer.entity';
import { StartTimerDto } from './timer.dto';
import type { FocusBlockRequestDto } from '../focus-blocks/focus-block.dto';
import {
  countedMilliseconds,
  findOpenTimer,
  loggedMilliseconds,
  recordTransition,
  stopTimer,
} from './stopwatch-store';
import {
  refOf,
  startFocusFor,
  type StopwatchTarget,
  type StopwatchTargetRef,
  targetAsStored,
  targetColumns,
  targetUnderLock,
} from './stopwatch-target';
import { Clock } from '../common/clock';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { elapsedAt, MAX_SEGMENT_MS } from './timer-math';
import { startedStopwatch } from './timer-transition';
import { stopwatchCatchUp, type TargetAtHand } from './stopwatch-catch-up';

/** What the catch-up reads of a target: gone, or whether it may carry one. */
const atHand = (target: StopwatchTarget | null): TargetAtHand =>
  target && { eligible: target.refusal === null, title: target.title };

export interface TimerResponse {
  serverNow: string;
  /** The user's one running or paused stopwatch. */
  timer: null | {
    id: string;
    kind: 'todo' | 'occurrence';
    targetId: number;
    title: string;
    state: 'running' | 'paused';
    /** Time worked up to `serverNow`; a client counts on from there. */
    elapsedMilliseconds: number;
    /** Planned minutes of the target, if it has any. */
    targetMinutes: number | null;
    targetReachedAt: string | null;
    /**
     * Start of the stretch running now, short pauses included; null while
     * paused. The hint `micro-break` reads it (docs/hints.md).
     */
    runningSince: string | null;
    /**
     * While running on in a block resumed within the gap: the log of that
     * block, which the running stretch already contains. The Logbuch shows
     * the stretch in its place.
     */
    runningLogId: number | null;
  };
}

@Injectable()
export class TimersService {
  constructor(
    private readonly scheduling: HabitSchedulingService,
    private readonly clock: Clock,
    private readonly unitOfWork: UserUnitOfWork,
  ) {}
  // Same per-user lock for every timer transition, across all devices/app processes.
  private transaction<T>(
    userId: string,
    operation: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    return this.unitOfWork.run(userId, operation);
  }
  private response(timer: TimerEntity | null, now: Date): TimerResponse {
    return {
      serverNow: now.toISOString(),
      timer:
        !timer || timer.state === 'stopped'
          ? null
          : {
              id: timer.id,
              kind: refOf(timer).kind,
              targetId: refOf(timer).id,
              title: timer.title,
              state: timer.state,
              elapsedMilliseconds: elapsedAt(timer, now),
              targetMinutes: timer.targetMinutes,
              targetReachedAt: timer.targetReachedAt?.toISOString() ?? null,
              runningSince: timer.segmentStartedAt?.toISOString() ?? null,
              runningLogId: timer.state === 'running' ? timer.workLogId : null,
            },
    };
  }
  /**
   * The target a stopwatch is to start or go on with, read under the lock
   * (`targetUnderLock`): 404 when the user has none, 409 when it may not
   * carry a stopwatch now (`stopwatchRefusal`).
   */
  private async eligibleTarget(
    manager: EntityManager,
    userId: string,
    ref: StopwatchTargetRef,
    now: Date,
  ): Promise<StopwatchTarget> {
    const target = await this.underLock(manager, userId, ref, now);
    const quest = ref.kind === 'todo';
    if (!target)
      throw new NotFoundException(
        quest ? 'Quest nicht gefunden.' : 'Daily-Ausführung nicht gefunden.',
      );
    if (target.refusal !== null)
      throw new ConflictException(
        quest
          ? 'Erledigte Quests zuerst wieder öffnen.'
          : 'Keine offene fällige Daily-Ausführung.',
      );
    return target;
  }
  private underLock(
    manager: EntityManager,
    userId: string,
    ref: StopwatchTargetRef,
    now: Date,
  ): Promise<StopwatchTarget | null> {
    return targetUnderLock(manager, userId, ref, now, (...args) =>
      this.scheduling.openRun(...args),
    );
  }
  /**
   * Brings a stored stopwatch up to `now` under the user lock: decides with
   * `stopwatchCatchUp` on the target as it is now and stores the outcome.
   */
  private async reconcile(
    manager: EntityManager,
    userId: string,
    timer: TimerEntity | null,
    now: Date,
  ): Promise<TimerEntity | null> {
    if (!timer || timer.state === 'stopped') return timer;
    const target = await this.underLock(manager, userId, refOf(timer), now);
    const decision = stopwatchCatchUp(timer, atHand(target), now);
    if (decision.outcome === 'keep') return timer;
    if (decision.outcome === 'stop')
      // Reading the target may have released this timer in the meantime.
      return stopTimer(
        manager,
        await manager.findOneByOrFail(TimerEntity, { id: timer.id }),
        now,
      );
    if (decision.title !== undefined) timer.title = decision.title;
    if (decision.reachedAt)
      await recordTransition(
        manager,
        timer,
        { type: 'reach' },
        decision.reachedAt,
      );
    if (decision.cutAt)
      await recordTransition(manager, timer, { type: 'pause' }, decision.cutAt);
    return manager.save(timer);
  }
  /**
   * The push worker looked at this stopwatch's reached Soll and does not
   * look again. Caller holds the user lock and passes the row as it is now.
   */
  async markPushHandled(
    manager: EntityManager,
    timer: TimerEntity,
    now: Date,
  ): Promise<void> {
    await recordTransition(manager, timer, { type: 'markPushHandled' }, now);
    await manager.save(TimerEntity, timer);
  }
  // Internal worker/receipt hook. Caller MUST hold the same user write lock as timer transitions.
  async notificationTimer(
    manager: EntityManager,
    userId: string,
    id: string,
    now: Date,
  ): Promise<TimerEntity | null> {
    const current = await findOpenTimer(manager, userId);
    if (current?.id !== id) return null;
    return this.reconcile(manager, userId, current, now);
  }
  /**
   * This stopwatch started or resumed running, from wherever: a
   * Fokus-Sperre starts with it when the rule calls for one
   * (`startFocusFor`). `request` carries Soft or Locked as picked in the
   * Fokus-Modus; without it the default from Einstellungen applies.
   */
  private async startFocus(
    manager: EntityManager,
    timer: TimerEntity,
    target: StopwatchTarget,
    request: FocusBlockRequestDto | undefined,
    now: Date,
  ): Promise<void> {
    if (timer.state !== 'running') return;
    await startFocusFor(
      manager,
      timer,
      target.focusBlock,
      { mode: request?.mode },
      now,
    );
  }
  /** A quest worked on again leaves the board's "Geblockt" (`resumeQuestWork`). */
  private async workResumed(
    manager: EntityManager,
    target: StopwatchTarget,
  ): Promise<void> {
    if (target.todo) await resumeQuestWork(manager, target.todo);
  }
  /**
   * The stopwatch as of now. Polled every few seconds, so it reads without
   * the user lock: when `stopwatchCatchUp` finds nothing to store, the
   * stored stopwatch is the answer. Otherwise it is read and decided again
   * under the lock, and the outcome stored there.
   */
  async current(userId: string): Promise<TimerResponse> {
    const asStored = await this.unitOfWork.read(async (manager) => {
      const timer = await findOpenTimer(manager, userId);
      // After the snapshot, as after the lock: nothing it shows lies ahead.
      const now = this.clock.now();
      if (!timer) return this.response(null, now);
      const target = await targetAsStored(manager, userId, refOf(timer), now);
      return stopwatchCatchUp(timer, atHand(target), now).outcome === 'keep'
        ? this.response(timer, now)
        : null;
    });
    if (asStored) return asStored;
    return this.transaction(userId, async (manager) => {
      const timer = await findOpenTimer(manager, userId);
      const now = this.clock.now();
      return this.response(
        await this.reconcile(manager, userId, timer, now),
        now,
      );
    });
  }
  private async persistDuration(
    manager: EntityManager,
    target: StopwatchTarget,
    minutes: number,
  ): Promise<void> {
    // Only the concrete run, never the Habit's default.
    await manager.update(
      target.ref.kind === 'todo' ? TodoEntity : HabitOccurrenceEntity,
      { id: target.ref.id },
      { plannedDurationMinutes: minutes },
    );
  }
  async start(userId: string, dto: StartTimerDto): Promise<TimerResponse> {
    return this.transaction(userId, async (manager) => {
      let now = this.clock.now();
      const active = await this.reconcile(
        manager,
        userId,
        await findOpenTimer(manager, userId),
        now,
      );
      const ref: StopwatchTargetRef = { kind: dto.kind, id: dto.targetId };
      const target = await this.eligibleTarget(manager, userId, ref, now);
      await this.workResumed(manager, target);
      if (active && active.state !== 'stopped') {
        const current = refOf(active);
        const same = current.kind === ref.kind && current.id === ref.id;
        if (same && !dto.replaceTimerId) {
          await this.startFocus(manager, active, target, dto.focusBlock, now);
          return this.response(active, now);
        }
        if (dto.replaceTimerId !== active.id)
          throw new ConflictException({
            message: 'Eine andere Stoppuhr läuft bereits.',
            code: 'ACTIVE_TIMER_EXISTS',
          });
        await stopTimer(manager, active, now);
      }
      const columns = targetColumns(ref);
      // A target worked on before counts on from what is logged for it.
      const logged = await loggedMilliseconds(manager, userId, columns);
      // The stretch starts only after every lock is held.
      now = this.clock.now();
      const timer = manager.create(TimerEntity, {
        userId,
        todoId: columns.todoId ?? null,
        occurrenceId: columns.occurrenceId ?? null,
        title: target.title,
        ...startedStopwatch(
          logged,
          dto.targetMinutes !== undefined
            ? Math.ceil(logged / 60_000) + dto.targetMinutes
            : target.plannedMinutes,
          now,
        ),
      });
      const saved = await manager.save(TimerEntity, timer);
      await this.startFocus(manager, saved, target, dto.focusBlock, now);
      return this.response(saved, now);
    });
  }
  async action(
    userId: string,
    id: string,
    action: 'pause' | 'resume' | 'stop',
    focusBlock?: FocusBlockRequestDto,
  ): Promise<TimerResponse> {
    return this.transaction(userId, async (manager) => {
      const stored = await manager.findOneBy(TimerEntity, { id, userId });
      if (!stored) throw new NotFoundException('Stoppuhr nicht gefunden.');
      const now = this.clock.now();
      if (action === 'stop') {
        // Stopping what another device already stopped changes nothing.
        if (stored.state !== 'stopped') await stopTimer(manager, stored, now);
        return this.response(
          await this.reconcile(
            manager,
            userId,
            await findOpenTimer(manager, userId),
            now,
          ),
          now,
        );
      }
      const timer = await this.active(manager, userId, stored, now);
      if (action === 'pause' && timer.state === 'running')
        await recordTransition(manager, timer, { type: 'pause' }, now);
      else if (action === 'resume' && timer.state === 'paused')
        await recordTransition(manager, timer, { type: 'resume' }, now);
      const saved = await manager.save(timer);
      if (action === 'resume') {
        const target = await this.eligibleTarget(
          manager,
          userId,
          refOf(saved),
          now,
        );
        await this.workResumed(manager, target);
        await this.startFocus(manager, saved, target, focusBlock, now);
      }
      return this.response(saved, now);
    });
  }
  /**
   * Changes the planned minutes of the stopwatch's target. The time already
   * worked stays; only the moment the target is reached moves.
   */
  async setTarget(
    userId: string,
    id: string,
    minutes: number,
  ): Promise<TimerResponse> {
    return this.transaction(userId, async (manager) => {
      const stored = await manager.findOneBy(TimerEntity, { id, userId });
      if (!stored) throw new NotFoundException('Stoppuhr nicht gefunden.');
      const now = this.clock.now();
      const timer = await this.active(manager, userId, stored, now);
      await this.persistDuration(
        manager,
        await this.eligibleTarget(manager, userId, refOf(timer), now),
        minutes,
      );
      await recordTransition(
        manager,
        timer,
        { type: 'changeTarget', minutes },
        now,
      );
      return this.response(await manager.save(timer), now);
    });
  }
  /**
   * Moves the start of the running stretch, dragged in the Logbuch: never
   * into the future and never further back than a stretch may run
   * (`MAX_SEGMENT_MS`). The stopwatch then shows the time from there; what
   * the stretch now shares with an earlier log of the target counts once.
   */
  async moveStart(
    userId: string,
    id: string,
    startedAt: Date,
  ): Promise<TimerResponse> {
    return this.transaction(userId, async (manager) => {
      const stored = await manager.findOneBy(TimerEntity, { id, userId });
      if (!stored) throw new NotFoundException('Stoppuhr nicht gefunden.');
      const now = this.clock.now();
      const timer = await this.active(manager, userId, stored, now);
      if (timer.state !== 'running' || !timer.segmentStartedAt)
        throw new ConflictException('Die Stoppuhr läuft gerade nicht.');
      if (startedAt >= now)
        throw new BadRequestException(
          'Der Start darf nicht in der Zukunft liegen.',
        );
      if (now.getTime() - startedAt.getTime() >= MAX_SEGMENT_MS)
        throw new BadRequestException(
          'Ein Abschnitt der Stoppuhr reicht höchstens 12 Stunden zurück.',
        );
      const without = timer.workLogId ?? undefined;
      const before = await countedMilliseconds(manager, timer, now, {
        without,
      });
      const after = await countedMilliseconds(manager, timer, now, {
        without,
        instead: startedAt,
      });
      await recordTransition(
        manager,
        timer,
        { type: 'moveStart', startedAt, coveredDelta: after - before },
        now,
      );
      return this.response(await manager.save(timer), now);
    });
  }
  private async active(
    manager: EntityManager,
    userId: string,
    stored: TimerEntity,
    now: Date,
  ): Promise<TimerEntity> {
    const timer = await this.reconcile(manager, userId, stored, now);
    if (!timer || timer.state === 'stopped')
      throw new ConflictException('Die Stoppuhr läuft nicht mehr.');
    return timer;
  }
}
