// ".js": the backend's contract check resolves these files as Node modules.
import type { WorkGoalToday } from "./celebrations.js";
import type {
  ChallengeQuestion,
  MonthChallenge,
} from "./month-challenge.js";
import type {
  HabitScheduleType,
  WireRunEntry,
  WireTodoEntry,
} from "./day-entry.js";
import type { CampaignTargetKind } from "./todo.js";

/** A campaign's target date on a day (campaign-target-date.md). */
export type CampaignDate = { id: number; title: string; kind: CampaignTargetKind };

/** An open campaign whose target date went by: Heute asks what comes next. */
export type CampaignQuestion = { id: number; title: string; targetDate: string };

export type { HabitScheduleType };

export type TodoStatus = WireTodoEntry["status"];

export type HabitOccurrenceStatus = WireRunEntry["status"];

/** The goal an item serves: a todo's parent, or the goal counting a habit. */
export type DayPlannerGoal = {
  title: string;
  completed: number | null;
  target: number | null;
  periodEnd: string | null;
};

/** What only Heute says of a quest or run beside its card. */
type DayPlannerItemContext = {
  goal: DayPlannerGoal | null;
  /** Minutes logged on it today. */
  workedMinutes: number;
};

export type DayPlannerTodoItem = WireTodoEntry & DayPlannerItemContext;

/** A run of today: always stored. */
export type DayPlannerHabitItem = WireRunEntry & {
  occurrenceId: number;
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
  /** Today's work goal (docs/celebrations.md); null without one today. */
  workGoal: WorkGoalToday | null;
  /**
   * This month's running Monats-Challenge with its progress: for its run's
   * meta line and its evening place below the focus card (`today-agenda.ts`).
   */
  monthChallenge?: MonthChallenge | null;
  /**
   * The oldest closed challenge whose Daily was created for it, still
   * asking "in den Alltag übernehmen?" (Heute's question card).
   */
  challengeQuestion: ChallengeQuestion | null;
  /** Campaign target dates that fall on today. */
  campaignDates: CampaignDate[];
  /** The open campaign whose target date passed longest ago. */
  campaignQuestion: CampaignQuestion | null;
};
