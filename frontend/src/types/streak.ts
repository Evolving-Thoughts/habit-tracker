/** What a Daily's cards show: its series by level, its strength, or nothing. */
export type ProgressMode = "streak" | "strength" | "none";
/** Streng, Normal, Locker. */
export type StreakLevel = "strict" | "normal" | "easy";

/**
 * A Daily's progress as the server counts it (backend habits/streaks.ts,
 * docs/streaks.md). The Dranbleiben fields are optional until the cards
 * show them.
 */
export type StreakProgress = {
  current: number;
  best: number;
  unit: "runs" | "weeks";
  mode?: ProgressMode;
  level?: StreakLevel;
  /** Jokers held, 0 to 2 (Normal only). */
  jokers?: number;
  /** A series that would end and awaits a decision (POST /habits/:id/held-series). */
  held?: {
    since: string;
    from: StreakLevel;
    /** The easier level that keeps it; null: only end (or strength). */
    keepLevel: StreakLevel | null;
  } | null;
  /** 0 to 100 while the mode is strength, else null. */
  strength?: number | null;
  /** First day Locker may go up to Normal; null while not Locker. */
  raiseFrom?: string | null;
};
