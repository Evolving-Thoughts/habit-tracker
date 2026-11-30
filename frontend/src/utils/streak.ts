import type { ProgressMode, Difficulty, StreakProgress } from "../types/streak";

/** A Daily's series (Serie) as the server counts it (habits/streaks.ts). */
export type Streak = { current: number; best: number; unit: "runs" | "weeks" };

/** "23" runs, "6 Wochen": a series length in its measure. */
export function counted(value: number, unit: Streak["unit"]): string {
  if (unit === "runs") return String(value);
  return `${value} ${value === 1 ? "Woche" : "Wochen"}`;
}

/**
 * "12 in Folge" (weeks: "3 Wochen in Folge") for a Daily's row in Heute,
 * Plan and Fokus; null without a running series, so a row with none says
 * nothing rather than a zero.
 */
export function streakLine(streak: Streak | null | undefined): string | null {
  if (!streak || streak.current < 1) return null;
  return `${counted(streak.current, streak.unit)} in Folge`;
}

/**
 * "12 in Folge · Rekord 21" for the Dailies list. A broken series is a
 * number like any other ("0 in Folge · Rekord 21"), never a warning; a Daily
 * that never had one says nothing.
 */
export function streakSummary(
  streak: Streak | null | undefined,
): string | null {
  if (!streak || streak.best < 1) return null;
  return `${counted(streak.current, streak.unit)} in Folge · Rekord ${counted(
    streak.best,
    streak.unit,
  )}`;
}

/** What a progress mark stands for: a series difficulty, or the level. */
export type ProgressMark = Difficulty | "level";

/**
 * Each difficulty's (and the level's) name and icon; its colour is the
 * token `--color-difficulty-<mark>` (the level's `--color-level`), drawn
 * by the class `progress-mark--<mark>`. Colour, icon and name always come
 * together (DESIGN.md › Never-Colour-Alone).
 */
export const PROGRESS_MARKS: Record<
  ProgressMark,
  {
    name: string;
    icon:
      | "difficulty-hardcore"
      | "difficulty-adventure"
      | "difficulty-relaxed"
      | "level";
  }
> = {
  hardcore: { name: "Hardcore", icon: "difficulty-hardcore" },
  adventure: { name: "Abenteuer", icon: "difficulty-adventure" },
  relaxed: { name: "Entspannt", icon: "difficulty-relaxed" },
  level: { name: "Level", icon: "level" },
};

/** The mode and difficulty a streak carries; older answers mean the series on Abenteuer. */
export function progressOf(
  streak: Pick<StreakProgress, "mode" | "difficulty">,
): {
  mode: ProgressMode;
  difficulty: Difficulty;
} {
  return {
    mode: streak.mode ?? "streak",
    difficulty: streak.difficulty ?? "adventure",
  };
}

/** What a card says about a Daily's progress, as its mark and words. */
export type ProgressParts = {
  mark: ProgressMark;
  text: string;
  /** Abenteuer's jokers: "1 Joker"; null without one. */
  jokers: string | null;
};

/**
 * What the Daily's mode uses, and nothing else: the series by its
 * difficulty ("12 in Folge", Entspannt "6 Wochen in Folge", Hardcore
 * "23 in Folge · Hardcore", Abenteuer with "1 Joker"), the level
 * ("Level 72"), or nothing for the mode none. `record` adds the best
 * series, for the Dailies list.
 */
export function progressParts(
  streak: StreakProgress | null | undefined,
  { record = false }: { record?: boolean } = {},
): ProgressParts | null {
  if (!streak) return null;
  const { mode, difficulty } = progressOf(streak);
  if (mode === "none") return null;
  if (mode === "level")
    return streak.level == null
      ? null
      : { mark: "level", text: `Level ${streak.level}`, jokers: null };
  const series = record ? streakSummary(streak) : streakLine(streak);
  if (!series) return null;
  const jokers = difficulty === "adventure" ? (streak.jokers ?? 0) : 0;
  return {
    mark: difficulty,
    text: difficulty === "hardcore" ? `${series} · Hardcore` : series,
    jokers: jokers > 0 ? `${jokers} Joker` : null,
  };
}
