import { NotFoundException } from '@nestjs/common';
import { Between, EntityManager, In } from 'typeorm';
import { eventsOfDays } from '../calendar/day-events';
import { ExternalEventEntity } from '../calendar/calendar.entities';
import {
  dayOf,
  endOfDay,
  startOfDay,
  timeOfDayOf,
  weekRange,
} from '../common/date/local-day';
import {
  effectiveDuration,
  HabitOccurrenceEntity,
  occurrenceDueDate,
} from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitOccurrenceStatus } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { ownedOccurrences } from '../habit-occurrences/owned-occurrences';
import { resolvedOccurrences } from '../habit-occurrences/resolved-occurrences';
import { HabitEntity } from '../habits/entities/habit.entity';
import { HabitForecastPlaceEntity } from '../habits/entities/habit-forecast-place.entity';
import { HabitScheduleVersionEntity } from '../habits/entities/habit-schedule-version.entity';
import { HabitScheduleType } from '../habits/enums/habit-schedule-type.enum';
import { loadHabitStandings } from '../habits/habit-standing';
import { lastMovableDate } from '../habits/scheduling/schedule-rules';
import type { Streak } from '../habits/streaks';
import { HabitForecast, loadHabitForecast } from '../history/habit-forecast';
import { openTargetRuns, plannedHabits } from '../history/history-planning';
import { stopwatchRefusal } from '../timers/stopwatch-target';
import { TodoEntity } from '../todos/entities/todo.entity';
import { postponedOf, type Postponed } from '../todos/postpone-count';
import {
  completedTodos,
  openScheduledTodos,
  overdueTodos,
  placeOpenTodo,
} from '../todos/todo-agenda';
import {
  AgendaContext,
  type EntryContext,
  loadAgendaContext,
  type RunContext,
} from './agenda-context';
import { sortInDay } from './day-order';
import { followedHabit } from '../habits/cue';

/*
 * Tageseinträge Stand jetzt: what stands on a range of days as of now, the
 * one answer Heute, the Plan and the Kalender's planned rows send, through
 * one serializer (`dayEntryDto` in entry-wire.ts). It decides which quests, runs (stored, forecast and
 * resolved) and Google events stand on which day, every flag they carry
 * and the order of each day; it also stores that order (`storeDayOrder`)
 * and gives places back as they stood (`restoreDayPlaces`).
 */

type EntryBase = {
  /** Unique among the entries of one read. */
  key: string;
  /** The day it stands on; what is open from an earlier day stands on today. */
  date: string;
  open: boolean;
  /** Open and from a day before today. */
  overdue: boolean;
  title: string;
  /** HH:mm of an appointment, a timed habit or an event's start. */
  timeOfDay: string | null;
  plannedDurationMinutes: number | null;
  /** Its stored place in the order of its day; null while never sorted. */
  dayPosition: number | null;
};

export type TodoEntry = EntryBase &
  EntryContext & {
    kind: 'todo';
    todo: TodoEntity;
    /** The day it is planned for; a done one without a day: the day it was done. */
    scheduledDate: string;
    timerEligible: boolean;
    postponed: Postponed | null;
  };

export type RunEntry = EntryBase &
  RunContext & {
    kind: 'run';
    habit: HabitEntity;
    /** The stored run; undefined while the schedule only forecasts it. */
    run: HabitOccurrenceEntity | undefined;
    status: HabitOccurrenceStatus;
    /** The day of its slot in the schedule. */
    slotDate: string;
    /** The day it is due: the slot's, or the day it was moved to. */
    dueDate: string;
    /** Last day an open stored run may move to; null for a forecast or once resolved. */
    moveUntil: string | null;
    scheduleType: HabitScheduleType;
    /** A stopwatch may run on it now (`runRefusal`). */
    timerEligible: boolean;
    streak: Streak;
    /** A run of the Daily carrying the running Monats-Challenge, in its month. */
    monthChallenge: boolean;
  };

export type EventEntry = EntryBase & {
  kind: 'event';
  event: ExternalEventEntity;
};

export type DayEntry = TodoEntry | RunEntry | EventEntry;

export type DayEntriesScope = {
  /** Consecutive days. */
  dates: readonly string[];
  /** Also what is open from a day before today (it stands on today). */
  overdue: boolean;
  /** Also what was completed or skipped on the days. */
  done: boolean;
  todos?: boolean;
  runs?: boolean;
  events?: boolean;
  /** The labels, when the caller has read them as of today already. */
  context?: AgendaContext;
};

export type DayEntries = {
  /** Day by day, each in the order of its day (`sortInDay`). */
  entries: DayEntry[];
  /** The labels the entries were read with; its todo tree is today's. */
  context: AgendaContext;
  /** The habit forecast the open runs come from. */
  forecast: HabitForecast;
};

const NO_FORECAST: HabitForecast = {
  habits: [],
  versions: [],
  occurrences: [],
  slots: [],
};

/**
 * What stands on `scope.dates` as of `now`: an open quest on its day, a
 * done one on the day it was done; the open runs the schedule plans
 * (stored where they exist, forecast where they do not yet, at the place
 * the person sorted them into), a completed run on the day it was done, a
 * skipped one on its due day; a Google event on every day it occupies.
 * Only reads, so it runs in any snapshot: after `answerAsOfNow` today's
 * runs are all stored, without it (the Kalender) the forecast stands in
 * for the ones that are not.
 */
export async function readDayEntries(
  manager: EntityManager,
  userId: string,
  now: Date,
  scope: DayEntriesScope,
): Promise<DayEntries> {
  const today = dayOf(now);
  const { dates } = scope;
  const firstDay = dates[0];
  const lastDay = dates[dates.length - 1];
  const shown = new Set(dates);
  // Open entries only stand from today on; earlier ones are overdue.
  const ahead = dates.filter((date) => date >= today);
  const context =
    scope.context ?? (await loadAgendaContext(manager, userId, today));

  const todoEntries: TodoEntry[] = [];
  if (scope.todos !== false) {
    const todos = [
      ...(ahead.length
        ? await openScheduledTodos(manager, userId, {
            firstDay: ahead[0],
            lastDay,
            includeOverdue: false,
          })
        : []),
      ...(scope.overdue ? await overdueTodos(manager, userId, today) : []),
      ...(scope.done
        ? await completedTodos(manager, userId, { firstDay, lastDay })
        : []),
    ];
    todoEntries.push(...todos.map((todo) => todoEntry(todo, today, context)));
  }

  let forecast = NO_FORECAST;
  const runs: Omit<RunEntry, 'streak' | 'monthChallenge'>[] = [];
  if (scope.runs !== false) {
    if (ahead.length || scope.overdue) {
      // Today comes first whenever overdue runs count: its carried-over
      // runs are, and what is done today never shows again as planned.
      const forecastDates = scope.overdue
        ? [today, ...ahead.filter((date) => date !== today)]
        : ahead;
      forecast = await loadHabitForecast(
        manager,
        userId,
        forecastDates,
        today,
        now,
        weekRange(firstDay),
      );
      const places = await forecastPlaces(manager, userId, firstDay, lastDay);
      const planned = [
        ...plannedHabits(
          forecast.habits,
          forecast.slots,
          forecast.occurrences,
          today,
        ),
        ...(shown.has(today)
          ? openTargetRuns(
              forecast.habits,
              forecast.versions,
              forecast.occurrences,
              today,
            )
          : []),
      ];
      for (const { key, habit, version, run, date, scheduledDate } of planned) {
        const dueDate = run ? occurrenceDueDate(run) : scheduledDate;
        const overdue = dueDate < today;
        const day = overdue ? today : date;
        if (overdue ? !scope.overdue : !shown.has(day)) continue;
        runs.push({
          ...runBase(habit, version, run, now, context),
          key,
          date: day,
          open: true,
          overdue,
          slotDate: scheduledDate,
          dueDate,
          status: run?.status ?? HabitOccurrenceStatus.PENDING,
          moveUntil: run ? lastMovableDate(version, scheduledDate) : null,
          plannedDurationMinutes: run
            ? effectiveDuration(run, habit)
            : habit.plannedDurationMinutes,
          dayPosition: run
            ? run.dayPosition
            : (places.get(`${habit.id}|${day}`) ?? null),
        });
      }
    }
    if (scope.done)
      for (const run of await resolvedOccurrences(manager, userId, {
        firstDay,
        lastDay,
      }))
        runs.push({
          ...runBase(run.habit, run.scheduleVersion, run, now, context),
          key: `habit:${run.scheduleVersionId}:${run.scheduledDate}`,
          date:
            run.status === HabitOccurrenceStatus.COMPLETED
              ? (run.resolvedDate ?? run.scheduledDate)
              : run.scheduledDate,
          open: false,
          overdue: false,
          slotDate: run.scheduledDate,
          dueDate: occurrenceDueDate(run),
          status: run.status,
          moveUntil: null,
          plannedDurationMinutes: effectiveDuration(run, run.habit),
          dayPosition: run.dayPosition,
        });
  }
  const standings = await loadHabitStandings(
    manager,
    userId,
    runs.map(({ habit }) => habit.id),
    now,
    { ancestry: context.ancestry },
  );
  const runEntries: RunEntry[] = runs.map((entry) => ({
    ...entry,
    streak: standings.of(entry.habit.id).streak,
    monthChallenge: standings.carriesChallengeOn(entry.habit.id, entry.date),
  }));

  const eventEntries =
    scope.events === false
      ? []
      : eventEntriesOn(
          await eventsOfDays(manager, { userId }, firstDay, lastDay),
          dates,
        );

  return {
    entries: inDayOrder([...todoEntries, ...runEntries, ...eventEntries]),
    context,
    forecast,
  };
}

function todoEntry(
  todo: TodoEntity,
  today: string,
  context: AgendaContext,
): TodoEntry {
  // Open todos follow the agenda; completed ones stay on their own day.
  const placement = todo.completed ? null : placeOpenTodo(todo, today);
  const date =
    placement?.date ?? (todo.completedAt ? dayOf(todo.completedAt) : null);
  if (!date) throw new Error('Expected a planned or completed todo');
  return {
    kind: 'todo',
    key: `todo:${todo.id}`,
    todo,
    ...context.todo(todo),
    date,
    open: !todo.completed,
    overdue: placement?.isOverdue ?? false,
    scheduledDate: todo.scheduledDate ?? date,
    title: todo.title,
    timeOfDay: todo.timeOfDay ?? null,
    plannedDurationMinutes: todo.plannedDurationMinutes,
    dayPosition: todo.dayPosition,
    timerEligible: stopwatchRefusal({ kind: 'todo', todo }) === null,
    postponed: postponedOf(todo, today),
  };
}

function runBase(
  habit: HabitEntity,
  version: HabitScheduleVersionEntity,
  run: HabitOccurrenceEntity | undefined,
  now: Date,
  context: AgendaContext,
) {
  return {
    kind: 'run' as const,
    habit,
    run,
    ...context.habit(habit),
    title: habit.title,
    timeOfDay: habit.timeOfDay ?? null,
    scheduleType: version.type,
    timerEligible:
      run !== undefined &&
      stopwatchRefusal({ kind: 'occurrence', run, version, habit }, now) ===
        null,
  };
}

/** Places the person gave runs the schedule only forecasts, by habit and day. */
async function forecastPlaces(
  manager: EntityManager,
  userId: string,
  firstDay: string,
  lastDay: string,
): Promise<Map<string, number>> {
  const places = await manager
    .getRepository(HabitForecastPlaceEntity)
    .findBy({ userId, date: Between(firstDay, lastDay) });
  return new Map(
    places.map((place) => [
      `${place.habitId}|${place.date}`,
      place.dayPosition,
    ]),
  );
}

/**
 * A Google event on each of `dates` it occupies. On a day it began before,
 * it stands at midnight. Its place in the order is the one stored for it.
 */
function eventEntriesOn(
  events: readonly ExternalEventEntity[],
  dates: readonly string[],
): EventEntry[] {
  return events.flatMap((event) =>
    dates
      .filter(
        (date) => event.start < endOfDay(date) && event.end > startOfDay(date),
      )
      .map((date): EventEntry => ({
        kind: 'event',
        key: `event:${event.id}:${date}`,
        event,
        date,
        open: event.doneAt === null,
        overdue: false,
        title: event.title,
        timeOfDay:
          event.start < startOfDay(date) ? '00:00' : timeOfDayOf(event.start),
        plannedDurationMinutes: null,
        dayPosition: event.dayPosition,
      })),
  );
}

/**
 * Day by day in the order of the day (day-order.ts): what is overdue sorts
 * by the day it was due, before today's. A forecast run has no id yet, so
 * among unsorted entries it follows the stored ones, by title.
 */
function inDayOrder(entries: DayEntry[]): DayEntry[] {
  const dates = [...new Set(entries.map(({ date }) => date))].sort();
  return dates.flatMap((date) =>
    sortInDay(
      entries.filter((entry) => entry.date === date),
      (entry) => ({
        scheduledDate: entry.overdue ? dueDay(entry) : entry.date,
        timeOfDay: entry.timeOfDay,
        dayPosition: entry.dayPosition,
        id: idOf(entry),
        habitId: entry.kind === 'run' ? entry.habit.id : null,
        cueHabitId: entry.kind === 'run' ? followedHabit(entry.cue) : null,
      }),
      (first, second) =>
        first.title.localeCompare(second.title, 'de') ||
        first.key.localeCompare(second.key),
    ),
  );
}

function dueDay(entry: DayEntry): string {
  if (entry.kind === 'todo') return entry.scheduledDate;
  if (entry.kind === 'run') return entry.dueDate;
  return entry.date;
}

function idOf(entry: DayEntry): number {
  if (entry.kind === 'todo') return entry.todo.id;
  if (entry.kind === 'event') return entry.event.id;
  return entry.run?.id ?? Number.MAX_SAFE_INTEGER;
}

/** One item of a day's order as the person sorted it. */
export type OrderedItem = {
  type: 'todo' | 'habit' | 'event' | 'forecast';
  /** A todo's, a stored run's or an event's id; a forecast run's habit. */
  id: number;
  /** A forecast run: the day the schedule forecasts it for. */
  date?: string;
};

/**
 * Stores the order the person sorted a day into: every item takes its
 * index as position. It works for any day, because a position only counts
 * among the items of the day an item is on; a forecast run's place waits
 * in `habit_forecast_places` until its day stores the run. Nothing is
 * written unless all items are the user's own, Google events included (one
 * deleted in Google is not found either). The caller holds the user lock.
 */
export async function storeDayOrder(
  manager: EntityManager,
  userId: string,
  items: readonly OrderedItem[],
): Promise<void> {
  await assertOwned(manager, userId, items);
  for (const [dayPosition, { type, id, date }] of items.entries()) {
    if (type === 'forecast') {
      const places = manager.getRepository(HabitForecastPlaceEntity);
      await places.delete({ habitId: id, date });
      await places.insert({ userId, habitId: id, date, dayPosition });
    } else await storePlace(manager, { type, id, dayPosition }, userId);
  }
}

/** A stored place as it stood; null while never sorted. */
export type StoredPlace = {
  type: 'todo' | 'habit' | 'event';
  id: number;
  dayPosition: number | null;
};

/**
 * Gives items their places back exactly as they stood, "never sorted"
 * (null) included: Heute's undo of an order it stored on its own after a
 * cue was ticked (docs/routine-cues.md). Nothing is written unless all
 * items are the user's own. The caller holds the user lock.
 */
export async function restoreDayPlaces(
  manager: EntityManager,
  userId: string,
  places: readonly StoredPlace[],
): Promise<void> {
  await assertOwned(manager, userId, places);
  for (const place of places) await storePlace(manager, place, userId);
}

async function storePlace(
  manager: EntityManager,
  { type, id, dayPosition }: StoredPlace,
  userId: string,
): Promise<void> {
  if (type === 'event')
    await manager
      .getRepository(ExternalEventEntity)
      .update({ id, userId }, { dayPosition });
  else
    await manager
      .getRepository(type === 'todo' ? TodoEntity : HabitOccurrenceEntity)
      .update({ id }, { dayPosition });
}

/** 404 unless every item is the user's own; a forecast names its habit. */
async function assertOwned(
  manager: EntityManager,
  userId: string,
  items: readonly { type: OrderedItem['type']; id: number }[],
): Promise<void> {
  const idsOf = (type: OrderedItem['type']): number[] => [
    ...new Set(items.filter((item) => item.type === type).map(({ id }) => id)),
  ];
  const todoIds = idsOf('todo');
  const occurrenceIds = idsOf('habit');
  const eventIds = idsOf('event');
  const forecastHabitIds = idsOf('forecast');
  const owned = [
    forecastHabitIds.length
      ? (await manager
          .getRepository(HabitEntity)
          .countBy({ userId, id: In(forecastHabitIds) })) ===
        forecastHabitIds.length
      : true,
    todoIds.length
      ? (await manager
          .getRepository(TodoEntity)
          .countBy({ userId, id: In(todoIds) })) === todoIds.length
      : true,
    occurrenceIds.length
      ? (await ownedOccurrences(manager, userId)
          .andWhere('"occurrence"."id" IN (:...occurrenceIds)', {
            occurrenceIds,
          })
          .getCount()) === occurrenceIds.length
      : true,
    eventIds.length
      ? (await manager
          .getRepository(ExternalEventEntity)
          .countBy({ userId, id: In(eventIds) })) === eventIds.length
      : true,
  ];
  if (owned.includes(false))
    throw new NotFoundException('An item to sort was not found');
}
