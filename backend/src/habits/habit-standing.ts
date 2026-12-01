import { EntityManager, In } from 'typeorm';
import { loadAbsenceRanges } from '../absences/absence-store';
import { dayOf } from '../common/date/local-day';
import { HabitOccurrenceEntity } from '../habit-occurrences/entities/habit-occurrence.entity';
import {
  challengeHolds,
  findRunningChallenge,
} from '../month-challenges/challenge-store';
import { monthEnd } from '../month-challenges/challenge-rules';
import {
  loadTodoAncestry,
  type Campaign,
  type TodoAncestry,
} from '../todos/todo-ancestry';
import type { InheritedWhy } from '../todos/todo-hierarchy';
import { cueLinks, loadCueHabits, type CueHabit, type HabitLink } from './cue';
import type { HabitChallenge } from './dto/habit-response.dto';
import { HabitEntity } from './entities/habit.entity';
import { HabitScheduleVersionEntity } from './entities/habit-schedule-version.entity';
import {
  loadProgressChanges,
  type ProgressChangeResponse,
} from './progress/progress-store';
import { habitStreak, NO_STREAK, type Streak } from './streaks';

/**
 * Where a Daily stands as of now, beside its own fields: its series or
 * level, the campaign it works towards, the reason it takes over, its
 * history of modes and difficulties, the Daily it follows and those
 * following it, whether it carries the running Monats-Challenge and which
 * challenge holds it.
 */
export type HabitStanding = {
  streak: Streak;
  campaign: Campaign | null;
  inheritedWhy: InheritedWhy | null;
  progressHistory: ProgressChangeResponse[];
  /** It carries this month's running Monats-Challenge (the marker). */
  monthChallenge: boolean;
  /** The Monats-Challenge holding it: to come, running, or waiting for the answer. */
  inChallenge: HabitChallenge | null;
  cueHabit: HabitLink | null;
  followers: HabitLink[];
};

/** The standing of the habits one read loaded. */
export class HabitStandings {
  constructor(
    private readonly streaks: ReadonlyMap<number, Streak>,
    private readonly histories: ReadonlyMap<number, ProgressChangeResponse[]>,
    /** The todo tree as of today, which the campaigns and reasons come from. */
    readonly ancestry: TodoAncestry,
    private readonly challenge: { habitId: number; month: string } | null,
    private readonly holds: ReadonlyMap<number, HabitChallenge>,
    /** The user's Dailies (retired ones too), for the cue links. */
    private readonly cueHabits: readonly CueHabit[],
    private readonly today: string,
  ) {}

  of(habitId: number): HabitStanding {
    return {
      streak: this.streaks.get(habitId) ?? NO_STREAK,
      campaign: this.ancestry.habitCampaign(habitId),
      inheritedWhy: this.ancestry.inheritedHabitWhy(habitId),
      progressHistory: this.histories.get(habitId) ?? [],
      monthChallenge: this.carriesChallengeOn(habitId, this.today),
      inChallenge: this.holds.get(habitId) ?? null,
      ...cueLinks(
        {
          id: habitId,
          cueHabitId:
            this.cueHabits.find(({ id }) => id === habitId)?.cueHabitId ?? null,
        },
        this.cueHabits,
      ),
    };
  }

  /**
   * Whether a run of the habit on `date` counts for the running
   * Monats-Challenge: the challenge's Daily, within its month.
   */
  carriesChallengeOn(habitId: number, date: string): boolean {
    const { challenge } = this;
    return (
      challenge?.habitId === habitId &&
      challenge.month <= date &&
      date <= monthEnd(challenge.month)
    );
  }
}

/**
 * The standing of these habits as of `now`, in one read of their versions,
 * runs (only the columns the series needs), progress history, Auszeiten,
 * the challenges and the user's Dailies (for the cue links). `recentDays`
 * adds the 14-day strip of the Dailies screen to each series; `ancestry`
 * spares a second read of the todo tree when the caller has it.
 */
export async function loadHabitStandings(
  manager: EntityManager,
  userId: string,
  habitIds: readonly number[],
  now: Date,
  options: { recentDays?: boolean; ancestry?: TodoAncestry } = {},
): Promise<HabitStandings> {
  const today = dayOf(now);
  const ids = [...new Set(habitIds)];
  const ancestry =
    options.ancestry ?? (await loadTodoAncestry(manager, userId, today));
  const challenge = await findRunningChallenge(manager, userId, today);
  const running =
    challenge?.habitId != null
      ? { habitId: challenge.habitId, month: challenge.month }
      : null;
  if (!ids.length)
    return new HabitStandings(
      new Map(),
      new Map(),
      ancestry,
      running,
      new Map(),
      [],
      today,
    );

  const versions = await manager
    .getRepository(HabitScheduleVersionEntity)
    .find({ where: { habitId: In(ids) } });
  const occurrences = await manager.getRepository(HabitOccurrenceEntity).find({
    select: {
      id: true,
      habitId: true,
      scheduleVersionId: true,
      scheduledDate: true,
      status: true,
      resolvedDate: true,
      skippedBy: true,
    },
    where: { habitId: In(ids) },
  });
  const pausedAt = new Map(
    (
      await manager.getRepository(HabitEntity).find({
        select: { id: true, pausedAt: true },
        where: { id: In(ids) },
        withDeleted: true,
      })
    ).map((habit) => [habit.id, habit.pausedAt]),
  );
  const changes = await loadProgressChanges(manager, ids);
  const absences = await loadAbsenceRanges(manager, ids);
  const streaks = new Map(
    ids.map((id) => [
      id,
      habitStreak(
        versions.filter((version) => version.habitId === id),
        occurrences.filter((occurrence) => occurrence.habitId === id),
        now,
        {
          changes: changes.series.get(id) ?? [],
          absences: absences.get(id) ?? [],
          pausedAt: pausedAt.get(id) ?? null,
          includeRecentDays: options.recentDays ?? false,
        },
      ),
    ]),
  );
  return new HabitStandings(
    streaks,
    changes.history,
    ancestry,
    running,
    await challengeHolds(manager, userId, today),
    await loadCueHabits(manager, userId),
    today,
  );
}
