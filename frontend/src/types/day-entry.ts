// ".js": the backend's contract check resolves these files as Node modules.
import type { Cue } from "./cue.js";
import type { Postponed } from "./postpone.js";
import type { StreakProgress } from "./streak.js";

/*
 * A day's entry on the wire, as Heute (`GET /day-planner/today`) and the
 * Plan (`GET /day-planner/plan`) send it: every fact its card shows, the
 * server's rules (stopwatch, labels, series) already applied
 * (backend day-planner/dto/day-entry.dto.ts).
 */

/** Colour and icon are keys from `campaign.ts`. */
export type WireCampaign = {
  id: number;
  title: string;
  color: string | null;
  icon: string | null;
};

/** What every entry says on its card. */
type WireEntryFacts = {
  title: string;
  /** HH:mm of an appointment, timed daily or event; null with only the day. */
  timeOfDay: string | null;
  plannedDurationMinutes: number | null;
  /** Open and from an earlier day. */
  isOverdue: boolean;
  /** Its stored place in the order of its day; null while never sorted. */
  dayPosition?: number | null;
  categoryName: string | null;
  /** A colour key from `campaign.ts`; null while the name picks one. */
  categoryColor: string | null;
  /** The reason to show: its own, else the inherited one. */
  why: string | null;
  /** The campaign it works towards; null for a loose entry. */
  campaign: WireCampaign | null;
};

export type WireTodoEntry = WireEntryFacts & {
  type: "todo";
  todoId: number;
  /** The quest it is a step of in a Questreihe; null for one on its own. */
  parentId?: number | null;
  status: "pending" | "completed";
  /** The day it is planned for; before today when overdue. */
  scheduledDate: string;
  completedAt: string | null;
  /** A stopwatch may run on it now (the server's rule). */
  timerEligible: boolean;
  /** Fokus-Sperre: the quest's own choice (see focus-block.ts). */
  focusBlock?: "default" | "always" | "never";
  /** How often it was put off; null while never (see postpone.ts). */
  postponed?: Postponed | null;
};

export type HabitScheduleType = "interval" | "fixed_weekdays" | "weekly_target";

export type WireRunEntry = WireEntryFacts & {
  type: "habit";
  habitId: number;
  /** The stored run; null for a run the schedule only forecasts. */
  occurrenceId: number | null;
  status: "pending" | "completed" | "skipped";
  /** Open: the day it is due; resolved: its slot's. */
  scheduledDate: string;
  /** Last day an open stored run may move to; null for a forecast or once resolved. */
  moveUntil: string | null;
  scheduleType: HabitScheduleType;
  /** A stopwatch may run on it now (the server's rule); never on a forecast. */
  timerEligible: boolean;
  /** The daily's series by its difficulty, or its level. */
  streak: StreakProgress;
  /** A run of the Daily carrying the running Monats-Challenge, in its month. */
  monthChallenge?: boolean;
  /** Fokus-Sperre: the daily's own choice (see focus-block.ts). */
  focusBlock?: "default" | "always" | "never";
  /** When the Daily happens as a situation (see cue.ts); null for none. */
  cue: Cue | null;
};

/**
 * A Google event on the day: read-only; it keeps its time but takes a
 * place in the order like an appointment.
 */
export type WireEventEntry = WireEntryFacts & {
  type: "event";
  /** The event's row (`externalEvents[].id` of Heute). */
  eventId: number;
  /** Ticked off in a day's list (only in the app, never in Google). */
  status: "pending" | "completed";
  start: string;
  end: string;
};

export type WireEntry = WireTodoEntry | WireRunEntry | WireEventEntry;
