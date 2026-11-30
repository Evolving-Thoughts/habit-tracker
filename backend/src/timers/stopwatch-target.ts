import { NotFoundException } from '@nestjs/common';
import { Brackets, EntityManager } from 'typeorm';
import type {
  FocusBlockMode,
  FocusBlockOverride,
} from '../focus-blocks/focus-block-rules';
import { startFocusBlock } from '../focus-blocks/focus-block-store';
import { elapsedAt } from './timer-math';
import {
  effectiveDuration,
  HabitOccurrenceEntity,
} from '../habit-occurrences/entities/habit-occurrence.entity';
import { ownedOccurrences } from '../habit-occurrences/owned-occurrences';
import type { HabitEntity } from '../habits/entities/habit.entity';
import type { HabitScheduleVersionEntity } from '../habits/entities/habit-schedule-version.entity';
import {
  runRefusal,
  type RunRefusal,
} from '../habits/scheduling/run-actionability';
import { TodoEntity } from '../todos/entities/todo.entity';
import { stopTimer, type TargetColumns } from './stopwatch-store';
import { TimerEntity } from './timer.entity';

/*
 * The stopwatch target: what a stopwatch is attached to (a quest or a
 * Daily's run) and whether it may run on it now, one decision for the
 * locked and the lock-free read alike (`stopwatchRefusal`). A command that
 * makes a target ineligible tells the timers through one entry point
 * (`targetsBecameIneligible`) instead of touching timer rows. Plain
 * functions without Nest, so the quest and habit commands can call it
 * while the timers module imports theirs.
 */

/** A quest or a run, as the API names a stopwatch's target. */
export type StopwatchTargetRef = { kind: 'todo' | 'occurrence'; id: number };

/** The target of a stored stopwatch. */
export function refOf(timer: {
  todoId: number | null;
  occurrenceId: number | null;
}): StopwatchTargetRef {
  return timer.todoId !== null
    ? { kind: 'todo', id: timer.todoId }
    : { kind: 'occurrence', id: timer.occurrenceId! };
}

/** The columns a stopwatch row of this target carries. */
export function targetColumns(ref: StopwatchTargetRef): TargetColumns {
  return ref.kind === 'todo' ? { todoId: ref.id } : { occurrenceId: ref.id };
}

/** What the eligibility decision reads: plain rows, no database. */
export type StopwatchSubject =
  | { kind: 'todo'; todo: Pick<TodoEntity, 'completed'> }
  | {
      kind: 'occurrence';
      run: HabitOccurrenceEntity;
      habit: Pick<HabitEntity, 'isActive'>;
      version: HabitScheduleVersionEntity | undefined;
    };

/** Why a target may not carry a stopwatch now. */
export type StopwatchRefusal = 'completed' | RunRefusal;

/**
 * May this target carry a stopwatch now? A quest while it is open; a run
 * while `runRefusal` allows acting on it. Null when it may.
 */
export function stopwatchRefusal(
  subject: Extract<StopwatchSubject, { kind: 'todo' }>,
): StopwatchRefusal | null;
export function stopwatchRefusal(
  subject: StopwatchSubject,
  now: Date,
): StopwatchRefusal | null;
export function stopwatchRefusal(
  subject: StopwatchSubject,
  now?: Date,
): StopwatchRefusal | null {
  if (subject.kind === 'todo')
    return subject.todo.completed ? 'completed' : null;
  return runRefusal({ ...subject, now: now! });
}

/** A target as read, with the one decision and what a stopwatch takes from it. */
export type StopwatchTarget = {
  ref: StopwatchTargetRef;
  title: string;
  focusBlock: FocusBlockOverride;
  /** Its planned minutes: the quest's, or the run's own else its Daily's. */
  plannedMinutes: number | null;
  refusal: StopwatchRefusal | null;
  /** The quest itself, when the target is one. */
  todo: TodoEntity | null;
};

function targetOf(
  subject:
    | { kind: 'todo'; todo: TodoEntity }
    | {
        kind: 'occurrence';
        run: HabitOccurrenceEntity;
        habit: HabitEntity;
        version: HabitScheduleVersionEntity | undefined;
      },
  now: Date,
): StopwatchTarget {
  const refusal = stopwatchRefusal(subject, now);
  if (subject.kind === 'todo') {
    const { todo } = subject;
    return {
      ref: { kind: 'todo', id: todo.id },
      title: todo.title,
      focusBlock: todo.focusBlock ?? 'default',
      plannedMinutes: todo.plannedDurationMinutes,
      refusal,
      todo,
    };
  }
  const { run, habit } = subject;
  return {
    ref: { kind: 'occurrence', id: run.id },
    title: habit.title,
    focusBlock: habit.focusBlock ?? 'default',
    plannedMinutes: effectiveDuration(run, habit),
    refusal,
    todo: null,
  };
}

/** Opens one of the user's runs for a change (`HabitSchedulingService.openRun`). */
export type OpenRun = (
  manager: EntityManager,
  userId: string,
  id: number,
  now: Date,
) => Promise<{
  habit: HabitEntity;
  occurrence: HabitOccurrenceEntity;
  version: HabitScheduleVersionEntity | undefined;
}>;

/**
 * The target under the user lock, read the way a change reads it: a quest
 * locked for writing, a run with its Daily's runs brought up to `now`
 * (`openRun`), so one that ran out is resolved and its stopwatch freed.
 * Null when the user has no such target.
 */
export async function targetUnderLock(
  manager: EntityManager,
  userId: string,
  ref: StopwatchTargetRef,
  now: Date,
  openRun: OpenRun,
): Promise<StopwatchTarget | null> {
  if (ref.kind === 'todo') {
    const todo = await manager.findOne(TodoEntity, {
      where: { id: ref.id, userId },
      lock: { mode: 'pessimistic_write' },
    });
    return todo && targetOf({ kind: 'todo', todo }, now);
  }
  try {
    const { habit, occurrence, version } = await openRun(
      manager,
      userId,
      ref.id,
      now,
    );
    return targetOf(
      { kind: 'occurrence', run: occurrence, habit, version },
      now,
    );
  } catch (error) {
    if (error instanceof NotFoundException) return null;
    throw error;
  }
}

/**
 * The target as stored, for a lock-free read: nothing is brought up to
 * date, so a run only a reconcile would settle (ran out, other version) is
 * refused, and the reader leaves it to the locked path.
 */
export async function targetAsStored(
  manager: EntityManager,
  userId: string,
  ref: StopwatchTargetRef,
  now: Date,
): Promise<StopwatchTarget | null> {
  if (ref.kind === 'todo') {
    const todo = await manager.findOneBy(TodoEntity, { id: ref.id, userId });
    return todo && targetOf({ kind: 'todo', todo }, now);
  }
  const run = await ownedOccurrences(manager, userId, { select: true })
    .innerJoinAndSelect('occurrence.scheduleVersion', 'version')
    .andWhere('occurrence.id = :id', { id: ref.id })
    .getOne();
  return (
    run &&
    targetOf(
      {
        kind: 'occurrence',
        run,
        habit: run.habit,
        version: run.scheduleVersion,
      },
      now,
    )
  );
}

/**
 * This stopwatch started or resumed running, or "Sperre starten" was
 * pressed for it: a Fokus-Sperre for its quest or run starts when the rule
 * calls for one (`startFocusBlock`; `force` skips the rule, an open block
 * stays as it is). `override` is the quest's or daily's own choice, `mode`
 * Soft or Hardcore as picked in the Fokus-Modus. Runs in the caller's
 * locked transaction.
 */
export async function startFocusFor(
  manager: EntityManager,
  timer: TimerEntity,
  override: FocusBlockOverride | null | undefined,
  request: { mode?: FocusBlockMode; force?: boolean },
  now: Date,
): Promise<void> {
  await startFocusBlock(
    manager,
    timer.userId,
    {
      target: targetColumns(refOf(timer)),
      title: timer.title,
      override: override ?? 'default',
      targetMinutes: timer.targetMinutes,
      elapsedMilliseconds: elapsedAt(timer, now),
      mode: request.mode,
      force: request.force,
    },
    now,
  );
}

/** The Fokus-Sperre choice of the stopwatch's quest or daily, as stored. */
export async function focusOverrideOf(
  manager: EntityManager,
  timer: TimerEntity,
  now: Date,
): Promise<FocusBlockOverride | undefined> {
  return (await targetAsStored(manager, timer.userId, refOf(timer), now))
    ?.focusBlock;
}

/** Whether a running or paused stopwatch is attached to this target. */
export function hasOpenStopwatch(
  manager: EntityManager,
  userId: string,
  ref: StopwatchTargetRef,
): Promise<boolean> {
  const target = targetColumns(ref);
  return manager.getRepository(TimerEntity).exists({
    where: [
      { userId, state: 'running', ...target },
      { userId, state: 'paused', ...target },
    ],
  });
}

/** Targets a command made ineligible: quests, runs, or every run of a Daily. */
export type IneligibleTargets = {
  todoIds?: number[];
  occurrenceIds?: number[];
  habitId?: number;
};

/**
 * These targets may no longer carry a stopwatch (completed, skipped, set
 * aside, deleted, run out, their Daily paused or deleted): every stopwatch
 * on them ends now, its work kept. Call it in the same locked transaction
 * that makes them ineligible, so none runs on until the next read
 * (`stopwatchCatchUp` stays the safety net).
 */
export async function targetsBecameIneligible(
  manager: EntityManager,
  userId: string,
  targets: IneligibleTargets,
  at: Date,
): Promise<void> {
  const todoIds = targets.todoIds ?? [];
  const occurrenceIds = targets.occurrenceIds ?? [];
  const { habitId } = targets;
  if (!todoIds.length && !occurrenceIds.length && habitId === undefined) return;
  const timers = await manager
    .getRepository(TimerEntity)
    .createQueryBuilder('timer')
    .where('"timer"."userId" = :userId', { userId })
    .andWhere(`"timer"."state" <> 'stopped'`)
    .andWhere(
      new Brackets((query) => {
        // Array parameters keep one bind value regardless of list length.
        if (todoIds.length)
          query.orWhere('"timer"."todoId" = ANY(:todoIds)', { todoIds });
        if (occurrenceIds.length)
          query.orWhere('"timer"."occurrenceId" = ANY(:occurrenceIds)', {
            occurrenceIds,
          });
        if (habitId !== undefined)
          query.orWhere(
            '"timer"."occurrenceId" IN (SELECT "id" FROM "habit_occurrences" WHERE "habitId" = :habitId)',
            { habitId },
          );
      }),
    )
    .getMany();
  for (const timer of timers) await stopTimer(manager, timer, at);
}

/**
 * Deleted quests: their stopwatches end (`targetsBecameIneligible`) and
 * their rows go; their work stays on record.
 */
export async function todosDeleted(
  manager: EntityManager,
  userId: string,
  todoIds: number[],
  at: Date,
): Promise<void> {
  if (!todoIds.length) return;
  await targetsBecameIneligible(manager, userId, { todoIds }, at);
  await manager
    .createQueryBuilder()
    .delete()
    .from(TimerEntity)
    .where('"userId" = :userId', { userId })
    .andWhere('"todoId" = ANY(:todoIds)', { todoIds })
    .execute();
}
