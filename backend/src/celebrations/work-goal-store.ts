import {
  Between,
  EntityManager,
  LessThanOrEqual,
  MoreThanOrEqual,
} from 'typeorm';
import { AbsenceEntity } from '../absences/absence.entities';
import { dayOf } from '../common/date/local-day';
import { NudgeDayOffEntity } from '../nudges/nudge.entities';
import { findOpenTimer } from '../timers/stopwatch-store';
import { MAX_SEGMENT_MS } from '../timers/timer-math';
import { logsOfDays } from '../work-logs/day-logs';
import {
  onDay,
  workedMinutes,
  type WorkInterval,
} from '../work-logs/work-time';
import { WorkGoalEntity } from './celebration.entities';
import {
  daysFrom,
  goalDays,
  goalOfDay,
  goalsOn,
  goalTiming,
  sortedGoals,
  type WorkGoal,
  type WorkGoalVersion,
} from './celebration-rules';

/*
 * The work goal's rows and the free days it rests on, read with the
 * caller's manager (Heute, the phone's reminders, the week review and the
 * celebrations read it from their own snapshot). Always one user's rows.
 */

/** A free day: „Heute frei“ from a nudge, or an Auszeit covering it. */
export async function isDayOff(
  manager: EntityManager,
  userId: string,
  day: string,
): Promise<boolean> {
  return (
    (await manager.existsBy(NudgeDayOffEntity, { userId, date: day })) ||
    (await manager.existsBy(AbsenceEntity, {
      userId,
      startDate: LessThanOrEqual(day),
      endDate: MoreThanOrEqual(day),
    }))
  );
}

/** The free days between `from` and `to`. */
export async function daysOffBetween(
  manager: EntityManager,
  userId: string,
  from: string,
  to: string,
): Promise<Set<string>> {
  const free = new Set<string>();
  const taken = await manager.find(NudgeDayOffEntity, {
    where: { userId, date: Between(from, to) },
  });
  for (const { date } of taken) free.add(date);
  const absences = await manager.find(AbsenceEntity, {
    where: {
      userId,
      startDate: LessThanOrEqual(to),
      endDate: MoreThanOrEqual(from),
    },
  });
  for (const absence of absences)
    for (const day of daysFrom(
      absence.startDate > from ? absence.startDate : from,
      absence.endDate < to ? absence.endDate : to,
    ))
      free.add(day);
  return free;
}

export async function workGoalVersions(
  manager: EntityManager,
  userId: string,
): Promise<WorkGoalVersion[]> {
  const rows = await manager.find(WorkGoalEntity, {
    where: { userId },
    order: { validFrom: 'ASC' },
  });
  return rows.map(({ validFrom, goals }) => ({ validFrom, goals }));
}

/** The goals as they hold today; null while never set up. */
export async function currentGoals(
  manager: EntityManager,
  userId: string,
  today: string,
): Promise<WorkGoal[] | null> {
  return goalsOn(await workGoalVersions(manager, userId), today);
}

/**
 * Sets the goals from today on; days that are over keep theirs. Changing
 * them twice in a day overwrites that day's row.
 */
export async function setWorkGoals(
  manager: EntityManager,
  userId: string,
  today: string,
  goals: readonly WorkGoal[],
): Promise<void> {
  await manager
    .getRepository(WorkGoalEntity)
    .upsert({ userId, validFrom: today, goals: sortedGoals(goals) }, [
      'userId',
      'validFrom',
    ]);
}

/** Today's goal with the time measured so far and when it is (or will be) reached. */
export type TodayWorkGoal = {
  minutes: number;
  /** Logged today plus the running stretch. */
  workedMinutes: number;
  reachedAt: Date | null;
  reachesAt: Date | null;
};

/**
 * Today's work goal: every measured minute counts, whatever it was on
 * (campaign or not, quest or Daily), the running stopwatch included.
 * Null without a goal today (never set up, a free weekday, a day off).
 */
export async function todayWorkGoal(
  manager: EntityManager,
  userId: string,
  now: Date,
): Promise<TodayWorkGoal | null> {
  const today = dayOf(now);
  const minutes = goalOfDay(
    await currentGoals(manager, userId, today),
    today,
    await isDayOff(manager, userId, today),
  );
  if (minutes === null) return null;
  const intervals: WorkInterval[] = await logsOfDays(manager, userId, today);
  const timer = await findOpenTimer(manager, userId);
  const segmentStart =
    timer?.state === 'running' ? timer.segmentStartedAt : null;
  const segmentEnd = segmentStart
    ? Math.min(now.getTime(), segmentStart.getTime() + MAX_SEGMENT_MS)
    : null;
  if (segmentStart && segmentEnd !== null)
    intervals.push({ startedAt: segmentStart, endedAt: new Date(segmentEnd) });
  const timing = goalTiming(
    onDay(intervals, today),
    minutes,
    now,
    segmentEnd === now.getTime(),
  );
  return {
    minutes,
    workedMinutes: workedMinutes(intervals, today),
    reachedAt: timing && 'reachedAt' in timing ? timing.reachedAt : null,
    reachesAt: timing && 'reachesAt' in timing ? timing.reachesAt : null,
  };
}

/**
 * „Arbeitsziel an 4 von 5 Tagen“ for the days `from` to `to` (a week of
 * the review), each against the goal that held on it (`goalDays`).
 */
export async function goalDaysBetween(
  manager: EntityManager,
  userId: string,
  from: string,
  to: string,
  today: string,
): Promise<{ reached: number; days: number } | null> {
  const versions = await workGoalVersions(manager, userId);
  if (!versions.length) return null;
  const free = await daysOffBetween(manager, userId, from, to);
  const logs = await logsOfDays(manager, userId, from, to);
  return goalDays(
    daysFrom(from, to).map((date) => ({
      date,
      goalMinutes: goalOfDay(goalsOn(versions, date), date, free.has(date)),
      workedMinutes: workedMinutes(logs, date),
    })),
    today,
  );
}
