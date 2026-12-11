import type { Cue, HabitLink } from "../types/cue";
import type { DayEntry, ItemEntry, RunEntry } from "./day-entry";
import type { HabitResponse } from "../types/habit";

/*
 * A Daily's "Wann?" (docs/routine-cues.md): a clock time, right after
 * another Daily, or the person's own words; at most one of them. The rules
 * of the editor field, the words cards say, the chain in Heute and what
 * follows once a cue is ticked.
 */

export type WhenChoice = "time" | "habit" | "text";

/** The field as it stands: the chosen segment and its value. */
export type WhenDraft = {
  choice: WhenChoice | null;
  /** HH:mm or "". */
  timeOfDay: string;
  cueHabitId: number | null;
  cueText: string;
};

/** What is sent: one value at most, null for the others. */
export type WhenValues = {
  timeOfDay: string | null;
  cueHabitId: number | null;
  cueText: string | null;
};

export const CUE_TEXT_MAX = 80;
export const CUE_SUGGESTIONS = [
  "nach dem Aufstehen",
  "nach dem Mittagessen",
  "wenn ich heimkomme",
] as const;

export function emptyWhen(): WhenDraft {
  return { choice: null, timeOfDay: "", cueHabitId: null, cueText: "" };
}

/** The field of a stored Daily: the segment of the value it holds. */
export function whenDraftOf(
  habit: Pick<HabitResponse, "timeOfDay" | "cueHabitId" | "cueText">,
): WhenDraft {
  if (habit.timeOfDay)
    return { ...emptyWhen(), choice: "time", timeOfDay: habit.timeOfDay };
  if (habit.cueHabitId !== null)
    return { ...emptyWhen(), choice: "habit", cueHabitId: habit.cueHabitId };
  if (habit.cueText)
    return { ...emptyWhen(), choice: "text", cueText: habit.cueText };
  return emptyWhen();
}

/**
 * A segment tapped: switching keeps the other values in the form, so
 * switching back finds them again (`whenValues` sends only the chosen one);
 * the pressed one tapped again empties all.
 */
export function chooseWhen(draft: WhenDraft, choice: WhenChoice): WhenDraft {
  return draft.choice === choice ? emptyWhen() : { ...draft, choice };
}

/** The values to send; throws the form's message for words that are too long. */
export function whenValues(draft: WhenDraft): WhenValues {
  const text = draft.choice === "text" ? draft.cueText.trim() : "";
  if (text.length > CUE_TEXT_MAX)
    throw new Error(
      `Die eigenen Worte dürfen höchstens ${CUE_TEXT_MAX} Zeichen haben.`,
    );
  return {
    timeOfDay:
      draft.choice === "time" && draft.timeOfDay ? draft.timeOfDay : null,
    cueHabitId: draft.choice === "habit" ? draft.cueHabitId : null,
    cueText: text || null,
  };
}

type CueCandidate = Pick<
  HabitResponse,
  "id" | "title" | "isActive" | "cueHabitId"
>;

/**
 * The Dailies `selfId` may follow: the active ones without itself and
 * without every Daily hanging behind it, directly or through a chain (the
 * server refuses a cycle). `chosenId` stays on offer while paused, so the
 * field keeps naming it. `selfId` is null for a Daily not stored yet.
 */
export function cueChoices(
  habits: readonly CueCandidate[],
  selfId: number | null,
  chosenId: number | null = null,
): HabitLink[] {
  const behind = new Set<number>();
  if (selfId !== null) {
    const queue = [selfId];
    while (queue.length) {
      const id = queue.shift()!;
      if (behind.has(id)) continue;
      behind.add(id);
      for (const habit of habits)
        if (habit.cueHabitId === id) queue.push(habit.id);
    }
  }
  return habits
    .filter(
      (habit) =>
        !behind.has(habit.id) && (habit.isActive || habit.id === chosenId),
    )
    .map(({ id, title }) => ({ id, title }));
}

/** Under "Nach welchem Daily?": where it will stand in Heute. */
export function cueHint(title: string, cueTitle: string): string {
  const own = title.trim();
  return own
    ? `In Heute steht „${own}“ direkt dahinter. An Tagen ohne „${cueTitle}“ steht es am Ende.`
    : `In Heute steht es direkt dahinter. An Tagen ohne „${cueTitle}“ steht es am Ende.`;
}

/** What a card says: "nach Zähneputzen", or the person's words as they are. */
export function cueWords(cue: Cue): string {
  return cue.kind === "habit" ? `nach ${cue.title}` : cue.text;
}

/** A Daily's cue as its cards read it. */
export function cueOfHabit(
  habit: Pick<HabitResponse, "cueHabit" | "cueText">,
): Cue | null {
  if (habit.cueHabit)
    return {
      kind: "habit",
      habitId: habit.cueHabit.id,
      title: habit.cueHabit.title,
    };
  return habit.cueText ? { kind: "text", text: habit.cueText } : null;
}

const MAX_FOLLOWER_LINES = 3;

/**
 * The own words a follower keeps when its cue Daily is deleted: "nach
 * <title>", cut to the length own words may have, as the server stores
 * them (`keptCueText` in backend/src/habits/cue.ts).
 */
function keptCueText(title: string): string {
  const text = `nach ${title.trim()}`;
  return text.length <= CUE_TEXT_MAX
    ? text
    : `${text.slice(0, CUE_TEXT_MAX - 1).trimEnd()}…`;
}

/**
 * The delete confirmation of a cue Daily: each follower keeps "nach
 * <title>" as its own words; at most three lines, then "und N weitere."
 */
export function keptCueLines(
  title: string,
  followers: readonly HabitLink[],
): string[] {
  const kept = keptCueText(title);
  const lines = followers
    .slice(0, MAX_FOLLOWER_LINES)
    .map(
      (follower) => `„${follower.title}“ behält „${kept}“ als eigene Worte.`,
    );
  const rest = followers.length - MAX_FOLLOWER_LINES;
  return rest > 0 ? [...lines, `und ${rest} weitere.`] : lines;
}

/** A row of a day's order as the chain reads it: a run's Daily and cue, else null. */
export type ChainRow = { habitId: number; cue: Cue | null } | null;

/**
 * Which rows of a day's order hang in a chain: a run right after its cue's
 * run, or right after another run of the same chain (Zähneputzen, Dehnen,
 * Tagesplan; or two followers of Zähneputzen in a row).
 */
export function chainLinks(rows: readonly ChainRow[]): boolean[] {
  let chain = new Set<number>();
  return rows.map((row) => {
    const linked =
      !!row && row.cue?.kind === "habit" && chain.has(row.cue.habitId);
    if (linked) chain.add(row.habitId);
    else chain = new Set(row ? [row.habitId] : []);
    return linked;
  });
}

/** A row of a day's order as a Questreihe reads it: a quest and its parent, else null. */
export type SeriesRow = { todoId: number; parentId: number | null } | null;

/**
 * Which rows of a day's order are steps of a Questreihe shown under it: a
 * quest right after its parent, or right after another step below that
 * parent (Umzug, Kisten packen, Wohnung putzen).
 */
export function seriesLinks(rows: readonly SeriesRow[]): boolean[] {
  let series = new Set<number>();
  return rows.map((row) => {
    const linked =
      !!row && row.parentId !== null && series.has(row.parentId);
    if (linked) series.add(row.todoId);
    else series = new Set(row ? [row.todoId] : []);
    return linked;
  });
}

/** Where a chained row's line stands: under the ring, or after a time column. */
export type ChainIndent = "ring" | "time";

/**
 * The rows of a day's list, top to bottom, that hang in a routine's chain
 * (`chainLinks`; a stored or forecast run counts) or under their quest in a
 * Questreihe (`seriesLinks`), and where their line stands: under the ring,
 * or after the time column when the head shows a time (`timed`). See
 * docs/routine-cues.md › Chain line.
 */
export function chainIndents<T extends DayEntry>(
  rows: readonly T[],
  timed: (row: T) => boolean,
): Map<T, ChainIndent> {
  const links = chainLinks(
    rows.map((row) =>
      row.kind === "run" || row.kind === "forecast"
        ? { habitId: row.habitId, cue: row.cue }
        : null,
    ),
  );
  const steps = seriesLinks(
    rows.map((row) =>
      row.kind === "quest"
        ? { todoId: row.todoId, parentId: row.parentId ?? null }
        : null,
    ),
  );
  const indents = new Map<T, ChainIndent>();
  let head: T | undefined;
  rows.forEach((row, index) => {
    if (!links[index] && !steps[index]) head = row;
    else indents.set(row, head && timed(head) ? "time" : "ring");
  });
  return indents;
}

/**
 * Whether `item` is a run whose cue Daily still has an open run in
 * `pending`: then the cue comes first, and the follower is not what is due.
 */
export function waitsForCue(
  item: ItemEntry,
  pending: readonly ItemEntry[],
): boolean {
  if (item.kind !== "run" || item.cue?.kind !== "habit") return false;
  const cueHabitId = item.cue.habitId;
  return pending.some(
    (other) =>
      other.kind === "run" &&
      other.habitId === cueHabitId &&
      other.status === "pending",
  );
}

/**
 * The first open run due today of a Daily that follows `cueHabitId`, in the
 * order of the day (`sequence`): what comes next once the cue is ticked.
 */
export function nextInRoutine(
  sequence: readonly ItemEntry[],
  cueHabitId: number,
): RunEntry | null {
  return (
    sequence.find(
      (item): item is RunEntry =>
        item.kind === "run" &&
        item.status === "pending" &&
        !item.isOverdue &&
        item.cue?.kind === "habit" &&
        item.cue.habitId === cueHabitId,
    ) ?? null
  );
}
