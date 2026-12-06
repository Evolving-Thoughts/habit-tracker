import type { Postponed } from "./postpone.js";
import type { Cue } from "./cue.js";
import type { StreakProgress } from "./streak.js";
import type { CampaignDate } from "./day-planner.js";

export type HistoryItem = {
  type: "todo" | "habit";
  id: number;
  habitId: number | null;
  title: string;
  categoryName: string | null;
  /** A colour key from `campaign.ts`; null while the name picks one. */
  categoryColor: string | null;
  why: string | null;
  /** The campaign it works towards; null for a loose entry. */
  campaign: Campaign | null;
  status: "completed" | "skipped";
  date: string;
  scheduledDate: string | null;
  resolvedAt: string | null;
  plannedDurationMinutes: number | null;
  /** HH:mm of an appointment or timed daily, as it was planned. */
  timeOfDay: string | null;
  /** A run: when its Daily happens as a situation (see cue.ts); null for a quest. */
  cue: Cue | null;
  deleted: boolean;
};
export type HistoryPlannedItem = {
  key: string;
  type: "todo" | "habit";
  id: number | null;
  habitId: number | null;
  title: string;
  categoryName: string | null;
  /** A colour key from `campaign.ts`; null while the name picks one. */
  categoryColor: string | null;
  why: string | null;
  /** The campaign it works towards; null for a loose entry. */
  campaign: Campaign | null;
  date: string;
  scheduledDate: string;
  isOverdue: boolean;
  plannedDurationMinutes: number | null;
  /** HH:mm of an appointment or timed daily; null when only the day is set. */
  timeOfDay: string | null;
  /** A run: when its Daily happens as a situation (see cue.ts); null for a quest. */
  cue: Cue | null;
  moveUntil: string | null;
  /** A quest: how often it was put off; null while never and for a run. */
  postponed?: Postponed | null;
  /** A stopwatch may run on it now (the server's rule, as on Heute). */
  timerEligible: boolean;
  /** A run: the daily's series; null for a quest. */
  streak: StreakProgress | null;
  /** A run of the Daily carrying the running Monats-Challenge, in its month. */
  monthChallenge: boolean;
};
export type HistoryWeeklyTarget = {
  key: string;
  habitId: number;
  title: string;
  target: number;
  completed: number;
  remaining: number;
  fromDate: string;
  untilDate: string;
};
/** Colour and icon are keys from `campaign.ts`. */
export type Campaign = {
  id: number;
  title: string;
  color: string | null;
  icon: string | null;
};
/** One stretch of measured work, at its full length even across midnight. */
export type HistoryWorkLog = {
  id: number;
  title: string;
  startedAt: string;
  endedAt: string;
  minutes: number;
  source: "timer" | "manual";
  todoId: number | null;
  occurrenceId: number | null;
  habitId: number | null;
  campaign: Campaign | null;
};
/** A campaign's part of a day's work; `campaign: null` is work without one. */
export type HistoryWorkShare = { campaign: Campaign | null; minutes: number };
/** The Logbuch of a day, cut to the day; overlapping stretches count once. */
export type HistoryDayWork = {
  minutes: number;
  /** Day and week only. */
  campaigns?: HistoryWorkShare[];
  /** Day and week only. */
  logs?: HistoryWorkLog[];
};
/** Share of the week's due runs that were completed. */
export type WeekQuota = { completed: number; total: number; percentage: number };
/** Completions per category against its weekly target. */
export type PerfectWeek = {
  perfect: boolean;
  categories: {
    id: number;
    name: string;
    color: string | null;
    target: number;
    completed: number;
    reached: boolean;
  }[];
};
export type HistoryResponse = {
  today: string;
  timeZone: string;
  startDate: string;
  endDate: string;
  weeklyTargets?: HistoryWeeklyTarget[];
  perfectWeek?: PerfectWeek | null;
  weekQuota?: WeekQuota | null;
  days: {
    date: string;
    items: HistoryItem[];
    planned?: HistoryPlannedItem[];
    external?: { id: number; title: string; start: string; end: string }[];
    /** Target dates of campaigns on this day, open or completed. */
    campaignDates?: CampaignDate[];
    work: HistoryDayWork;
  }[];
};
export type HistoryFilter = "all" | "todos" | "habits";
export type HistoryViewMode = "day" | "week";
