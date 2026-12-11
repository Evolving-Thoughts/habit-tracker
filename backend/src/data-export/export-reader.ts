import { EntityManager, In, ObjectLiteral, Repository } from 'typeorm';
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
import { WeekReviewEntity } from '../week-review/week-review.entity';
import { WorkLogEntity } from '../work-logs/work-log.entity';
import type { RowOf, Shape } from './export-fields';
import {
  EXPORT_FORMAT,
  EXPORT_FORMAT_VERSION,
  type ExportData,
  type ExportDocument,
  SETTINGS,
  TABLES,
} from './export-format';

/** The fields of `shape` from a stored row: moments as ISO text, gaps as null. */
export function pick<S extends Shape>(
  shape: S,
  row: Record<string, unknown>,
): RowOf<S> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(shape)) {
    const value = row[key];
    out[key] = value instanceof Date ? value.toISOString() : (value ?? null);
  }
  return out as RowOf<S>;
}

const ordered = <T extends ObjectLiteral>(
  repository: Repository<T>,
  alias: string,
) => repository.createQueryBuilder(alias).withDeleted();

/**
 * Everything of one user that the export carries, read in the caller's
 * transaction. Every query is bound to `userId`, directly or through the
 * user's own habits.
 */
export async function readExportData(
  manager: EntityManager,
  userId: string,
): Promise<ExportData> {
  const categories = await manager.find(CategoryEntity, {
    where: { userId },
    order: { id: 'ASC' },
  });
  const liveCategories = new Set(categories.map((category) => category.id));
  // A deleted category has no rows left pointing at it; any stray one is cut.
  const category = (categoryId: number | null) =>
    categoryId !== null && liveCategories.has(categoryId) ? categoryId : null;

  const todos = await ordered(manager.getRepository(TodoEntity), 'todo')
    .addSelect('todo.notes')
    .where('todo.userId = :userId', { userId })
    .orderBy('todo.id', 'ASC')
    .getMany();
  const todoIds = new Set(todos.map((todo) => todo.id));
  const habits = await manager.find(HabitEntity, {
    where: { userId },
    withDeleted: true,
    order: { id: 'ASC' },
  });
  const habitIds = habits.map((habit) => habit.id);
  const ofHabits = { habitId: In(habitIds) };

  const occurrences = habitIds.length
    ? await ordered(manager.getRepository(HabitOccurrenceEntity), 'run')
        .addSelect('run.notes')
        .where('run.habitId IN (:...habitIds)', { habitIds })
        .orderBy('run.id', 'ASC')
        .getMany()
    : [];
  const absences = await manager.find(AbsenceEntity, {
    where: { userId },
    order: { id: 'ASC' },
  });
  const absenceHabits = absences.length
    ? await manager.find(AbsenceHabitEntity, {
        where: { absenceId: In(absences.map((absence) => absence.id)) },
        order: { habitId: 'ASC' },
      })
    : [];

  const rows = <S extends Shape>(shape: S, list: object[]) =>
    list.map((row) => pick(shape, row as Record<string, unknown>));
  const setting = async <S extends Shape>(
    shape: S,
    entity: new () => object,
  ): Promise<RowOf<S> | null> => {
    const row = await manager.findOne(entity, { where: { userId } });
    return row ? pick(shape, row as Record<string, unknown>) : null;
  };

  return {
    categories: rows(TABLES.categories, categories),
    todos: todos.map((todo) =>
      pick(TABLES.todos, { ...todo, categoryId: category(todo.categoryId) }),
    ),
    goalSnapshots: rows(
      TABLES.goalSnapshots,
      await manager.find(GoalSnapshotEntity, {
        where: { userId },
        order: { id: 'ASC' },
      }),
    ),
    habits: habits.map((habit) =>
      pick(TABLES.habits, { ...habit, categoryId: category(habit.categoryId) }),
    ),
    habitScheduleVersions: rows(
      TABLES.habitScheduleVersions,
      habitIds.length
        ? await manager.find(HabitScheduleVersionEntity, {
            where: ofHabits,
            order: { id: 'ASC' },
          })
        : [],
    ),
    habitProgressChanges: rows(
      TABLES.habitProgressChanges,
      habitIds.length
        ? await manager.find(HabitProgressChangeEntity, {
            where: ofHabits,
            order: { id: 'ASC' },
          })
        : [],
    ),
    habitForecastPlaces: rows(
      TABLES.habitForecastPlaces,
      await manager.find(HabitForecastPlaceEntity, {
        where: { userId },
        order: { id: 'ASC' },
      }),
    ),
    habitOccurrences: rows(TABLES.habitOccurrences, occurrences),
    workLogs: rows(
      TABLES.workLogs,
      await manager.find(WorkLogEntity, {
        where: { userId },
        order: { id: 'ASC' },
      }),
    ),
    reflections: rows(
      TABLES.reflections,
      await manager.find(ReflectionEntity, {
        where: { userId },
        order: { date: 'ASC' },
      }),
    ),
    dayBests: rows(
      TABLES.dayBests,
      await manager.find(DayBestEntity, {
        where: { userId },
        order: { date: 'ASC' },
      }),
    ),
    weekReviews: rows(
      TABLES.weekReviews,
      await manager.find(WeekReviewEntity, {
        where: { userId },
        order: { week: 'ASC' },
      }),
    ),
    monthChallenges: rows(
      TABLES.monthChallenges,
      await manager.find(MonthChallengeEntity, {
        where: { userId },
        order: { month: 'ASC' },
      }),
    ),
    absences: absences.map((absence) =>
      pick(TABLES.absences, {
        ...absence,
        habitIds: absenceHabits
          .filter((link) => link.absenceId === absence.id)
          .map((link) => link.habitId),
      }),
    ),
    weeklyQuestTargets: rows(
      TABLES.weeklyQuestTargets,
      await manager.find(WeeklyQuestTargetEntity, {
        where: { userId },
        order: { validFrom: 'ASC' },
      }),
    ),
    focusBlockEntries: rows(
      TABLES.focusBlockEntries,
      await manager.find(FocusBlockEntryEntity, {
        where: { userId },
        order: { id: 'ASC' },
      }),
    ),
    workGoals: rows(
      TABLES.workGoals,
      await manager.find(WorkGoalEntity, {
        where: { userId },
        order: { validFrom: 'ASC' },
      }),
    ),
    celebratedDays: rows(
      TABLES.celebratedDays,
      await manager.find(CelebratedDayEntity, {
        where: { userId },
        order: { date: 'ASC', occasion: 'ASC' },
      }),
    ),
    // Only marks of the user's own campaigns, so the file stays importable.
    celebratedCampaigns: rows(
      TABLES.celebratedCampaigns,
      (
        await manager.find(CelebratedCampaignEntity, {
          where: { userId },
          order: { campaignId: 'ASC' },
        })
      ).filter((mark) => todoIds.has(mark.campaignId)),
    ),
    hintAcknowledgements: rows(
      TABLES.hintAcknowledgements,
      await manager.find(HintAcknowledgementEntity, {
        where: { userId },
        order: { hintId: 'ASC' },
      }),
    ),
    settings: {
      nudge: await setting(SETTINGS.nudge, NudgeSettingsEntity),
      postpone: await setting(SETTINGS.postpone, PostponeSettingsEntity),
      focusBlock: await setting(SETTINGS.focusBlock, FocusBlockSettingsEntity),
      dayBest: await setting(SETTINGS.dayBest, DayBestSettingsEntity),
      celebration: await setting(
        SETTINGS.celebration,
        CelebrationSettingsEntity,
      ),
      hint: await setting(SETTINGS.hint, HintSettingsEntity),
      calendar: await setting(SETTINGS.calendar, CalendarSettingsEntity),
    },
  };
}

export async function readExportDocument(
  manager: EntityManager,
  userId: string,
  now: Date,
): Promise<ExportDocument> {
  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    data: await readExportData(manager, userId),
  };
}
