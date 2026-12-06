import { EntityManager, In, IsNull, Not } from 'typeorm';
import { dayOf, timeOfDayOf } from '../common/date/local-day';
import {
  HabitOccurrenceEntity,
  occurrenceDueDate,
} from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitOccurrenceStatus } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { HabitEntity } from '../habits/entities/habit.entity';
import { TodoEntity } from '../todos/entities/todo.entity';
import { loadTodoAncestry } from '../todos/todo-ancestry';
import { WorkLogEntity } from '../work-logs/work-log.entity';

export const CSV_TABLES = ['logbook', 'quests', 'runs'] as const;
export type CsvTable = (typeof CSV_TABLES)[number];

export const CSV_FILE_NAMES: Record<CsvTable, string> = {
  logbook: 'logbuch',
  quests: 'erledigte-quests',
  runs: 'daily-laeufe',
};

type Cell = string | number | null;

/** A cell Excel would run as a formula starts with one of these. */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * A table as German Excel opens it by double click: UTF-8 with BOM,
 * semicolons, CRLF lines. Dates are ISO (JJJJ-MM-TT), times HH:mm.
 */
export function toCsv(
  header: readonly string[],
  rows: readonly Cell[][],
): string {
  return (
    '﻿' +
    [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n') +
    '\r\n'
  );
}

const minutesBetween = (from: Date, to: Date) =>
  Math.round((to.getTime() - from.getTime()) / 60_000);

/** Logged minutes per target id, summed over the user's work logs. */
function minutesPer(
  logs: readonly WorkLogEntity[],
  target: 'todoId' | 'occurrenceId',
): Map<number, number> {
  const sums = new Map<number, number>();
  for (const log of logs) {
    const id = log[target];
    if (id !== null)
      sums.set(
        id,
        (sums.get(id) ?? 0) + minutesBetween(log.startedAt, log.endedAt),
      );
  }
  return sums;
}

/** One of the three tables, for `userId` only. */
export async function buildCsv(
  manager: EntityManager,
  userId: string,
  table: CsvTable,
  today: string,
): Promise<string> {
  const logs = await manager.find(WorkLogEntity, {
    where: { userId },
    order: { startedAt: 'ASC' },
  });
  const habits = await manager.find(HabitEntity, {
    where: { userId },
    withDeleted: true,
  });
  const habitIds = habits.map((habit) => habit.id);
  const ancestry = await loadTodoAncestry(manager, userId, today);

  if (table === 'logbook') {
    const runIds = logs.flatMap((log) =>
      log.occurrenceId === null ? [] : [log.occurrenceId],
    );
    const runs =
      runIds.length && habitIds.length
        ? await manager.find(HabitOccurrenceEntity, {
            select: { id: true, habitId: true },
            where: { id: In(runIds), habitId: In(habitIds) },
          })
        : [];
    const habitOf = new Map(runs.map((run) => [run.id, run.habitId]));
    return toCsv(
      ['Datum', 'Start', 'Ende', 'Minuten', 'Art', 'Titel', 'Kampagne'],
      logs.map((log) => {
        const habitId =
          log.occurrenceId === null ? undefined : habitOf.get(log.occurrenceId);
        const campaign =
          log.todoId !== null
            ? ancestry.todoCampaign(log.todoId)
            : habitId !== undefined
              ? ancestry.habitCampaign(habitId)
              : null;
        return [
          dayOf(log.startedAt),
          timeOfDayOf(log.startedAt),
          timeOfDayOf(log.endedAt),
          minutesBetween(log.startedAt, log.endedAt),
          log.todoId !== null ? 'Quest' : 'Daily',
          log.title,
          campaign?.title ?? null,
        ];
      }),
    );
  }

  if (table === 'quests') {
    const todos = await manager.find(TodoEntity, {
      where: { userId, completedAt: Not(IsNull()) },
      order: { completedAt: 'ASC', id: 'ASC' },
    });
    const logged = minutesPer(logs, 'todoId');
    return toCsv(
      [
        'Titel',
        'Kampagne',
        'Erledigt am',
        'Erledigt um',
        'Geplante Minuten',
        'Geloggte Minuten',
      ],
      todos.map((todo) => [
        todo.title,
        ancestry.campaignOf(todo)?.title ?? null,
        dayOf(todo.completedAt!),
        timeOfDayOf(todo.completedAt!),
        todo.plannedDurationMinutes,
        logged.get(todo.id) ?? 0,
      ]),
    );
  }

  const runs = habitIds.length
    ? await manager.find(HabitOccurrenceEntity, {
        where: {
          habitId: In(habitIds),
          status: In([
            HabitOccurrenceStatus.COMPLETED,
            HabitOccurrenceStatus.SKIPPED,
          ]),
        },
        order: { scheduledDate: 'ASC', id: 'ASC' },
      })
    : [];
  const titles = new Map(habits.map((habit) => [habit.id, habit.title]));
  const logged = minutesPer(logs, 'occurrenceId');
  const status = (run: HabitOccurrenceEntity): string =>
    run.status === HabitOccurrenceStatus.COMPLETED
      ? 'erledigt'
      : run.skippedBy === 'person'
        ? 'übersprungen'
        : run.skippedBy === 'pause'
          ? 'pausiert'
          : 'verpasst';
  return toCsv(
    ['Daily', 'Datum', 'Status', 'Geloggte Minuten'],
    runs.map((run) => [
      titles.get(run.habitId) ?? null,
      occurrenceDueDate(run),
      status(run),
      logged.get(run.id) ?? 0,
    ]),
  );
}
