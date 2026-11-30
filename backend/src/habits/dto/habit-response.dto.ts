import type { Campaign } from '../../todos/todo-ancestry';
import type { InheritedWhy } from '../../todos/todo-hierarchy';
import type { Streak } from '../streaks';
import type { HabitLink } from '../cue';
import type { ProgressChangeResponse } from '../progress/progress-store';
import type { ProgressMode, Difficulty } from '../progress/progress-rules';
import type { FocusBlockOverride } from '../../focus-blocks/focus-block-rules';
import { HabitScheduleType } from '../enums/habit-schedule-type.enum';
import { MissedOccurrencePolicy } from '../enums/missed-occurrence-policy.enum';
import { Weekday } from '../enums/weekday.enum';

export type ScheduleRuleResponse =
  | {
      type: HabitScheduleType.INTERVAL;
      intervalDays: number;
      missedOccurrencePolicy: MissedOccurrencePolicy;
    }
  | {
      type: HabitScheduleType.FIXED_WEEKDAYS;
      weekdays: Weekday[];
      missedOccurrencePolicy: MissedOccurrencePolicy;
    }
  | {
      type: HabitScheduleType.WEEKLY_TARGET;
      weeklyTarget: number;
    };

export type ScheduleVersionResponse = {
  id: number;
  effectiveFrom: string;
  effectiveAt: string;
  endsAt: string | null;
  cancelledAt: string | null;
  firstDueDate: string | null;
  schedule: ScheduleRuleResponse;
};

export type HabitResponseDto = {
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
  /** Fokus-Sperre: the default rule, always or never. */
  focusBlock: FocusBlockOverride;
  timerOccurrenceId: number | null;
  timerDurationMinutes: number | null;
  id: number;
  title: string;
  categoryId: number | null;
  /** The habit's own reason. */
  why: string | null;
  /** The campaign it names (a top-level todo); null when it names none. */
  campaignId: number | null;
  /**
   * The campaign it works towards, for its chip: the named one, else the one
   * of the goal counting it today.
   */
  campaign: Campaign | null;
  /** What it takes over (named campaign, else counting goal) if it has none. */
  inheritedWhy: InheritedWhy | null;
  isActive: boolean;
  currentSchedule: ScheduleVersionResponse | null;
  upcomingSchedule: ScheduleVersionResponse | null;
  /** What its cards show: the series, the level or nothing. */
  progressMode: ProgressMode;
  /** The series' difficulty: Hardcore, Abenteuer or Entspannt. */
  difficulty: Difficulty;
  /** Every change of mode and difficulty, oldest first. */
  progressHistory: ProgressChangeResponse[];
  /** The series by its difficulty, or the level (see streaks.ts). */
  streak: Streak;
  /** It carries this month's running Monats-Challenge (the rows' marker). */
  monthChallenge: boolean;
  /**
   * The Monats-Challenge holding it: to come, running, or closed and still
   * waiting for "in den Alltag übernehmen?". The Dailies show it only in
   * that challenge's card then. Null otherwise.
   */
  inChallenge: HabitChallenge | null;
};

export type HabitChallenge = {
  id: number;
  /** "YYYY-MM". */
  month: string;
  /** Closed and waiting for the answer. */
  needsAnswer: boolean;
};
