/**
 * How often a quest was put off (docs/dranbleiben.md › 3,
 * docs/postponed-quests.md). A planned day counts at most once: the quest
 * was planned for it, the day is today or earlier, and it ended without
 * the quest done, because the quest moved to a later day (any route) or
 * was left behind. Done, deleted or back in the Questlog starts over.
 *
 * Counting happens in two places that agree, so no job has to run at
 * midnight:
 * - on write (`afterMove`): leaving a day of today or earlier for a later
 *   day stores that day as counted (`postponedThrough`);
 * - on read (`postponedOf`): a quest still open on a day before today
 *   counts that day too, until a move stores it.
 * Only the quest's current day can be uncounted, so one stored day
 * (`postponedThrough`) keeps every day to one count.
 */
export type PostponeFields = {
  /** Days counted and stored so far. */
  postponedCount: number;
  /** The first planned day of the stretch; null while nothing counted. */
  postponedSince: string | null;
  /** The last day counted, so no day counts twice. */
  postponedThrough: string | null;
  /** The count at which the question was last answered. */
  postponeAskedAt: number | null;
};

/** What a quest says about it: shown on the card, asked before a move. */
export type Postponed = {
  /** Days put off, as of today. */
  count: number;
  /** Its first planned day of the stretch. */
  since: string;
  /**
   * The count a move to a later day would bring, when that move should
   * ask first; null when it should not.
   */
  question: number | null;
};

export const NO_POSTPONE: PostponeFields = {
  postponedCount: 0,
  postponedSince: null,
  postponedThrough: null,
  postponeAskedAt: null,
};

/** From this count on, a move asks first; after an answer, three more. */
export const ASK_FROM = 3;
export const ASK_AGAIN_AFTER = 3;

type PlannedQuest = PostponeFields & {
  scheduledDate: string | null;
  completed: boolean;
};

function uncounted(day: string, fields: PostponeFields): boolean {
  return fields.postponedThrough === null || day > fields.postponedThrough;
}

/** The quest's day ended while it was still open on it, and is not stored yet. */
function leftBehind(quest: PlannedQuest, today: string): boolean {
  return (
    !quest.completed &&
    quest.scheduledDate !== null &&
    quest.scheduledDate < today &&
    uncounted(quest.scheduledDate, quest)
  );
}

/** A move to a later day now would count today, the quest's own day. */
function moveCountsToday(quest: PlannedQuest, today: string): boolean {
  return (
    !quest.completed && quest.scheduledDate === today && uncounted(today, quest)
  );
}

/** Whether a move that brings the count to `next` asks first. */
export function asks(next: number, askedAt: number | null): boolean {
  return (
    next >= ASK_FROM && (askedAt === null || next >= askedAt + ASK_AGAIN_AFTER)
  );
}

/** The count a move to a later day would bring now. */
export function countAfterMove(quest: PlannedQuest, today: string): number {
  return (
    quest.postponedCount +
    (leftBehind(quest, today) || moveCountsToday(quest, today) ? 1 : 0)
  );
}

/** What the quest says as of `today`; null while it was never put off. */
export function postponedOf(
  quest: PlannedQuest,
  today: string,
): Postponed | null {
  if (quest.completed) return null;
  const pending = leftBehind(quest, today);
  const count = quest.postponedCount + (pending ? 1 : 0);
  const since = quest.postponedSince ?? (pending ? quest.scheduledDate : null);
  if (count === 0 || since === null) return null;
  // Only a quest due by today is put off by a move; a later day is no
  // day that ends without it.
  const due = quest.scheduledDate !== null && quest.scheduledDate <= today;
  const next = countAfterMove(quest, today);
  return {
    count,
    since,
    question: due && asks(next, quest.postponeAskedAt) ? next : null,
  };
}

/**
 * The fields after the quest went from day `from` to `to` (null: the
 * Questlog). Back in the Questlog starts over; leaving a day of today or
 * earlier for a later one counts that day once.
 */
export function afterMove(
  fields: PostponeFields,
  from: string | null,
  to: string | null,
  today: string,
): PostponeFields {
  if (to === null) return NO_POSTPONE;
  const kept = pick(fields);
  if (from === null || from > today || to <= from || !uncounted(from, kept))
    return kept;
  return {
    ...kept,
    postponedCount: kept.postponedCount + 1,
    postponedSince: kept.postponedSince ?? from,
    postponedThrough: from,
  };
}

/** The question was answered: it waits for three more. */
export function answered(quest: PlannedQuest, today: string): PostponeFields {
  return { ...pick(quest), postponeAskedAt: countAfterMove(quest, today) };
}

function pick(fields: PostponeFields): PostponeFields {
  const { postponedCount, postponedSince, postponedThrough, postponeAskedAt } =
    fields;
  return { postponedCount, postponedSince, postponedThrough, postponeAskedAt };
}
