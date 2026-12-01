import {
  Brackets,
  EntityManager,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
  Not,
} from 'typeorm';
import type { HabitChallenge } from '../habits/dto/habit-response.dto';
import { dayOf, daysBetween, endOfDay } from '../common/date/local-day';
import { HabitOccurrenceEntity } from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitScheduleVersionEntity } from '../habits/entities/habit-schedule-version.entity';
import { timeOfMinutes } from '../day-bests/day-best-rules';
import {
  challengeTally,
  challengeToday,
  donePercent,
  type ChallengeRun,
  type ChallengeTally,
  type ChallengeToday,
  type ChallengeWindow,
} from './challenge-progress';
import {
  challengeDay,
  challengeStatus,
  challengeWindow,
  closedAt,
  holdsDaily,
  isClosed,
  monthEnd,
  monthOf,
  needsAnswer,
} from './challenge-rules';
import type {
  ChallengeQuestion,
  MonthChallengeResponse,
} from './month-challenge.dto';
import { MonthChallengeEntity } from './month-challenge.entity';

/**
 * What the Monats-Challenge reads and writes beside its own endpoints:
 * counting a challenge from the Daily's runs, its result once closed
 * (`challengeResult`, stored once by `freezeResult`), and the running
 * challenge for Heute, the rows' marker, the reminder and the deletion of
 * its Daily. Callers hold the user's lock where they write.
 */

type Counted = { tally: ChallengeTally; today: ChallengeToday };

const NOTHING: Counted = {
  tally: { done: 0, missed: 0, remaining: 0 },
  today: { state: 'none' },
};

/**
 * The Daily's schedule versions and the runs that matter for the window:
 * those of its slots and those resolved in it (weekly targets count by the
 * day they were done).
 */
async function loadRuns(
  manager: EntityManager,
  habitId: number,
  window: ChallengeWindow,
): Promise<{ versions: HabitScheduleVersionEntity[]; runs: ChallengeRun[] }> {
  const versions = await manager
    .getRepository(HabitScheduleVersionEntity)
    .find({
      where: { habitId },
      order: { effectiveAt: 'ASC', id: 'ASC' },
    });
  const runs = await manager
    .getRepository(HabitOccurrenceEntity)
    .createQueryBuilder('occurrence')
    .select([
      'occurrence.id',
      'occurrence.scheduleVersionId',
      'occurrence.scheduledDate',
      'occurrence.movedToDate',
      'occurrence.status',
      'occurrence.resolvedDate',
    ])
    .where('"occurrence"."habitId" = :habitId', { habitId })
    .andWhere(
      new Brackets((query) =>
        query
          .where('"occurrence"."scheduledDate" BETWEEN :first AND :last')
          .orWhere('"occurrence"."resolvedDate" BETWEEN :first AND :last'),
      ),
      window,
    )
    .getMany();
  return { versions, runs };
}

/**
 * The tally of a challenge as of `now`, and today's run. Reads the pause
 * from `challenge.habit`, so callers load it; without it no run is open.
 */
export async function countChallenge(
  manager: EntityManager,
  challenge: MonthChallengeEntity,
  now: Date,
): Promise<Counted> {
  if (challenge.habitId === null) return NOTHING;
  const window = challengeWindow(challenge);
  const { versions, runs } = await loadRuns(manager, challenge.habitId, window);
  return {
    tally: challengeTally(versions, runs, window, now),
    today: challengeToday(versions, runs, window, now, {
      isActive: challenge.habit?.isActive === true,
    }),
  };
}

/** Whether the challenge is closed by `now` and its result not fixed yet. */
export function awaitsFreeze(
  challenge: MonthChallengeEntity,
  now: Date,
): boolean {
  return challenge.dueCount === null && isClosed(challenge, dayOf(now));
}

/** A closed challenge's result: done runs against the due runs that were decided. */
export type ChallengeResult = { done: number; due: number };

/**
 * The result of a closed challenge: the frozen one, else counted the way
 * freezing stores it, as of the moment it closed (`closedAt`: when it was
 * ended, else the end of its month), so the clock of the first read does
 * not change it. Runs still open when it was ended early count neither way.
 */
export async function challengeResult(
  manager: EntityManager,
  challenge: MonthChallengeEntity,
): Promise<ChallengeResult> {
  if (challenge.dueCount !== null)
    return { done: challenge.doneCount ?? 0, due: challenge.dueCount };
  const { tally } = await countChallenge(
    manager,
    challenge,
    closedAt(challenge),
  );
  return { done: tally.done, due: tally.done + tally.missed };
}

/**
 * Stores the result of a closed challenge once (`challengeResult`), so
 * later changes to the Daily's runs no longer move it. Returns whether it
 * wrote.
 */
export async function freezeResult(
  manager: EntityManager,
  challenge: MonthChallengeEntity,
  now: Date,
): Promise<boolean> {
  if (!awaitsFreeze(challenge, now)) return false;
  const { done, due } = await challengeResult(manager, challenge);
  challenge.doneCount = done;
  challenge.dueCount = due;
  await manager.update(MonthChallengeEntity, challenge.id, {
    doneCount: done,
    dueCount: due,
  });
  return true;
}

/**
 * Where a challenge stands as of `now`: once closed its result, nothing
 * left and no run today; before, its tally and today's run.
 */
export async function challengeStanding(
  manager: EntityManager,
  challenge: MonthChallengeEntity,
  now: Date,
): Promise<Counted> {
  if (!isClosed(challenge, dayOf(now)))
    return countChallenge(manager, challenge, now);
  const { done, due } = await challengeResult(manager, challenge);
  return {
    tally: { done, missed: due - done, remaining: 0 },
    today: { state: 'none' },
  };
}

/** What the API shows of a challenge, from where it stands (`challengeStanding`). */
export function challengeResponse(
  challenge: MonthChallengeEntity,
  today: string,
  counted: Counted,
): MonthChallengeResponse {
  const status = challengeStatus(challenge, today);
  const { tally } = counted;
  const total = tally.done + tally.missed + tally.remaining;
  const endDate = monthEnd(challenge.month);
  const running = status === 'running';
  return {
    id: challenge.id,
    month: challenge.month.slice(0, 7),
    startDate: challenge.startDate,
    endDate,
    habitId: challenge.habitId,
    title: challenge.habit?.title ?? challenge.title,
    reminderTime:
      challenge.reminderMinutes === null
        ? null
        : timeOfMinutes(challenge.reminderMinutes),
    status,
    endedAt: challenge.endedAt?.toISOString() ?? null,
    day: running
      ? challengeDay({ first: challenge.startDate, last: endDate }, today)
      : null,
    days: daysBetween(challenge.startDate, endDate) + 1,
    ...tally,
    total,
    percent: donePercent(tally.done, total),
    todayRun: running ? counted.today.state : 'none',
    todayOccurrenceId:
      running && counted.today.state === 'open'
        ? counted.today.occurrenceId
        : null,
    createdHabit: challenge.createdHabit,
    adoption: challenge.adoption,
    needsAnswer: needsAnswer(challenge, today),
  };
}

/**
 * The Dailies held by a challenge (to come, running, or closed and waiting
 * for the answer), each by its oldest such challenge.
 */
export async function challengeHolds(
  manager: EntityManager,
  userId: string,
  today: string,
): Promise<Map<number, HabitChallenge>> {
  const habitId = Not(IsNull());
  const challenges = await manager.getRepository(MonthChallengeEntity).find({
    where: [
      { userId, habitId, month: MoreThanOrEqual(monthOf(today)) },
      { userId, habitId, createdHabit: true, adoption: IsNull() },
    ],
    order: { month: 'ASC' },
  });
  const holds = new Map<number, HabitChallenge>();
  for (const challenge of challenges)
    if (holdsDaily(challenge, today) && !holds.has(challenge.habitId!))
      holds.set(challenge.habitId!, {
        id: challenge.id,
        month: challenge.month.slice(0, 7),
        needsAnswer: needsAnswer(challenge, today),
      });
  return holds;
}

/**
 * The oldest closed challenge still waiting for "in den Alltag
 * übernehmen?", with its result (`challengeResult`; a read, the freeze
 * itself is stored by the challenge's own routes).
 */
export async function openQuestion(
  manager: EntityManager,
  userId: string,
  now: Date,
): Promise<ChallengeQuestion | null> {
  const today = dayOf(now);
  const challenge = (
    await manager.getRepository(MonthChallengeEntity).find({
      where: {
        userId,
        createdHabit: true,
        adoption: IsNull(),
        habitId: Not(IsNull()),
      },
      relations: { habit: true },
      order: { month: 'ASC' },
    })
  ).find((item) => needsAnswer(item, today));
  if (!challenge) return null;
  const { done, due } = await challengeResult(manager, challenge);
  return {
    id: challenge.id,
    title: challenge.habit?.title ?? challenge.title,
    month: challenge.month.slice(0, 7),
    done,
    due,
    percent: donePercent(done, due),
  };
}

/** The challenge running today (`challengePhase` in SQL): this month's, begun, not ended, its Daily there. */
export function findRunningChallenge(
  manager: EntityManager,
  userId: string,
  today: string,
): Promise<MonthChallengeEntity | null> {
  return manager.getRepository(MonthChallengeEntity).findOne({
    where: {
      userId,
      month: monthOf(today),
      startDate: LessThanOrEqual(today),
      endedAt: IsNull(),
      habitId: Not(IsNull()),
    },
    relations: { habit: true },
  });
}

/**
 * The running challenge with its progress as of `now`, for Heute. The
 * caller has brought the Daily's runs up to `now` (the day planner does).
 */
export async function runningChallengeResponse(
  manager: EntityManager,
  userId: string,
  now: Date,
): Promise<MonthChallengeResponse | null> {
  const today = dayOf(now);
  const challenge = await findRunningChallenge(manager, userId, today);
  if (!challenge) return null;
  return challengeResponse(
    challenge,
    today,
    await countChallenge(manager, challenge, now),
  );
}

/** The Dailies carrying the running challenge (at most one), for the marker. */
export async function challengeHabitIds(
  manager: EntityManager,
  userId: string,
  today: string,
): Promise<Set<number>> {
  const running = await findRunningChallenge(manager, userId, today);
  return new Set(running?.habitId ? [running.habitId] : []);
}

/**
 * Where the challenge of `day`'s month stood at the end of that day (now,
 * when it is today): the runs done of those decided by then. For the
 * Wochenrückblick; null without a challenge begun by then or with its Daily
 * deleted.
 */
export async function challengeAsOf(
  manager: EntityManager,
  userId: string,
  day: string,
  now: Date,
): Promise<{ title: string; done: number; due: number } | null> {
  const challenge = await manager.getRepository(MonthChallengeEntity).findOne({
    where: { userId, month: monthOf(day) },
    relations: { habit: true },
  });
  if (!challenge || challenge.habitId === null || challenge.startDate > day)
    return null;
  const window = challengeWindow(challenge);
  if (day < window.last) window.last = day;
  const at = day < dayOf(now) ? endOfDay(day) : now;
  const { versions, runs } = await loadRuns(manager, challenge.habitId, window);
  const { done, missed } = challengeTally(versions, runs, window, at);
  return {
    title: challenge.habit?.title ?? challenge.title,
    done,
    due: done + missed,
  };
}

/**
 * A Daily is deleted: its challenges stay in the history under its title,
 * a running one ends now with its result frozen; one not begun yet goes.
 */
export async function closeChallengesOfHabit(
  manager: EntityManager,
  habit: { id: number; userId: string; title: string },
  now: Date,
): Promise<void> {
  const repository = manager.getRepository(MonthChallengeEntity);
  const today = dayOf(now);
  for (const challenge of await repository.findBy({
    userId: habit.userId,
    habitId: habit.id,
  })) {
    if (!challenge.endedAt && today < challenge.startDate) {
      await repository.delete(challenge.id);
      continue;
    }
    if (!isClosed(challenge, today)) challenge.endedAt = now;
    await freezeResult(manager, challenge, now);
    await repository.update(challenge.id, {
      endedAt: challenge.endedAt,
      title: habit.title,
      habitId: null,
    });
  }
}
