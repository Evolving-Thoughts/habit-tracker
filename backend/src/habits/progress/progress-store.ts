import { EntityManager, In } from 'typeorm';
import { dayOf } from '../../common/date/local-day';
import { HabitEntity } from '../entities/habit.entity';
import { HabitProgressChangeEntity } from '../entities/habit-progress-change.entity';
import type { ProgressChange } from './progress-rules';
import type { SeriesChange } from './series';

/** One row of a Daily's progress history as the API answers it. */
export type ProgressChangeResponse = ProgressChange & { changedAt: string };

async function changesOf(
  manager: EntityManager,
  habitIds: number[],
): Promise<Map<number, HabitProgressChangeEntity[]>> {
  const result = new Map<number, HabitProgressChangeEntity[]>();
  if (!habitIds.length) return result;
  const rows = await manager.getRepository(HabitProgressChangeEntity).find({
    where: { habitId: In(habitIds) },
    order: { changedAt: 'ASC', id: 'ASC' },
  });
  for (const row of rows) {
    const list = result.get(row.habitId);
    if (list) list.push(row);
    else result.set(row.habitId, [row]);
  }
  return result;
}

/** The habits' histories for the series rule, oldest first, on Berlin days. */
export async function loadSeriesChanges(
  manager: EntityManager,
  habitIds: number[],
): Promise<Map<number, SeriesChange[]>> {
  const rows = await changesOf(manager, habitIds);
  return new Map(
    [...rows].map(([habitId, list]) => [
      habitId,
      list.map(({ mode, difficulty, reason, changedAt }) => ({
        mode,
        difficulty,
        reason,
        day: dayOf(changedAt),
      })),
    ]),
  );
}

/** The habits' histories for their responses, oldest first. */
export async function loadProgressHistory(
  manager: EntityManager,
  habitIds: number[],
): Promise<Map<number, ProgressChangeResponse[]>> {
  const rows = await changesOf(manager, habitIds);
  return new Map(
    [...rows].map(([habitId, list]) => [
      habitId,
      list.map(({ mode, difficulty, reason, changedAt }) => ({
        mode,
        difficulty,
        reason,
        changedAt: changedAt.toISOString(),
      })),
    ]),
  );
}

/**
 * Puts a change of mode or difficulty on the habit and keeps it in its history.
 * The caller holds the user lock and saves nothing else for it.
 */
export async function recordProgress(
  manager: EntityManager,
  habit: HabitEntity,
  change: ProgressChange,
  now: Date,
): Promise<void> {
  habit.progressMode = change.mode;
  habit.difficulty = change.difficulty;
  await manager.getRepository(HabitEntity).update(habit.id, {
    progressMode: change.mode,
    difficulty: change.difficulty,
  });
  await manager.getRepository(HabitProgressChangeEntity).insert({
    habitId: habit.id,
    ...change,
    changedAt: now,
  });
}
