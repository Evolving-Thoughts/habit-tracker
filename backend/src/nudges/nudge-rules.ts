import type { Refusal } from '../common/refusal';
import type { DayPlannerItemDto } from '../day-planner/dto/day-planner-response.dto';
import { Weekday } from '../habits/enums/weekday.enum';

/**
 * Nudges against procrastination (docs/nudges.md): the rules the server
 * decides. The phone decides the rest (allowance and escalation, see
 * NudgePolicy.java), because only it knows which app is in front.
 */

/** One range of a weekday, "HH:mm" to "HH:mm", the end not included. */
export type WorkHoursRange = { weekday: Weekday; from: string; to: string };

export const WEEKDAY_ORDER: readonly Weekday[] = [
  Weekday.MONDAY,
  Weekday.TUESDAY,
  Weekday.WEDNESDAY,
  Weekday.THURSDAY,
  Weekday.FRIDAY,
  Weekday.SATURDAY,
  Weekday.SUNDAY,
];

/** Why work hours cannot be stored; null when they can. */
export function workHoursRefusal(
  ranges: readonly WorkHoursRange[],
): Refusal | null {
  const seen = new Set<Weekday>();
  for (const range of ranges) {
    if (seen.has(range.weekday))
      return { status: 400, message: 'Pro Wochentag geht eine Arbeitszeit.' };
    seen.add(range.weekday);
    if (range.from >= range.to)
      return {
        status: 400,
        message: 'Die Arbeitszeit muss nach ihrem Beginn enden.',
      };
  }
  return null;
}

/** Monday first, as Einstellungen show them. */
export function sortedWorkHours(
  ranges: readonly WorkHoursRange[],
): WorkHoursRange[] {
  return [...ranges]
    .map(({ weekday, from, to }) => ({ weekday, from, to }))
    .sort(
      (a, b) =>
        WEEKDAY_ORDER.indexOf(a.weekday) - WEEKDAY_ORDER.indexOf(b.weekday),
    );
}

/** Whether `timeOfDay` ("HH:mm") on `weekday` lies within the work hours. */
export function withinWorkHours(
  ranges: readonly WorkHoursRange[],
  weekday: Weekday,
  timeOfDay: string,
): boolean {
  return ranges.some(
    (range) =>
      range.weekday === weekday &&
      range.from <= timeOfDay &&
      timeOfDay < range.to,
  );
}

/**
 * The hours the nudges watch: their own once set (an empty list is none at
 * all), else the Arbeitszeit. The work start reminder and the work goal's
 * proposal always read the Arbeitszeit.
 */
export function reminderHours(settings: {
  workHours: readonly WorkHoursRange[];
  nudgeHours: readonly WorkHoursRange[] | null;
}): readonly WorkHoursRange[] {
  return settings.nudgeHours ?? settings.workHours;
}

/** Setting hours switches nudges on; the switch can turn them off. */
export function nudgesActive(settings: {
  enabled: boolean;
  workHours: readonly WorkHoursRange[];
  nudgeHours: readonly WorkHoursRange[] | null;
}): boolean {
  return settings.enabled && reminderHours(settings).length > 0;
}

/** How long an appointment without a planned duration is its turn. */
export const DEFAULT_APPOINTMENT_MINUTES = 30;

export type FocusTarget = {
  kind: 'todo' | 'occurrence';
  id: number;
  title: string;
};

function targetOf(item: DayPlannerItemDto): FocusTarget {
  return item.type === 'todo'
    ? { kind: 'todo', id: item.todoId, title: item.title }
    : { kind: 'occurrence', id: item.occurrenceId, title: item.title };
}

function minutesOf(timeOfDay: string): number {
  const [hours, minutes] = timeOfDay.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Today's focus card, by the rule Heute uses (`arrangeToday` and
 * `currentItem` in frontend/src/utils/today-agenda.ts): what the stopwatch
 * is on while it is open; else, once the day has a stored order, its first
 * open item; else the appointment whose turn it is (the one that began
 * last), else the first open item without a time. `items` come in Heute's
 * order (`sortInDay`); `now` is minutes since midnight in Berlin.
 */
export function focusOf(
  items: readonly DayPlannerItemDto[],
  now: number,
  timer: { kind: 'todo' | 'occurrence'; id: number } | null,
): FocusTarget | null {
  const open = items.filter((item) => item.status === 'pending');
  const onStopwatch = timer
    ? open.find((item) =>
        timer.kind === 'todo'
          ? item.type === 'todo' && item.todoId === timer.id
          : item.type === 'habit' && item.occurrenceId === timer.id,
      )
    : undefined;
  if (onStopwatch) return targetOf(onStopwatch);
  const pending = open.filter((item) => !item.isOverdue);
  if (pending.some((item) => item.dayPosition != null))
    return pending[0] ? targetOf(pending[0]) : null;
  let running: { item: DayPlannerItemDto; start: number } | null = null;
  for (const item of pending) {
    if (!item.timeOfDay) continue;
    const start = minutesOf(item.timeOfDay);
    const end =
      start + (item.plannedDurationMinutes ?? DEFAULT_APPOINTMENT_MINUTES);
    if (start > now || now >= end) continue;
    if (!running || start > running.start) running = { item, start };
  }
  if (running) return targetOf(running.item);
  const queued = pending.find((item) => !item.timeOfDay);
  return queued ? targetOf(queued) : null;
}
