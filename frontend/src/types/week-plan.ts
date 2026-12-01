// ".js": the backend's contract check resolves these files as Node modules.
import type {
  WireEntry,
  WireEventEntry,
  WireRunEntry,
  WireTodoEntry,
} from "./day-entry.js";

/** The Plan's entries are the wire entries as they are. */
export type WeekPlanTodoEntry = WireTodoEntry;
export type WeekPlanHabitEntry = WireRunEntry;
export type WeekPlanEventEntry = WireEventEntry;
export type WeekPlanEntry = WireEntry;

export type WeekPlanDay = {
  date: string;
  /** Open entries in the order of the day, then resolved ones in that order. */
  entries: WeekPlanEntry[];
};

/** GET /day-planner/plan: the board's days and what was left behind. */
export type WeekPlanResponse = {
  /** The first day asked for. */
  startDate: string;
  endDate: string;
  today: string;
  /** One column per day from `startDate` to `endDate`. */
  days: WeekPlanDay[];
  /** Open from an earlier day (Liegen geblieben), earliest first. */
  overdue: WeekPlanEntry[];
};
