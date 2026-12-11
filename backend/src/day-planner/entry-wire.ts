import { HabitOccurrenceStatus } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import type { StopwatchTargetRef } from '../timers/stopwatch-target';
import type { DayEntry, EventEntry, RunEntry, TodoEntry } from './day-entries';
import type {
  DayEntryDto,
  DayEntryFactsDto,
  EventEntryDto,
  RunEntryDto,
  TodoEntryDto,
} from './dto/day-entry.dto';
import type {
  DayPlannerGoalDto,
  DayPlannerItemDto,
} from './dto/day-planner-response.dto';

/*
 * A day entry (`readDayEntries`) on the wire: one serializer for Heute, the
 * Plan and the Kalender's planned rows, so a card says the same wherever it
 * stands. Pure: the entry carries every fact already.
 */

/** Every fact a card of `entry` shows. */
export function dayEntryDto(entry: TodoEntry): TodoEntryDto;
export function dayEntryDto(entry: RunEntry): RunEntryDto;
export function dayEntryDto(entry: EventEntry): EventEntryDto;
export function dayEntryDto(
  entry: TodoEntry | RunEntry,
): TodoEntryDto | RunEntryDto;
export function dayEntryDto(entry: DayEntry): DayEntryDto;
export function dayEntryDto(entry: DayEntry): DayEntryDto {
  const facts: DayEntryFactsDto = {
    title: entry.title,
    timeOfDay: entry.timeOfDay,
    plannedDurationMinutes: entry.plannedDurationMinutes,
    isOverdue: entry.overdue,
    dayPosition: entry.dayPosition,
    categoryName: entry.kind === 'event' ? null : entry.categoryName,
    categoryColor: entry.kind === 'event' ? null : entry.categoryColor,
    why: entry.kind === 'event' ? null : entry.why,
    campaign: entry.kind === 'event' ? null : entry.campaign,
  };
  if (entry.kind === 'todo') {
    const { todo } = entry;
    return {
      ...facts,
      type: 'todo',
      todoId: todo.id,
      parentId: todo.parentId ?? null,
      status: entry.open ? 'pending' : 'completed',
      scheduledDate: entry.scheduledDate,
      completedAt: todo.completedAt?.toISOString() ?? null,
      timerEligible: entry.timerEligible,
      focusBlock: todo.focusBlock ?? 'default',
      postponed: entry.postponed,
    };
  }
  if (entry.kind === 'event')
    return {
      ...facts,
      type: 'event',
      eventId: entry.event.id,
      status: entry.open ? 'pending' : 'completed',
      start: entry.event.start.toISOString(),
      end: entry.event.end.toISOString(),
    };
  return {
    ...facts,
    type: 'habit',
    habitId: entry.habit.id,
    occurrenceId: entry.run?.id ?? null,
    status: runStatus(entry.status),
    scheduledDate: entry.open ? entry.dueDate : entry.slotDate,
    moveUntil: entry.moveUntil,
    scheduleType: entry.scheduleType,
    timerEligible: entry.timerEligible,
    streak: entry.streak,
    monthChallenge: entry.monthChallenge,
    focusBlock: entry.habit.focusBlock ?? 'default',
    cue: entry.cue,
  };
}

/** A day entry only stands open, completed or skipped; never cancelled. */
function runStatus(status: HabitOccurrenceStatus): RunEntryDto['status'] {
  if (status === HabitOccurrenceStatus.PENDING) return 'pending';
  return status === HabitOccurrenceStatus.COMPLETED ? 'completed' : 'skipped';
}

/** What only Heute knows beside the entries, read for them. */
export type TodayFacts = {
  /** Titles of the quests' parents, by id: the goal a quest is a step towards. */
  parents: ReadonlyMap<number, string>;
  /** The goal each Daily counts towards in a period covering today, by habit. */
  habitGoals: ReadonlyMap<number, DayPlannerGoalDto>;
  /** Minutes logged on a quest or run today. */
  workedOn: (target: StopwatchTargetRef) => number;
};

/**
 * Heute's items: the quests and stored runs among `entries` on the wire,
 * each with the goal it serves and the minutes worked on it today. Events
 * go into Heute's own list; a run the schedule only forecasts never stands
 * on today (after `answerAsOfNow` every run of today is stored).
 */
export function todayItems(
  entries: readonly DayEntry[],
  today: TodayFacts,
): DayPlannerItemDto[] {
  return entries.flatMap((entry): DayPlannerItemDto[] => {
    if (entry.kind === 'todo') {
      const { parentId } = entry.todo;
      const parent =
        parentId === null ? undefined : today.parents.get(parentId);
      return [
        {
          ...dayEntryDto(entry),
          goal: parent
            ? { title: parent, completed: null, target: null, periodEnd: null }
            : null,
          workedMinutes: today.workedOn({ kind: 'todo', id: entry.todo.id }),
        },
      ];
    }
    if (entry.kind !== 'run' || !entry.run) return [];
    return [
      {
        ...dayEntryDto(entry),
        occurrenceId: entry.run.id,
        goal: today.habitGoals.get(entry.habit.id) ?? null,
        workedMinutes: today.workedOn({ kind: 'occurrence', id: entry.run.id }),
      },
    ];
  });
}
