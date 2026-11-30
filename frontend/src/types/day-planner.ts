// ".js": the backend's contract check resolves these files as Node modules.
import type {
  ChallengeQuestion,
  MonthChallenge,
} from "./month-challenge.js";
import type { Postponed } from "./postpone.js";
import type { StreakProgress } from "./streak.js";
import type { Cue } from "./cue.js";

export type TodoStatus = "pending" | "completed";

export type HabitOccurrenceStatus = "pending" | "completed" | "skipped";

export type HabitScheduleType = "interval" | "fixed_weekdays" | "weekly_target";

/** The goal an item serves: a todo's parent, or the goal counting a habit. */
export type DayPlannerGoal = {
  title: string;
  completed: number | null;
  target: number | null;
  periodEnd: string | null;
};

type DayPlannerItemContext = {
  dayPosition?: number | null;
  why: string | null;
  goal: DayPlannerGoal | null;
  /** The campaign the item works towards; null for a loose item. */
  /** Colour and icon are keys from `campaign.ts`. */
  campaign: {
    id: number;
    title: string;
    color: string | null;
    icon: string | null;
  } | null;
  workedMinutes: number;
};

export type DayPlannerTodoItem = {
  type: "todo";
  todoId: number;
  title: string;
  categoryName: string | null;
  /** A colour key from `campaign.ts`; null while the name picks one. */
  categoryColor: string | null;
  status: TodoStatus;
  scheduledDate: string;
  /** HH:mm of an appointment; null for a quest that only has its day. */
  timeOfDay: string | null;
  completedAt: string | null;
  plannedDurationMinutes: number | null;
  isOverdue: boolean;
  timerEligible: boolean;
  /** Fokus-Sperre: the quest's own choice (see focus-block.ts). */
  focusBlock?: "default" | "always" | "never";
  /** How often it was put off; null while never (see postpone.ts). */
  postponed?: Postponed | null;
} & DayPlannerItemContext;

export type DayPlannerHabitItem = {
  type: "habit";
  occurrenceId: number;
  plannedDurationMinutes: number | null;
  timeOfDay: string | null;
  habitId: number;
  title: string;
  categoryName: string | null;
  /** A colour key from `campaign.ts`; null while the name picks one. */
  categoryColor: string | null;
  status: HabitOccurrenceStatus | "cancelled";
  scheduledDate: string;
  moveUntil: string | null;
  scheduleType: HabitScheduleType;
  isOverdue: boolean;
  timerEligible: boolean;
  /** The daily's series by its difficulty, or its level. */
  streak: StreakProgress;
  /** The Daily carries the running Monats-Challenge (the row's marker). */
  monthChallenge?: boolean;
  /** Fokus-Sperre: the daily's own choice (see focus-block.ts). */
  focusBlock?: "default" | "always" | "never";
  /** When the Daily happens as a situation (see cue.ts); null for none. */
  cue: Cue | null;
} & DayPlannerItemContext;

export type DayPlannerItem = DayPlannerTodoItem | DayPlannerHabitItem;

export type DayPlannerResponse = {
  date: string;
  /** Appointments and timed dailies by clock, then the order of the day. */
  items: DayPlannerItem[];
  externalEvents: {
    id: number;
    title: string;
    start: string;
    end: string;
    /** Its place in the order of the day; null while never sorted. */
    dayPosition: number | null;
    /** Ticked off in the list (only in the app, never in Google). */
    done: boolean;
  }[];
  workedMinutes: number;
  /** Quest minutes today and this week, against the overall goal. */
  questHours: {
    todayMinutes: number;
    weekMinutes: number;
    weeklyTargetMinutes: number | null;
  };
  /**
   * This month's running Monats-Challenge with its progress: for its run's
   * meta line and its evening place below the focus card (`today-agenda.ts`).
   */
  monthChallenge?: MonthChallenge | null;
  /**
   * The oldest closed challenge whose Daily was created for it, still
   * asking "in den Alltag übernehmen?" (Heute's question card).
   */
  challengeQuestion?: ChallengeQuestion | null;
};
