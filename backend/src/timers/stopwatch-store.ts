import { EntityManager, In } from 'typeorm';
import { WorkLogEntity } from '../work-logs/work-log.entity';
import { coveredMilliseconds } from '../work-logs/work-time';
import { TimerEntity } from './timer.entity';
import { StopwatchEvent, StopwatchState, transition } from './timer-transition';
import { focusBlockFollowsStopwatch } from '../focus-blocks/focus-block-store';

/*
 * The stopwatch rows: the user's open stopwatch, the adapter that stores a
 * stopwatch event with its Logbuch writes (the rules are in
 * `timer-transition.ts`) and the stopwatch that ends for good. No Nest dependencies, so the Fokus-Sperre,
 * the nudges and the stopwatch target (`stopwatch-target.ts`) can use it.
 */

/** The user's one running or paused stopwatch, or null. */
export function findOpenTimer(
  manager: EntityManager,
  userId: string,
): Promise<TimerEntity | null> {
  return manager.findOne(TimerEntity, {
    where: { userId, state: In(['running', 'paused']) },
  });
}

/** The target columns a stopwatch row is attached by. */
export type TargetColumns =
  | { todoId: number; occurrenceId?: undefined }
  | { occurrenceId: number; todoId?: undefined };

/**
 * Runs one stopwatch event through `transition` (`timer-transition.ts`):
 * loads what it needs, writes its log operations and puts the next state,
 * the Soll's bookkeeping included, on the timer; the caller saves the
 * timer. The block's log is read locked, so a correction or deletion of it
 * either happened before or waits until this transaction ends. A pause or
 * stop also ends the Fokus-Sperre that ends with it
 * (`focusBlockFollowsStopwatch`); a start or resume starts one in
 * `TimersService`, which knows the quest or daily.
 */
export async function recordTransition(
  manager: EntityManager,
  timer: TimerEntity,
  event: StopwatchEvent,
  at: Date,
): Promise<void> {
  const closes = event.type === 'pause' || event.type === 'stop';
  const { state, logOps } = transition(
    stopwatchState(timer),
    closes
      ? {
          type: event.type,
          blockLog:
            timer.workLogId !== null && timer.segmentStartedAt
              ? await manager.findOne(WorkLogEntity, {
                  select: { id: true, startedAt: true },
                  where: { id: timer.workLogId, userId: timer.userId },
                  lock: { mode: 'pessimistic_write' },
                })
              : null,
        }
      : event,
    at,
  );
  for (const operation of logOps) {
    if (operation.type === 'extend') {
      await manager.update(
        WorkLogEntity,
        { id: operation.id, userId: timer.userId },
        { endedAt: operation.endedAt },
      );
      continue;
    }
    const { identifiers } = await manager.insert(WorkLogEntity, {
      userId: timer.userId,
      todoId: timer.todoId,
      occurrenceId: timer.occurrenceId,
      title: timer.title,
      startedAt: operation.startedAt,
      endedAt: operation.endedAt,
      source: 'timer',
    });
    if (operation.isBlockLog)
      state.workLogId = (identifiers[0] as { id: number }).id;
  }
  Object.assign(timer, state);
  if (closes)
    await focusBlockFollowsStopwatch(manager, timer.userId, event.type, at);
}

function stopwatchState(timer: TimerEntity): StopwatchState {
  return {
    state: timer.state,
    elapsedMilliseconds: timer.elapsedMilliseconds,
    idleMilliseconds: timer.idleMilliseconds ?? 0,
    segmentStartedAt: timer.segmentStartedAt,
    blockStartedAt: timer.blockStartedAt,
    pausedAt: timer.pausedAt,
    workLogId: timer.workLogId,
    targetMinutes: timer.targetMinutes,
    targetReachesAt: timer.targetReachesAt,
    targetReachedAt: timer.targetReachedAt,
    pushHandledAt: timer.pushHandledAt,
  };
}

/**
 * The time already logged for a target, overlaps counted once: where a new
 * stopwatch on it starts counting.
 */
export async function loggedMilliseconds(
  manager: EntityManager,
  userId: string,
  target: TargetColumns,
): Promise<number> {
  const logs = await manager.find(WorkLogEntity, {
    select: { startedAt: true, endedAt: true },
    where: { userId, ...target },
  });
  return coveredMilliseconds(logs);
}

/**
 * Ends a stopwatch for good: its work stays on record, its row stops
 * counting, and a Fokus-Sperre bound to it ends with it.
 */
export async function stopTimer(
  manager: EntityManager,
  timer: TimerEntity,
  at: Date,
): Promise<TimerEntity> {
  await recordTransition(manager, timer, { type: 'stop' }, at);
  return manager.save(TimerEntity, timer);
}

/** Timers (any state) that belong to these todos, for previews of destructive changes. */
export function timersOfTodos(
  manager: EntityManager,
  userId: string,
  todoIds: number[],
): Promise<TimerEntity[]> {
  if (!todoIds.length) return Promise.resolve([]);
  return manager
    .getRepository(TimerEntity)
    .createQueryBuilder('timer')
    .where('"timer"."userId" = :userId', { userId })
    .andWhere('"timer"."todoId" = ANY(:todoIds)', { todoIds })
    .orderBy('"timer"."id"', 'ASC')
    .getMany();
}
