// ".js": the backend's contract check resolves these files as Node modules.
import type { Weekday } from "./habit.js";

/**
 * Erinnerungen bei Ablenkung (docs/nudges.md): the work hours, the switch
 * and what the phone polls.
 */

/** One range of a weekday, "HH:MM" to "HH:MM", the end not included. */
export type WorkHoursRange = { weekday: Weekday; from: string; to: string };

/** GET and PUT /nudge-settings */
export type NudgeSettings = {
  /** The Arbeitszeit (Planen und Ziele): one range per weekday at most, Monday first. */
  workHours: WorkHoursRange[];
  /**
   * The hours the nudges watch, Monday first; null while they follow the
   * Arbeitszeit, an empty list means no nudges.
   */
  nudgeHours: WorkHoursRange[] | null;
  /** "Erinnerungen bei Ablenkung"; on by default, nudges need work hours too. */
  enabled: boolean;
  /** The very first nudge was shown; only it offers "Erinnerungen ausschalten". */
  firstNudgeShown: boolean;
  /**
   * The phone's reminder 15 minutes into the work hours while nothing is
   * measured (docs/native-notifications.md); on by default.
   */
  workStartReminder: boolean;
};

export type NudgeFocus = {
  kind: "todo" | "occurrence";
  id: number;
  title: string;
};

/** GET /nudges/state and the answers of the POSTs under /nudges. */
export type NudgeState = {
  serverNow: string;
  active: boolean;
  withinWorkHours: boolean;
  dayOff: boolean;
  workedMinutes: number;
  stopwatchRunning: boolean;
  openTimerId: string | null;
  /** Today's focus card ("X" in the nudges); null when the day is empty. */
  focus: NudgeFocus | null;
  firstNudgeShown: boolean;
};
