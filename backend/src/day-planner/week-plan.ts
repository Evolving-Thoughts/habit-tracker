import { BadRequestException } from '@nestjs/common';
import { addDays } from '../common/date/local-day';
import { HabitOccurrenceStatus } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { historyRange } from '../history/history-range';
import type { DayEntry } from './day-entries';
import type {
  WeekPlanDayDto,
  WeekPlanEntryDto,
  WeekPlanHabitEntryDto,
} from './dto/week-plan.dto';

/** The most days one read of the board answers. */
export const MAX_PLAN_DAYS = 31;

/** `days` consecutive days from `from`, the columns of the board. */
export function planDates(from: string, days: number): string[] {
  if (!Number.isInteger(days) || days < 1 || days > MAX_PLAN_DAYS)
    throw new BadRequestException(`The plan covers 1 to ${MAX_PLAN_DAYS} days`);
  historyRange(from, 'day');
  const dates = Array.from({ length: days }, (_, index) =>
    addDays(from, index),
  );
  // The last day must also be a supported date.
  historyRange(dates[dates.length - 1], 'day');
  return dates;
}

/** What one read of the board shows: its days and what was left behind. */
export type ArrangedPlan = {
  days: WeekPlanDayDto[];
  overdue: WeekPlanEntryDto[];
};

/**
 * The board from the day entries (`readDayEntries`, already in the order of
 * each day): every day lists its open entries, then what is already done.
 * What is open and overdue (the agenda carries it to today, as Heute's
 * Nachholen does) stands apart, earliest day first, whatever days are
 * shown. Entries outside the days are left out.
 */
export function arrangePlan(
  dates: readonly string[],
  entries: readonly DayEntry[],
): ArrangedPlan {
  const overdue = entries.filter((entry) => entry.overdue);
  const placed = entries.filter((entry) => !entry.overdue);
  return {
    days: dates.map((date) => {
      const own = placed.filter((entry) => entry.date === date);
      return {
        date,
        entries: [
          ...own.filter(({ open }) => open),
          ...own.filter(({ open }) => !open),
        ].map(planEntry),
      };
    }),
    overdue: overdue.map(planEntry),
  };
}

function planEntry(entry: DayEntry): WeekPlanEntryDto {
  const shared = {
    title: entry.title,
    timeOfDay: entry.timeOfDay,
    plannedDurationMinutes: entry.plannedDurationMinutes,
    isOverdue: entry.overdue,
  };
  if (entry.kind === 'todo')
    return {
      type: 'todo',
      todoId: entry.todo.id,
      status: entry.open ? 'pending' : 'completed',
      scheduledDate: entry.scheduledDate,
      postponed: entry.postponed,
      timerEligible: entry.timerEligible,
      campaign: entry.campaign,
      ...shared,
    };
  if (entry.kind === 'event')
    return {
      type: 'event',
      eventId: entry.event.id,
      status: entry.open ? 'pending' : 'completed',
      start: entry.event.start.toISOString(),
      end: entry.event.end.toISOString(),
      campaign: null,
      ...shared,
    };
  return {
    type: 'habit',
    habitId: entry.habit.id,
    occurrenceId: entry.run?.id ?? null,
    status: runStatus(entry.status),
    moveUntil: entry.moveUntil,
    timerEligible: entry.timerEligible,
    streak: entry.streak,
    monthChallenge: entry.monthChallenge,
    campaign: entry.campaign,
    cue: entry.cue,
    ...shared,
  };
}

function runStatus(
  status: HabitOccurrenceStatus,
): WeekPlanHabitEntryDto['status'] {
  if (status === HabitOccurrenceStatus.PENDING) return 'pending';
  return status === HabitOccurrenceStatus.COMPLETED ? 'completed' : 'skipped';
}
