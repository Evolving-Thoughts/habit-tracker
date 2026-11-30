import { EntityManager, In } from 'typeorm';
import { midnightInTimeZone } from '../common/date/date-only.utils';
import { addDays, DateRange, dayOf, weekRange } from '../common/date/local-day';
import { HabitOccurrenceEntity } from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitOccurrenceStatus as Status } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { HabitScheduleVersionEntity } from './entities/habit-schedule-version.entity';
import { HabitScheduleType } from './enums/habit-schedule-type.enum';
import { loadAbsenceRanges } from '../absences/absence-store';
import { loadSeriesChanges } from './progress/progress-store';
import type { ProgressMode, StreakLevel } from './progress/progress-rules';
import {
  series,
  type HeldSeries,
  type SeriesChange,
  type SeriesUnit,
} from './progress/series';
import {
  strengthTrail,
  type StrengthStep,
  type StrengthTrail,
} from './progress/strength';
import { expiresAt } from './scheduling/schedule-rules';

/**
 * A Daily's progress as its cards show it: the series (Serie) by its level,
 * or its strength. See docs/streaks.md for the rule.
 */
export type Streak = {
  mode: ProgressMode;
  /** The level in force now (`streakLevel`). */
  level: StreakLevel;
  /** The series now; 0 unless the mode is `streak`. */
  current: number;
  best: number;
  /** What it counts: runs, or weeks on Locker or while the rhythm is a weekly goal. */
  unit: StreakUnit;
  /** Jokers held, 0–2 (Normal only). */
  jokers: number;
  /** A series that would end and awaits a decision. */
  held: HeldSeries | null;
  /** The level, 0–100, while the mode is `strength`, else null. */
  strength: number | null;
  /** The level's last 14 counted units, oldest first; null outside it. */
  strengthSteps: StrengthStep[] | null;
  /** Misses in a row at the end of the level's units; 0 outside it. */
  missesInARow: number;
  /** The level once today's run (or this week's) is done; null if none is open. */
  strengthIfDone: number | null;
  /** The first day Locker may go up to Normal; null while not Locker. */
  raiseFrom: string | null;
  recentDays?: { date: string; state: DayState }[];
};
export type StreakUnit = 'runs' | 'weeks';

export const NO_STREAK: Streak = {
  mode: 'streak',
  level: 'normal',
  current: 0,
  best: 0,
  unit: 'runs',
  jokers: 0,
  held: null,
  strength: null,
  strengthSteps: null,
  missesInARow: 0,
  strengthIfDone: null,
  raiseFrom: null,
};

/** Level steps a card shows: the last two weeks of a daily rhythm. */
const SHOWN_STEPS = 14;

type StreakOccurrence = Pick<
  HabitOccurrenceEntity,
  'scheduleVersionId' | 'scheduledDate' | 'status' | 'resolvedDate'
>;

type DayState = 'done' | 'missed' | 'open' | 'skipped' | 'free';
const dayPriority: DayState[] = ['free', 'skipped', 'open', 'missed', 'done'];

/**
 * A skipped run was skipped by hand only while it could still be done: the
 * scheduler skips a run on or after the day its window closed (a missed run),
 * a person only before. Both store the status `skipped` with the day it
 * happened, so the day tells them apart, for old runs too.
 */
function skippedByHand(
  version: HabitScheduleVersionEntity,
  occurrence: StreakOccurrence,
): boolean {
  if (occurrence.resolvedDate === null) return true;
  return (
    occurrence.resolvedDate <
    dayOf(expiresAt(version, occurrence.scheduledDate))
  );
}

const within = (day: string, ranges: DateRange[]) =>
  ranges.some((range) => range.startDate <= day && day <= range.endDate);

type RunOutcome = 'done' | 'missed' | 'skipped' | 'neutral';

/**
 * A run of a fixed rhythm (interval or weekdays), at its slot. Inside an
 * Auszeit only a done run counts; anything else is neutral.
 */
function runUnit(
  version: HabitScheduleVersionEntity,
  occurrence: StreakOccurrence,
  now: Date,
  absences: DateRange[],
): { kind: 'run'; at: string; outcome: RunOutcome; everyDays: number } {
  const at = occurrence.scheduledDate;
  const outcome = runOutcome(version, occurrence, now);
  return {
    kind: 'run',
    at,
    outcome: outcome !== 'done' && within(at, absences) ? 'neutral' : outcome,
    everyDays: everyDays(version),
  };
}

/** Days from one run to the next on average: the interval, or 7 / weekdays. */
function everyDays(version: HabitScheduleVersionEntity): number {
  if (version.type === HabitScheduleType.INTERVAL)
    return Math.max(1, version.intervalDays ?? 1);
  return 7 / Math.max(1, version.weekdays?.length ?? 7);
}

function runOutcome(
  version: HabitScheduleVersionEntity,
  occurrence: StreakOccurrence,
  now: Date,
): RunOutcome {
  switch (occurrence.status) {
    case Status.COMPLETED:
      return 'done';
    case Status.SKIPPED:
      return skippedByHand(version, occurrence) ? 'skipped' : 'missed';
    case Status.PENDING:
      // Still open (today's run, or one carried over within its window).
      return expiresAt(version, occurrence.scheduledDate) <= now
        ? 'missed'
        : 'neutral';
    default:
      // Cancelled by a schedule change, a reached weekly goal or a second run
      // on a day already done: it was never due as such.
      return 'neutral';
  }
}

/**
 * The weeks of a weekly goal, with their completions. A week is settled
 * (can be missed) once it is over, the goal covered all of it and no
 * Auszeit touched it. A week without any run (the Daily was paused) is no
 * unit at all.
 */
function weekUnits(
  entries: {
    version: HabitScheduleVersionEntity;
    occurrence: StreakOccurrence;
  }[],
  today: string,
  absences: DateRange[],
): SeriesUnit[] {
  const weeks = new Map<
    string,
    { versions: HabitScheduleVersionEntity[]; completed: number }
  >();
  const weekOf = (day: string) => {
    const monday = weekRange(day).startDate;
    let week = weeks.get(monday);
    if (!week) {
      week = { versions: [], completed: 0 };
      weeks.set(monday, week);
    }
    return week;
  };
  for (const { version, occurrence } of entries) {
    const completed =
      occurrence.status === Status.COMPLETED &&
      occurrence.resolvedDate !== null;
    const week = weekOf(
      completed ? occurrence.resolvedDate! : occurrence.scheduledDate,
    );
    if (completed) week.completed += 1;
    if (!week.versions.includes(version)) week.versions.push(version);
  }
  return [...weeks].map(([monday, week]) => {
    const sunday = addDays(monday, 6);
    const target = Math.max(
      1,
      ...week.versions.map((version) => version.weeklyTarget ?? 1),
    );
    const starts = midnightInTimeZone(monday);
    const ends = midnightInTimeZone(addDays(monday, 7));
    const partial = week.versions.some(
      (version) =>
        version.effectiveAt > starts ||
        (version.endsAt !== null && version.endsAt < ends),
    );
    const away = absences.some(
      (range) => range.startDate <= sunday && monday <= range.endDate,
    );
    return {
      kind: 'week',
      at: sunday,
      completions: week.completed,
      target,
      settled: today > sunday && !partial && !away,
    };
  });
}

/**
 * The progress of one Daily from all its runs and schedule versions, as of
 * `now` (Berlin days), judged by the levels of its history (`changes`,
 * oldest first) with its Auszeiten (`absences`) neutral. A weekly goal
 * counts weeks instead of runs. See `series` and `strength` for the rules.
 */
export function habitStreak(
  versions: HabitScheduleVersionEntity[],
  occurrences: StreakOccurrence[],
  now: Date,
  {
    changes = [],
    absences = [],
    includeRecentDays = false,
  }: {
    changes?: SeriesChange[];
    absences?: DateRange[];
    includeRecentDays?: boolean;
  } = {},
): Streak {
  const byId = new Map(versions.map((version) => [version.id, version]));
  const units: SeriesUnit[] = [];
  const today = dayOf(now);
  const recent = new Map<string, DayState>();
  if (includeRecentDays) {
    for (let offset = -13; offset <= 0; offset++)
      recent.set(addDays(today, offset), 'free');
  }
  function mark(date: string, state: DayState): void {
    const existing = recent.get(date);
    if (existing && dayPriority.indexOf(state) > dayPriority.indexOf(existing))
      recent.set(date, state);
  }
  const weekly: {
    version: HabitScheduleVersionEntity;
    occurrence: StreakOccurrence;
  }[] = [];
  for (const occurrence of occurrences) {
    const version = byId.get(occurrence.scheduleVersionId);
    if (!version) continue;
    if (version.type === HabitScheduleType.WEEKLY_TARGET) {
      weekly.push({ version, occurrence });
      if (includeRecentDays && occurrence.status === Status.COMPLETED)
        mark(occurrence.resolvedDate ?? occurrence.scheduledDate, 'done');
    } else {
      const unit = runUnit(version, occurrence, now, absences);
      units.push(unit);
      if (includeRecentDays && occurrence.status !== Status.CANCELLED)
        mark(unit.at, dayState(unit.outcome, occurrence));
    }
  }
  units.push(...weekUnits(weekly, today, absences));

  const progress = series(units, changes, today);
  const level =
    progress.mode === 'strength'
      ? levelOf(units, changes[0]?.day ?? null, today)
      : null;
  const streak: Streak = {
    ...progress,
    unit: progress.level === 'easy' ? 'weeks' : streakUnit(versions, now),
    strength: level?.value ?? null,
    strengthSteps: level?.steps.slice(-SHOWN_STEPS) ?? null,
    missesInARow: level?.missesInARow ?? 0,
    strengthIfDone: level?.ifDone ?? null,
  };
  if (includeRecentDays)
    streak.recentDays = Array.from(recent, ([date, state]) => ({
      date,
      state,
    }));
  return streak;
}

/** The level and what it would be once today's open run (or week) is done. */
function levelOf(
  units: SeriesUnit[],
  legacyBefore: string | null,
  today: string,
): StrengthTrail & { ifDone: number | null } {
  const trail = strengthTrail(units, legacyBefore);
  const open = units.findIndex((unit) =>
    unit.kind === 'run'
      ? unit.at === today && unit.outcome === 'neutral'
      : addDays(unit.at, -6) <= today &&
        today <= unit.at &&
        unit.completions < unit.target,
  );
  if (open < 0) return { ...trail, ifDone: null };
  const done = units.map((unit, index): SeriesUnit => {
    if (index !== open) return unit;
    return unit.kind === 'run'
      ? { ...unit, outcome: 'done' }
      : { ...unit, completions: unit.completions + 1 };
  });
  return { ...trail, ifDone: strengthTrail(done, legacyBefore).value };
}

/**
 * A run's mark in the strip. A skip by hand stays `skipped`; a run in an
 * Auszeit that was not done marks nothing.
 */
function dayState(outcome: RunOutcome, occurrence: StreakOccurrence): DayState {
  if (outcome === 'done' || outcome === 'missed' || outcome === 'skipped')
    return outcome;
  if (occurrence.status === Status.PENDING) return 'open';
  return 'free';
}

/** Weeks while the rhythm in force (else the first one) is a weekly goal. */
function streakUnit(
  versions: HabitScheduleVersionEntity[],
  now: Date,
): StreakUnit {
  const usable = versions
    .filter((version) => version.cancelledAt === null)
    .sort((a, b) => a.effectiveAt.getTime() - b.effectiveAt.getTime());
  const started = usable.filter((version) => version.effectiveAt <= now);
  const rhythm = started[started.length - 1] ?? usable[0];
  return rhythm?.type === HabitScheduleType.WEEKLY_TARGET ? 'weeks' : 'runs';
}

/**
 * The progress of each of the habits, from one read of their versions,
 * runs (only the columns the rule needs), history and Auszeiten.
 */
export async function loadStreaks(
  manager: EntityManager,
  habitIds: number[],
  now: Date,
  includeRecentDays = false,
): Promise<Map<number, Streak>> {
  const ids = [...new Set(habitIds)];
  const result = new Map<number, Streak>();
  if (!ids.length) return result;
  const versions = await manager
    .getRepository(HabitScheduleVersionEntity)
    .find({
      where: { habitId: In(ids) },
    });
  const occurrences = await manager.getRepository(HabitOccurrenceEntity).find({
    select: {
      id: true,
      habitId: true,
      scheduleVersionId: true,
      scheduledDate: true,
      status: true,
      resolvedDate: true,
    },
    where: { habitId: In(ids) },
  });
  const changes = await loadSeriesChanges(manager, ids);
  const absences = await loadAbsenceRanges(manager, ids);
  for (const id of ids)
    result.set(
      id,
      habitStreak(
        versions.filter((version) => version.habitId === id),
        occurrences.filter((occurrence) => occurrence.habitId === id),
        now,
        {
          changes: changes.get(id) ?? [],
          absences: absences.get(id) ?? [],
          includeRecentDays,
        },
      ),
    );
  return result;
}
