import type { StreakProgress, LevelStep } from "../types/streak";
import { addDays } from "./date";
import { shortDate, weekdayName } from "./history";

/**
 * What the cards say about a Daily's level (docs/dranbleiben.md › Level):
 * how far it fell in the current row of misses, the short note that a row
 * costs more, the hint on Heute and the gain a completion brings. Exact
 * shares stay out of the words: what counts is that a row costs more.
 */

type LevelProgress = Pick<
  StreakProgress,
  "mode" | "level" | "levelSteps" | "missesInARow" | "levelIfDone"
>;

const inLevel = (streak: LevelProgress | null | undefined) =>
  streak?.mode === "level" && streak.level != null;

/** The fall since the current row of misses began. */
export type LevelDrop = {
  /** The level before the row's first miss. */
  from: number;
  /** Points lost since then. */
  points: number;
  /** The day of the row's first miss. */
  since: string;
};

/** Null without a row of misses, or when the row cost nothing. */
export function levelDrop(
  streak: LevelProgress | null | undefined,
): LevelDrop | null {
  if (!inLevel(streak)) return null;
  const steps = streak!.levelSteps ?? [];
  const row = streak!.missesInARow ?? 0;
  const first = row > 0 ? steps[steps.length - row] : undefined;
  if (!first) return null;
  const points = first.before - streak!.level!;
  return points > 0 ? { from: first.before, points, since: first.at } : null;
}

/** "seit gestern", "seit Mittwoch" within the week, else "seit 24. Nov.". */
function sinceText(day: string, today: string): string {
  if (day === addDays(today, -1)) return "seit gestern";
  if (day >= addDays(today, -6)) return `seit ${weekdayName(day)}`;
  return `seit ${shortDate(day)}`;
}

/** "14 seit Mittwoch" after the down arrow beside the level. */
export function levelDropText(drop: LevelDrop, today: string): string {
  return `${drop.points} ${sinceText(drop.since, today)}`;
}

/** "14 Punkte weniger seit Mittwoch": the arrow and its words, read aloud. */
export function levelDropLabel(drop: LevelDrop, today: string): string {
  const points = drop.points === 1 ? "Punkt" : "Punkte";
  return `${drop.points} ${points} weniger ${sinceText(drop.since, today)}`;
}

const inARowWord = (row: number) => (row === 2 ? "Zweimal" : "Mehrmals");

/** Under the bar from the second miss in a row on; null before. */
export function levelRowNote(
  streak: LevelProgress | null | undefined,
): string | null {
  const row = streak?.missesInARow ?? 0;
  if (!inLevel(streak) || row < 2) return null;
  return `${inARowWord(row)} in Folge kostet extra. Einmal auslassen ist okay, dranbleiben zählt.`;
}

/** On Heute's open run after a miss: it goes up again once done. */
export function levelTodayHint(
  streak: LevelProgress | null | undefined,
): string | null {
  const row = streak?.missesInARow ?? 0;
  if (!inLevel(streak) || row < 1) return null;
  const lead =
    row === 1
      ? "Einmal verpasst ist kein Problem."
      : `${inARowWord(row)} in Folge kostet extra.`;
  return `${lead} Heute erledigt, und es geht wieder aufwärts.`;
}

/** "Level 66 → 69" for the toast of a completion; null when it changes nothing. */
export function levelGainNote(
  streak: LevelProgress | null | undefined,
): string | null {
  if (!inLevel(streak) || streak!.levelIfDone == null) return null;
  if (streak!.levelIfDone === streak!.level) return null;
  return `Level ${streak!.level} → ${streak!.levelIfDone}`;
}

/** The rule in one line, at the end of the level's sheet. */
export const LEVEL_RULE = {
  lead: "Einmal verpassen ist kein Scheitern.",
  rest: "Mehrmals in Folge kostet mehr, denn dranbleiben schlägt Perfektion.",
} as const;

/** One row of the sheet's list, newest first. */
export type LevelRow = {
  day: string;
  text: string;
  from: number;
  to: number;
};

/** The last `count` steps, newest first, each with the misses in a row so far. */
export function levelRows(steps: LevelStep[], count = 4): LevelRow[] {
  let row = 0;
  const rows = steps.map((step) => {
    row =
      step.outcome === "missed" ? row + 1 : step.outcome === "done" ? 0 : row;
    const text =
      step.outcome === "done"
        ? "Erledigt"
        : step.outcome === "partial"
          ? "Teilweise geschafft"
          : row >= 2
            ? `Verpasst, ${inARowWord(row).toLowerCase()} in Folge`
            : "Verpasst";
    return { day: step.at, text, from: step.before, to: step.after };
  });
  return rows.slice(-count).reverse();
}
