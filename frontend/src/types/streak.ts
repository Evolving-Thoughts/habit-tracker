/** What a Daily's cards show: its series by level, its level (Level), or nothing. */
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
  /** The Level, 0 to 100, while the mode is strength, else null. */
  strength?: number | null;
  /** The Level's last 14 counted units, oldest first; null outside it. */
  strengthSteps?: LevelStep[] | null;
  /** Misses in a row at the end of the Level's units; 0 outside it. */
  missesInARow?: number;
  /** The Level once today's run (or this week's) is done; null if none is open. */
  strengthIfDone?: number | null;
  /** First day Locker may go up to Normal; null while not Locker. */
  raiseFrom?: string | null;
};

/** One counted unit of the Level and what it did, rounded 0 to 100. */
export type LevelStep = {
  /** The unit's day (a week's Sunday). */
  at: string;
  outcome: "done" | "missed" | "partial";
  before: number;
  after: number;
};
