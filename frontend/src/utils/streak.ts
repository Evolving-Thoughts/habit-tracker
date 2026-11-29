import type {
  ProgressMode,
  StreakLevel,
  StreakProgress,
} from "../types/streak";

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
export function streakSummary(streak: Streak | null | undefined): string | null {
  if (!streak || streak.best < 1) return null;
  return `${counted(streak.current, streak.unit)} in Folge · Rekord ${counted(
    streak.best,
    streak.unit,
  )}`;
}

/** What a progress mark stands for: a series level, or the strength. */
export type ProgressMark = StreakLevel | "strength";

/**
 * Each level's (and the strength's) name and icon; its colour is the token
 * `--color-level-<mark>` (class `level-mark--<mark>`). Colour, icon and name
 * always come together (DESIGN.md › Never-Colour-Alone).
 */
export const PROGRESS_MARKS: Record<
  ProgressMark,
  {
    name: string;
    icon: "level-strict" | "level-normal" | "level-easy" | "strength";
  }
> = {
  strict: { name: "Streng", icon: "level-strict" },
  normal: { name: "Normal", icon: "level-normal" },
  easy: { name: "Locker", icon: "level-easy" },
  strength: { name: "Stärke", icon: "strength" },
};

/** The mode and level a streak carries; older answers mean the series on Normal. */
export function progressOf(streak: Pick<StreakProgress, "mode" | "level">): {
  mode: ProgressMode;
  level: StreakLevel;
} {
  return { mode: streak.mode ?? "streak", level: streak.level ?? "normal" };
}

/** What a card says about a Daily's progress, as its mark and words. */
export type ProgressParts = {
  mark: ProgressMark;
  text: string;
  /** Normal's jokers: "1 Joker"; null without one. */
  jokers: string | null;
};

/**
 * What the Daily's mode uses, and nothing else: the series by its level
 * ("12 in Folge", Locker "6 Wochen in Folge", Streng "23 in Folge ·
 * Streng", Normal with "1 Joker"), the strength ("Stärke 72"), or nothing
 * for the mode none. `record` adds the best series, for the Dailies list.
 */
export function progressParts(
  streak: StreakProgress | null | undefined,
  { record = false }: { record?: boolean } = {},
): ProgressParts | null {
  if (!streak) return null;
  const { mode, level } = progressOf(streak);
  if (mode === "none") return null;
  if (mode === "strength")
    return streak.strength == null
      ? null
      : { mark: "strength", text: `Stärke ${streak.strength}`, jokers: null };
  const series = record ? streakSummary(streak) : streakLine(streak);
  if (!series) return null;
  const jokers = level === "normal" ? (streak.jokers ?? 0) : 0;
  return {
    mark: level,
    text: level === "strict" ? `${series} · Streng` : series,
    jokers: jokers > 0 ? `${jokers} Joker` : null,
  };
}
