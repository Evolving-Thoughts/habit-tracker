import { EntityManager } from 'typeorm';
import { refuseIf, type Refusal } from '../common/refusal';
import { HabitEntity } from './entities/habit.entity';

/**
 * When a Daily happens as a situation instead of a clock time
 * (docs/routine-cues.md): right after another Daily, or in the person's
 * own words. What its cards show.
 */
export type Cue =
  | { kind: 'habit'; habitId: number; title: string }
  | { kind: 'text'; text: string };

/** A Daily's "Wann?": at most one of the three is set. */
export type When = {
  timeOfDay: string | null;
  cueHabitId: number | null;
  cueText: string | null;
};

/** What a Daily needs to know about the user's other Dailies for its cue. */
/** A Daily without a "Wann?". */
export const NO_WHEN: When = {
  timeOfDay: null,
  cueHabitId: null,
  cueText: null,
};

export type CueHabit = Pick<HabitEntity, 'id' | 'title' | 'cueHabitId'>;

export type HabitLink = { id: number; title: string };

export const MAX_CUE_TEXT_LENGTH = 80;

const WHEN_FIELDS = ['timeOfDay', 'cueHabitId', 'cueText'] as const;

/**
 * The "Wann?" after a change: a field left out stays, null clears it, and
 * one sent with a value clears the other two. Two sent with a value at once
 * are refused.
 */
export function nextWhen(current: When, change: Partial<When>): When | Refusal {
  const given = WHEN_FIELDS.filter(
    (field) => change[field] !== undefined && change[field] !== null,
  );
  if (given.length > 1)
    return {
      status: 400,
      message:
        'Ein Daily hat eine Uhrzeit, ein Daily davor oder eigene Worte, nicht mehreres davon.',
    };
  if (given.length === 1)
    return {
      timeOfDay: null,
      cueHabitId: null,
      cueText: null,
      [given[0]]: change[given[0]],
    };
  return {
    timeOfDay:
      change.timeOfDay === undefined ? current.timeOfDay : change.timeOfDay,
    cueHabitId:
      change.cueHabitId === undefined ? current.cueHabitId : change.cueHabitId,
    cueText: change.cueText === undefined ? current.cueText : change.cueText,
  };
}

/**
 * Whether `habitId` may follow `cueHabitId`: the cue must be one of the
 * user's Dailies, and not the Daily itself or one that (through a chain)
 * follows it. `habitId` is null for a Daily not stored yet, which nothing
 * can follow.
 */
export function cueRefusal(
  habit: { id: number; title: string } | null,
  cueHabitId: number,
  habits: readonly CueHabit[],
): Refusal | null {
  const cueOf = new Map(habits.map((item) => [item.id, item.cueHabitId]));
  if (!cueOf.has(cueHabitId))
    return { status: 400, message: 'Dieses Daily gibt es nicht.' };
  if (habit === null) return null;
  const seen = new Set<number>();
  for (
    let at: number | null | undefined = cueHabitId;
    at !== null && at !== undefined && !seen.has(at);
    at = cueOf.get(at)
  ) {
    if (at === habit.id)
      return {
        status: 400,
        message: `Dieses Daily hängt schon hinter „${habit.title}“.`,
      };
    seen.add(at);
  }
  return null;
}

/** A Daily's cue as its cards show it; a habit cue only while that Daily is there. */
export function cueOf(
  habit: { cueHabitId?: number | null; cueText?: string | null },
  titles: ReadonlyMap<number, string>,
): Cue | null {
  if (habit.cueHabitId !== null && habit.cueHabitId !== undefined) {
    const title = titles.get(habit.cueHabitId);
    return title === undefined
      ? null
      : { kind: 'habit', habitId: habit.cueHabitId, title };
  }
  return habit.cueText ? { kind: 'text', text: habit.cueText } : null;
}

/** The Daily a run follows in the order of the day (day-order.ts); null for none. */
export function followedHabit(cue: Cue | null | undefined): number | null {
  return cue?.kind === 'habit' ? cue.habitId : null;
}

/** The Daily `habit` follows and the Dailies that follow it, by title. */
export function cueLinks(
  habit: { id: number; cueHabitId: number | null },
  habits: readonly CueHabit[],
): { cueHabit: HabitLink | null; followers: HabitLink[] } {
  const cue = habits.find((item) => item.id === habit.cueHabitId);
  return {
    cueHabit: cue ? { id: cue.id, title: cue.title } : null,
    followers: habits
      .filter((item) => item.cueHabitId === habit.id)
      .map(({ id, title }) => ({ id, title })),
  };
}

/**
 * The own words a follower keeps when its cue Daily is deleted:
 * "nach <title>", cut to the length own words may have.
 */
export function keptCueText(title: string): string {
  const text = `nach ${title.trim()}`;
  return text.length <= MAX_CUE_TEXT_LENGTH
    ? text
    : `${text.slice(0, MAX_CUE_TEXT_LENGTH - 1).trimEnd()}…`;
}

/** The user's Dailies (not deleted) with what their cues need. */
export function loadCueHabits(
  manager: EntityManager,
  userId: string,
): Promise<CueHabit[]> {
  return manager.getRepository(HabitEntity).find({
    select: { id: true, title: true, cueHabitId: true },
    where: { userId },
    order: { id: 'ASC' },
  });
}

/** Each habit's cue, from one read of the user's Dailies. */
export async function loadCues(
  manager: EntityManager,
  userId: string,
): Promise<(habit: Parameters<typeof cueOf>[0]) => Cue | null> {
  const titles = new Map(
    (await loadCueHabits(manager, userId)).map(({ id, title }) => [id, title]),
  );
  return (habit) => cueOf(habit, titles);
}

/**
 * Checks a new cue Daily for `habit` (null while it is created) and throws
 * the refusal as 400.
 */
export async function assertCue(
  manager: EntityManager,
  userId: string,
  habit: { id: number; title: string } | null,
  cueHabitId: number | null,
): Promise<void> {
  if (cueHabitId === null) return;
  refuseIf(cueRefusal(habit, cueHabitId, await loadCueHabits(manager, userId)));
}

/**
 * Before `habit` is deleted: its followers keep "nach <title>" as their
 * own words, so nothing they said is lost.
 */
export async function releaseFollowers(
  manager: EntityManager,
  habit: { id: number; userId: string; title: string },
): Promise<void> {
  await manager
    .getRepository(HabitEntity)
    .update(
      { userId: habit.userId, cueHabitId: habit.id },
      { cueHabitId: null, cueText: keptCueText(habit.title) },
    );
}
