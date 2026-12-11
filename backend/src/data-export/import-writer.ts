import { EntityManager, EntityTarget, In, ObjectLiteral } from 'typeorm';
import {
  AbsenceEntity,
  AbsenceHabitEntity,
} from '../absences/absence.entities';
import { CategoryEntity } from '../categories/category.entity';
import {
  CelebratedCampaignEntity,
  CelebratedDayEntity,
  CelebrationSettingsEntity,
  WorkGoalEntity,
} from '../celebrations/celebration.entities';
import {
  DayBestEntity,
  DayBestSettingsEntity,
} from '../day-bests/day-best.entities';
import {
  FocusBlockEntryEntity,
  FocusBlockSettingsEntity,
} from '../focus-blocks/focus-block.entities';
import { HabitOccurrenceEntity } from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitForecastPlaceEntity } from '../habits/entities/habit-forecast-place.entity';
import { HabitProgressChangeEntity } from '../habits/entities/habit-progress-change.entity';
import { HabitScheduleVersionEntity } from '../habits/entities/habit-schedule-version.entity';
import { HabitEntity } from '../habits/entities/habit.entity';
import {
  HintAcknowledgementEntity,
  HintSettingsEntity,
} from '../hints/hint.entities';
import { MonthChallengeEntity } from '../month-challenges/month-challenge.entity';
import { NudgeSettingsEntity } from '../nudges/nudge.entities';
import { WeeklyQuestTargetEntity } from '../quest-hours/weekly-quest-target.entity';
import { ReflectionEntity } from '../reflections/reflection.entity';
import { TodoEntity } from '../todos/entities/todo.entity';
import { GoalSnapshotEntity } from '../todos/goal-snapshot.entity';
import { PostponeSettingsEntity } from '../todos/postpone-settings.entity';
import { CalendarSettingsEntity } from '../calendar/calendar.entities';
import { cleanNotes } from '../todos/todo-notes';
import { WeekReviewEntity } from '../week-review/week-review.entity';
import { WorkLogEntity } from '../work-logs/work-log.entity';
import type { CountedKind, ExportData } from './export-format';
import { type ExistingKeys, type ImportPlan, keyOf } from './import-plan';

/** A copy of `row` without `key`: file ids never reach the database. */
function without<T extends object, K extends keyof T>(
  row: T,
  key: K,
): Omit<T, K> {
  const copy = { ...row };
  delete copy[key];
  return copy;
}

/** Rows per INSERT; far below PostgreSQL's limit of bound parameters. */
const CHUNK = 500;

/** Inserts in order and returns the new ids in the same order. */
async function insertAll<T extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityTarget<T>,
  rows: object[],
): Promise<number[]> {
  const ids: number[] = [];
  for (let start = 0; start < rows.length; start += CHUNK) {
    const result = await manager.insert(
      entity,
      rows.slice(start, start + CHUNK),
    );
    ids.push(
      ...result.identifiers.map((identifier) => identifier?.id as number),
    );
  }
  return ids;
}

/** File id → id in the database: the matched rows, then the inserted ones. */
class IdMap {
  private readonly ids: Map<number, number>;
  constructor(
    private readonly name: string,
    matched: ReadonlyMap<number, number>,
  ) {
    this.ids = new Map(matched);
  }
  learn(fileIds: readonly number[], dbIds: readonly number[]): void {
    fileIds.forEach((fileId, index) => this.ids.set(fileId, dbIds[index]));
  }
  to(fileId: number): number {
    const found = this.ids.get(fileId);
    // The plan only adds rows whose references it can place.
    if (found === undefined)
      throw new Error(`Unplaced ${this.name} reference ${fileId}`);
    return found;
  }
  maybe(fileId: number | null): number | null {
    return fileId === null ? null : this.to(fileId);
  }
  has(fileId: number): boolean {
    return this.ids.has(fileId);
  }
}

/** The account's natural keys, every query bound to `userId`. */
export async function loadExistingKeys(
  manager: EntityManager,
  userId: string,
): Promise<ExistingKeys> {
  const byUser = { where: { userId } };
  const categories = await manager.find(CategoryEntity, {
    select: { id: true, name: true },
    ...byUser,
  });
  const todos = await manager.find(TodoEntity, {
    select: { id: true, title: true, createdAt: true },
    withDeleted: true,
    ...byUser,
  });
  const habits = await manager.find(HabitEntity, {
    select: { id: true, title: true, createdAt: true },
    withDeleted: true,
    ...byUser,
  });
  const runs = habits.length
    ? await manager.find(HabitOccurrenceEntity, {
        select: { id: true, habitId: true, scheduledDate: true },
        where: { habitId: In(habits.map((habit) => habit.id)) },
        order: { id: 'ASC' },
      })
    : [];
  const occurrences = new Map<string, number>();
  for (const run of runs) {
    const key = keyOf.occurrence(run.habitId, run.scheduledDate);
    if (!occurrences.has(key)) occurrences.set(key, run.id);
  }
  const workLogs = await manager.find(WorkLogEntity, {
    select: { id: true, startedAt: true, endedAt: true },
    ...byUser,
  });
  const dates = async (
    entity: EntityTarget<ObjectLiteral>,
    column: string,
  ): Promise<Set<string>> =>
    new Set(
      (
        await manager.find(entity, { select: { [column]: true }, ...byUser })
      ).map((row) => row[column] as string),
    );
  const absences = await manager.find(AbsenceEntity, byUser);
  const entries = await manager.find(FocusBlockEntryEntity, byUser);
  const celebratedDays = await manager.find(CelebratedDayEntity, byUser);
  const celebratedCampaigns = await manager.find(
    CelebratedCampaignEntity,
    byUser,
  );
  return {
    categories: new Map(
      categories.map((row) => [keyOf.category(row.name), row.id]),
    ),
    todos: new Map(
      todos.map((row) => [keyOf.entry(row.title, row.createdAt), row.id]),
    ),
    habits: new Map(
      habits.map((row) => [keyOf.entry(row.title, row.createdAt), row.id]),
    ),
    occurrences,
    workLogs: new Set(
      workLogs.map((row) => keyOf.workLog(row.startedAt, row.endedAt)),
    ),
    reflections: await dates(ReflectionEntity, 'date'),
    dayBests: await dates(DayBestEntity, 'date'),
    weekReviews: await dates(WeekReviewEntity, 'week'),
    monthChallenges: await dates(MonthChallengeEntity, 'month'),
    absences: new Set(
      absences.map((row) => keyOf.absence(row.startDate, row.endDate)),
    ),
    weeklyQuestTargets: await dates(WeeklyQuestTargetEntity, 'validFrom'),
    focusBlockEntries: new Set(
      entries.map((row) => keyOf.focusEntry(row.list, row.kind, row.value)),
    ),
    workGoals: await dates(WorkGoalEntity, 'validFrom'),
    celebratedDays: new Set(
      celebratedDays.map((row) => keyOf.celebratedDay(row.date, row.occasion)),
    ),
    celebratedCampaigns: new Set(
      celebratedCampaigns.map((row) => row.campaignId),
    ),
    hintAcknowledgements: await dates(HintAcknowledgementEntity, 'hintId'),
  };
}

const habitsOf = `SELECT "id" FROM "habits" WHERE "userId" = $1`;

/** How many rows of each counted kind the account holds now. */
export async function countCurrent(
  manager: EntityManager,
  userId: string,
): Promise<Record<CountedKind, number>> {
  const count = async (sql: string): Promise<number> =>
    Number((await manager.query<{ count: string }[]>(sql, [userId]))[0].count);
  const byUser = (table: string) =>
    count(`SELECT count(*) FROM "${table}" WHERE "userId" = $1`);
  return {
    todos: await byUser('todos'),
    habits: await byUser('habits'),
    habitOccurrences: await count(
      `SELECT count(*) FROM "habit_occurrences" WHERE "habitId" IN (${habitsOf})`,
    ),
    workLogs: await byUser('work_logs'),
    categories: await byUser('categories'),
    reflections: await byUser('reflections'),
    dayBests: await byUser('day_bests'),
    weekReviews: await byUser('week_reviews'),
    monthChallenges: await byUser('month_challenges'),
    absences: await byUser('absences'),
    weeklyQuestTargets: await byUser('weekly_quest_targets'),
    focusBlockEntries: await byUser('focus_block_entries'),
    workGoals: await byUser('work_goals'),
  };
}

/**
 * Deletes everything the export carries for `userId`, and what points at
 * it without being carried (stopwatches, block sessions, calendar links).
 * Every statement is bound to the user, directly or through their habits.
 */
export async function wipeAccount(
  manager: EntityManager,
  userId: string,
): Promise<void> {
  const run = (sql: string) => manager.query(sql, [userId]);
  for (const table of [
    'timers',
    'focus_blocks',
    'calendar_links',
    'work_logs',
    'goal_snapshots',
    'absences',
    'month_challenges',
    'habit_forecast_places',
    'celebrated_campaigns',
  ])
    await run(`DELETE FROM "${table}" WHERE "userId" = $1`);
  for (const table of [
    'habit_progress_changes',
    'habit_occurrences',
    'habit_schedule_versions',
  ])
    await run(`DELETE FROM "${table}" WHERE "habitId" IN (${habitsOf})`);
  await run(`UPDATE "habits" SET "cueHabitId" = NULL WHERE "userId" = $1`);
  await run(`DELETE FROM "habits" WHERE "userId" = $1`);
  await run(`UPDATE "todos" SET "parentId" = NULL WHERE "userId" = $1`);
  for (const table of [
    'todos',
    'categories',
    'reflections',
    'day_bests',
    'week_reviews',
    'weekly_quest_targets',
    'focus_block_entries',
    'nudge_settings',
    'postpone_settings',
    'focus_block_settings',
    'day_best_settings',
    'work_goals',
    'celebrated_days',
    'celebration_settings',
    'hint_acknowledgements',
    'hint_settings',
    'calendar_settings',
  ])
    await run(`DELETE FROM "${table}" WHERE "userId" = $1`);
}

/** Writes the settings of the file; a missing one keeps the defaults. */
export async function writeSettings(
  manager: EntityManager,
  userId: string,
  settings: ExportData['settings'],
): Promise<void> {
  if (settings.nudge)
    await manager.insert(NudgeSettingsEntity, { userId, ...settings.nudge });
  if (settings.postpone)
    await manager.insert(PostponeSettingsEntity, {
      userId,
      ...settings.postpone,
    });
  if (settings.focusBlock)
    await manager.insert(FocusBlockSettingsEntity, {
      userId,
      ...settings.focusBlock,
    });
  if (settings.dayBest)
    await manager.insert(DayBestSettingsEntity, {
      userId,
      ...settings.dayBest,
    });
  if (settings.celebration)
    await manager.insert(CelebrationSettingsEntity, {
      userId,
      ...settings.celebration,
    });
  if (settings.hint)
    await manager.insert(HintSettingsEntity, { userId, ...settings.hint });
  if (settings.calendar)
    await manager.insert(CalendarSettingsEntity, {
      userId,
      ...settings.calendar,
    });
}

/** Parents before their children, so every parent id is known in time. */
function byDepth<T extends { id: number; parentId: number | null }>(
  rows: readonly T[],
): T[][] {
  const adding = new Set(rows.map((row) => row.id));
  const levels: T[][] = [];
  let placed = new Set<number>();
  let rest = [...rows];
  while (rest.length) {
    const level = rest.filter(
      (row) =>
        row.parentId === null ||
        !adding.has(row.parentId) ||
        placed.has(row.parentId),
    );
    levels.push(level);
    placed = new Set([...placed, ...level.map((row) => row.id)]);
    rest = rest.filter((row) => !placed.has(row.id));
  }
  return levels;
}

/** Inserts what the plan adds, for `userId`, with every reference remapped. */
export async function writePlan(
  manager: EntityManager,
  userId: string,
  { add, matched }: ImportPlan,
): Promise<void> {
  const categories = new IdMap('category', matched.categories);
  const todos = new IdMap('todo', matched.todos);
  const habits = new IdMap('habit', matched.habits);
  const versions = new IdMap('schedule version', new Map());
  const runs = new IdMap('occurrence', matched.occurrences);

  categories.learn(
    add.categories.map((row) => row.id),
    await insertAll(
      manager,
      CategoryEntity,
      add.categories.map((row) => ({
        ...without(row, 'id'),
        userId,
      })),
    ),
  );

  for (const level of byDepth(add.todos))
    todos.learn(
      level.map((row) => row.id),
      await insertAll(
        manager,
        TodoEntity,
        level.map((row) => ({
          ...without(row, 'id'),
          userId,
          notes: cleanNotes(row.notes),
          parentId: todos.maybe(row.parentId),
          categoryId: categories.maybe(row.categoryId),
          goalHabitId: null,
        })),
      ),
    );

  habits.learn(
    add.habits.map((row) => row.id),
    await insertAll(
      manager,
      HabitEntity,
      add.habits.map((row) => ({
        ...without(row, 'id'),
        userId,
        categoryId: categories.maybe(row.categoryId),
        campaignId: todos.maybe(row.campaignId),
        cueHabitId: null,
      })),
    ),
  );
  for (const habit of add.habits)
    if (habit.cueHabitId !== null)
      await manager.update(
        HabitEntity,
        { id: habits.to(habit.id), userId },
        { cueHabitId: habits.to(habit.cueHabitId) },
      );
  for (const todo of add.todos)
    if (todo.goalHabitId !== null)
      await manager.update(
        TodoEntity,
        { id: todos.to(todo.id), userId },
        { goalHabitId: habits.to(todo.goalHabitId) },
      );

  await insertAll(
    manager,
    GoalSnapshotEntity,
    add.goalSnapshots.map((row) => ({
      ...row,
      userId,
      rootTodoId: todos.to(row.rootTodoId),
    })),
  );
  versions.learn(
    add.habitScheduleVersions.map((row) => row.id),
    await insertAll(
      manager,
      HabitScheduleVersionEntity,
      add.habitScheduleVersions.map((row) => ({
        ...without(row, 'id'),
        habitId: habits.to(row.habitId),
      })),
    ),
  );
  await insertAll(
    manager,
    HabitProgressChangeEntity,
    add.habitProgressChanges.map((row) => ({
      ...row,
      habitId: habits.to(row.habitId),
    })),
  );
  await insertAll(
    manager,
    HabitForecastPlaceEntity,
    add.habitForecastPlaces.map((row) => ({
      ...row,
      userId,
      habitId: habits.to(row.habitId),
    })),
  );
  runs.learn(
    add.habitOccurrences.map((row) => row.id),
    await insertAll(
      manager,
      HabitOccurrenceEntity,
      add.habitOccurrences.map((row) => ({
        ...without(row, 'id'),
        notes: cleanNotes(row.notes),
        habitId: habits.to(row.habitId),
        scheduleVersionId: versions.to(row.scheduleVersionId),
      })),
    ),
  );
  await insertAll(
    manager,
    WorkLogEntity,
    add.workLogs.map((row) => ({
      ...row,
      userId,
      todoId: todos.maybe(row.todoId),
      occurrenceId: runs.maybe(row.occurrenceId),
    })),
  );

  const owned = <T extends object>(rows: T[]) =>
    rows.map((row) => ({ ...row, userId }));
  await insertAll(manager, ReflectionEntity, owned(add.reflections));
  await insertAll(manager, DayBestEntity, owned(add.dayBests));
  await insertAll(manager, WeekReviewEntity, owned(add.weekReviews));
  await insertAll(
    manager,
    MonthChallengeEntity,
    add.monthChallenges.map((row) => ({
      ...row,
      userId,
      habitId: habits.maybe(row.habitId),
    })),
  );
  const absenceIds = await insertAll(
    manager,
    AbsenceEntity,
    add.absences.map((row) => ({
      ...without(row, 'habitIds'),
      userId,
    })),
  );
  await insertAll(
    manager,
    AbsenceHabitEntity,
    add.absences.flatMap((absence, index) =>
      [...new Set(absence.habitIds.map((habitId) => habits.to(habitId)))].map(
        (habitId) => ({ absenceId: absenceIds[index], habitId }),
      ),
    ),
  );
  await insertAll(
    manager,
    WeeklyQuestTargetEntity,
    owned(add.weeklyQuestTargets),
  );
  await insertAll(manager, FocusBlockEntryEntity, owned(add.focusBlockEntries));
  await insertAll(manager, WorkGoalEntity, owned(add.workGoals));
  await insertAll(manager, CelebratedDayEntity, owned(add.celebratedDays));
  await insertAll(
    manager,
    CelebratedCampaignEntity,
    add.celebratedCampaigns.map((row) => ({
      ...row,
      userId,
      campaignId: todos.to(row.campaignId),
    })),
  );
  await insertAll(
    manager,
    HintAcknowledgementEntity,
    owned(add.hintAcknowledgements),
  );
}
