// ".js": the backend's contract check resolves these files as Node modules.
import type { ProgressMode, Difficulty, StreakProgress } from "./streak.js";
import type { HabitLink } from "./cue.js";

export type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export type MissedOccurrencePolicy = "carry_over" | "skip";

// Each rule contains only the fields that its schedule type accepts.
export type HabitScheduleRule =
  | {
      type: "interval";
      intervalDays: number;
      missedOccurrencePolicy: MissedOccurrencePolicy;
    }
  | {
      type: "fixed_weekdays";
      weekdays: Weekday[];
      missedOccurrencePolicy: MissedOccurrencePolicy;
    }
  | { type: "weekly_target"; weeklyTarget: number };

export type ScheduleVersionResponse = {
  id: number;
  effectiveFrom: string;
  effectiveAt: string;
  endsAt: string | null;
  cancelledAt: string | null;
  firstDueDate: string | null;
  schedule: HabitScheduleRule;
};

export type HabitResponse = {
  id: number;
  title: string;
  categoryId: number | null;
  /** The daily's own reason. */
  why: string | null;
  /** The campaign it names (a top-level quest); null when it names none. */
  campaignId: number | null;
  /**
   * The campaign it works towards, for its chip: the named one, else the one
   * of the quest counting it today. Same shape as TodoResponse["campaign"].
   */
  campaign: {
    id: number;
    title: string;
    color: string | null;
    icon: string | null;
  } | null;
  /**
   * What it takes over from its campaign, else from the quest counting it
   * today, if it has none.
   * Same shape as InheritedWhy in ./todo; the contract-checked type files
   * stay free of imports.
   */
  inheritedWhy: { text: string; fromId: number; fromTitle: string } | null;
  isActive: boolean;
  plannedDurationMinutes: number | null;
  timeOfDay: string | null;
  /** The Daily this one follows (docs/routine-cues.md); null for none. */
  cueHabitId: number | null;
  /** Its own words for when it happens; null for none. */
  cueText: string | null;
  /** The Daily it follows, by title. */
  cueHabit: HabitLink | null;
  /** The Dailies that follow this one, for the delete confirmation. */
  followers: HabitLink[];
  /** Fokus-Sperre: the default rule, always or never (see focus-block.ts). */
  focusBlock?: "default" | "always" | "never";
  timerOccurrenceId: number | null;
  timerDurationMinutes: number | null;
  currentSchedule: ScheduleVersionResponse | null;
  upcomingSchedule: ScheduleVersionResponse | null;
  /** What its cards show (Fortschritt); the series by default. */
  progressMode?: ProgressMode;
  /** The series' difficulty; Abenteuer by default. */
  difficulty?: Difficulty;
  /** Every change of mode and difficulty, oldest first. */
  progressHistory?: {
    mode: ProgressMode;
    difficulty: Difficulty;
    changedAt: string;
    reason: "chosen" | "kept_by_easier" | "new_hardcore_series" | "ended";
  }[];
  /** The series by its difficulty now and the longest ever, or the level. */
  streak: StreakProgress & {
    recentDays?: {
      date: string;
      state: "done" | "missed" | "open" | "skipped" | "free";
    }[];
  };
  /** It carries this month's running Monats-Challenge (the rows' marker). */
  monthChallenge?: boolean;
  /**
   * The Monats-Challenge holding it: to come, running, or closed and still
   * waiting for "in den Alltag übernehmen?". The Dailies show it only in
   * that challenge's card then, not again in its group.
   */
  inChallenge: {
    id: number;
    /** "YYYY-MM". */
    month: string;
    /** Closed and waiting for the answer. */
    needsAnswer: boolean;
  } | null;
};

export type UpdateHabitInput = {
  categoryId?: number | null;
  campaignId?: number | null;
  why?: string | null;
  plannedDurationMinutes?: number | null;
  timeOfDay?: string | null;
  /** A value clears `timeOfDay` and `cueText`. */
  cueHabitId?: number | null;
  /** Trimmed, 1–80 characters; a value clears `timeOfDay` and `cueHabitId`. */
  cueText?: string | null;
  title?: string;
  isActive?: boolean;
  focusBlock?: "default" | "always" | "never";
  progressMode?: ProgressMode;
  difficulty?: Difficulty;
  /** Starts a new Hardcore series; the only way onto Hardcore. */
  newSeries?: boolean;
};

export type ChangeHabitScheduleInput = {
  effectiveFrom?: string;
  schedule: HabitScheduleRule;
};

export type CreateHabitInput = {
  categoryId?: number | null;
  campaignId?: number | null;
  why?: string | null;
  plannedDurationMinutes?: number | null;
  timeOfDay?: string;
  /** At most one of `timeOfDay`, `cueHabitId`, `cueText`. */
  cueHabitId?: number | null;
  cueText?: string | null;
  focusBlock?: "default" | "always" | "never";
  title: string;
  startDate?: string;
  schedule: HabitScheduleRule;
  progressMode?: ProgressMode;
  difficulty?: Difficulty;
};

/** A Daily run as `GET /habit-occurrences/today` answers it (the fields read). */
export type HabitOccurrenceResponse = {
  id: number;
  habitId: number;
  scheduleVersionId: number;
  scheduledDate: string;
  movedToDate: string | null;
  status: "pending" | "completed" | "skipped" | "cancelled";
  resolvedDate: string | null;
  cancellationReason:
    | "schedule_changed"
    | "already_completed_today"
    | "weekly_target_reached"
    | null;
};
