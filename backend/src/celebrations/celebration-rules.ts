import type { Refusal } from '../common/refusal';
import { addDays, weekdayOf } from '../common/date/local-day';
import { Weekday } from '../habits/enums/weekday.enum';
import { WEEKDAY_ORDER, type WorkHoursRange } from '../nudges/nudge-rules';
import { coverage, type WorkInterval } from '../work-logs/work-time';

/**
 * Celebrations (docs/celebrations.md): a day done, the day's work goal
 * reached, a campaign completed. A moment celebrates a whole, never one
 * quest, and comes at most once (The Earned-Moment Rule).
 */

/** The two occasions of a day; a campaign has its own mark. */
export type DayOccasion = 'day' | 'work-goal';
export const DAY_OCCASIONS: readonly DayOccasion[] = ['day', 'work-goal'];

/**
 * Where one occasion of today stands. `shown` wins over everything: once
 * the moment came, it never comes again that day, even when a tick taken
 * back opens the day again.
 */
export type MomentState =
  | { kind: 'off'; reason: MomentOff }
  | { kind: 'open' }
  | { kind: 'due' }
  | { kind: 'shown' };

export type MomentOff =
  /** Switched off in Einstellungen. */
  | 'switched-off'
  /** Nothing is planned for today (the day), or no goal today (the work goal). */
  | 'nothing-planned'
  /** A free day: „Heute frei“ or an Auszeit. Only the work goal rests. */
  | 'day-off';

/**
 * A weekday's goal in minutes; a weekday without one is free. `custom`:
 * typed by the person, so it stays when the Arbeitszeit moves; otherwise
 * Einstellungen keep it at the length of the Arbeitszeit. Goals stored
 * before the flag existed have none (docs/celebrations.md).
 */
export type WorkGoal = { weekday: Weekday; minutes: number; custom?: boolean };

/** One day may ask for at most a whole day. */
export const MAX_WORK_GOAL_MINUTES = 24 * 60;

/** Heute's day as `tallyOfEntries` in the frontend counts it (DESIGN.md › Zählregel des Tages). */
export type DayTally = {
  completed: number;
  open: number;
  carriedOver: number;
  skipped: number;
};

export function tallyOf(
  items: readonly {
    status: 'pending' | 'completed' | 'skipped';
    isOverdue: boolean;
  }[],
): DayTally {
  const tally: DayTally = { completed: 0, open: 0, carriedOver: 0, skipped: 0 };
  for (const item of items) {
    if (item.status === 'completed') tally.completed += 1;
    else if (item.status === 'skipped') tally.skipped += 1;
    else tally[item.isOverdue ? 'carriedOver' : 'open'] += 1;
  }
  return tally;
}

/**
 * Tag geschafft: everything planned for today is done. A skipped run
 * keeps the day from it; what waits from earlier days does not count.
 */
export function dayReached(tally: DayTally): boolean | 'nothing-planned' {
  if (tally.completed + tally.open + tally.skipped === 0)
    return 'nothing-planned';
  return tally.open === 0 && tally.skipped === 0 && tally.completed > 0;
}

/** Combines a switch, the mark and whether it is reached into one state. */
export function momentState(input: {
  enabled: boolean;
  shown: boolean;
  reached: boolean | MomentOff;
}): MomentState {
  if (input.shown) return { kind: 'shown' };
  if (!input.enabled) return { kind: 'off', reason: 'switched-off' };
  if (typeof input.reached === 'string')
    return { kind: 'off', reason: input.reached };
  return input.reached ? { kind: 'due' } : { kind: 'open' };
}

/** A version of the goals, valid from its day until the next one. */
export type WorkGoalVersion = { validFrom: string; goals: WorkGoal[] };

/**
 * The goals that hold on `day`: the latest version that began on or
 * before it. Before the first version there is none (never set up).
 */
export function goalsOn(
  versions: readonly WorkGoalVersion[],
  day: string,
): WorkGoal[] | null {
  let found: WorkGoalVersion | null = null;
  for (const version of versions)
    if (
      version.validFrom <= day &&
      (!found || version.validFrom > found.validFrom)
    )
      found = version;
  return found ? found.goals : null;
}

/** The goal of `day` in minutes; null on a free weekday or a day off. */
export function goalOfDay(
  goals: readonly WorkGoal[] | null,
  day: string,
  dayOff: boolean,
): number | null {
  if (dayOff || !goals) return null;
  return goals.find((goal) => goal.weekday === weekdayOf(day))?.minutes ?? null;
}

const MINUTE_MS = 60_000;

/**
 * When the day's measured time reached `goalMinutes`, or when it will
 * while the stopwatch runs on. `intervals` are the day's stretches up to
 * now, the running one included; overlap counts once. A goal counts as
 * reached as soon as the shown minutes say so (rounded like
 * `workedMinutes`).
 */
export function goalTiming(
  intervals: WorkInterval[],
  goalMinutes: number,
  now: Date,
  running: boolean,
): { reachedAt: Date } | { reachesAt: Date } | null {
  const needed = goalMinutes * MINUTE_MS - MINUTE_MS / 2;
  let covered = 0;
  for (const [interval, share] of [...coverage(intervals)].sort(
    ([a], [b]) => a.startedAt.getTime() - b.startedAt.getTime(),
  )) {
    if (covered + share >= needed) {
      const end = interval.endedAt.getTime();
      return { reachedAt: new Date(end - (covered + share - needed)) };
    }
    covered += share;
  }
  if (!running) return null;
  return { reachesAt: new Date(now.getTime() + (needed - covered)) };
}

/** Why goals cannot be stored; null when they can. */
export function workGoalsRefusal(goals: readonly WorkGoal[]): Refusal | null {
  const seen = new Set<Weekday>();
  for (const goal of goals) {
    if (seen.has(goal.weekday))
      return { status: 400, message: 'Pro Wochentag geht ein Arbeitsziel.' };
    seen.add(goal.weekday);
  }
  return null;
}

/** Monday first, as Einstellungen show them. */
export function sortedGoals(goals: readonly WorkGoal[]): WorkGoal[] {
  return [...goals]
    .map(({ weekday, minutes, custom }) =>
      custom === undefined
        ? { weekday, minutes }
        : { weekday, minutes, custom },
    )
    .sort(
      (a, b) =>
        WEEKDAY_ORDER.indexOf(a.weekday) - WEEKDAY_ORDER.indexOf(b.weekday),
    );
}

const minutesOf = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/**
 * The first proposal: the length of each weekday's work hours from the
 * reminders against distraction (docs/nudges.md), to the minute.
 */
export function suggestedGoals(
  workHours: readonly WorkHoursRange[],
): WorkGoal[] {
  return sortedGoals(
    workHours.flatMap(({ weekday, from, to }) => {
      const minutes = Math.min(
        minutesOf(to) - minutesOf(from),
        MAX_WORK_GOAL_MINUTES,
      );
      return minutes > 0 ? [{ weekday, minutes }] : [];
    }),
  );
}

/**
 * The week review's figure „Arbeitsziel an 4 von 5 Tagen“: days with a
 * goal that are over, and today once it is reached; days ahead do not
 * count yet. Null without any such day.
 */
export function goalDays(
  days: readonly {
    date: string;
    goalMinutes: number | null;
    workedMinutes: number;
  }[],
  today: string,
): { reached: number; days: number } | null {
  let reached = 0;
  let counted = 0;
  for (const day of days) {
    if (day.goalMinutes === null || day.date > today) continue;
    const met = day.workedMinutes >= day.goalMinutes;
    if (day.date === today && !met) continue;
    counted += 1;
    if (met) reached += 1;
  }
  return counted ? { reached, days: counted } : null;
}

/** Every day from `from` to `to`, both included. */
export function daysFrom(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}
