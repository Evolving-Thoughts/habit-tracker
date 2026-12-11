import type { WorkGoal } from "../types/celebrations";
import type { Weekday } from "../types/habit";
import type { WorkHoursRange } from "../types/nudges";
import { WEEKDAY_OPTIONS } from "./habit";

/**
 * The rows of a week in Einstellungen (DESIGN.md › Tageszeilen): a time
 * span per weekday and, for the Arbeitszeit, the day's goal. Times are
 * minutes since midnight; 1440 is the end of the day.
 */

export const DAY_END = 24 * 60;
/** Dragging and the arrow keys move a handle by a quarter hour. */
export const SLIDER_STEP = 15;

export type DaySpan = { from: number; to: number };

export type DayRow = {
  weekday: Weekday;
  span: DaySpan | null;
  /** The goal in minutes; null on a free day. */
  goal: number | null;
  /** Typed by the person: it stays when the span moves. */
  customGoal: boolean;
};

export const WEEKDAYS: readonly Weekday[] = WEEKDAY_OPTIONS.map(
  (option) => option.value,
);
export const WORKDAYS: readonly Weekday[] = WEEKDAYS.slice(0, 5);

export const SHORT_WEEKDAY: Record<Weekday, string> = {
  monday: "Mo",
  tuesday: "Di",
  wednesday: "Mi",
  thursday: "Do",
  friday: "Fr",
  saturday: "Sa",
  sunday: "So",
};

export const WEEKDAY_NAME = Object.fromEntries(
  WEEKDAY_OPTIONS.map((option) => [option.value, option.label]),
) as Record<Weekday, string>;

/** "09:30" → 570; the stored end "23:59" stands for the end of the day. */
export function minutesOfTime(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  const total = hours * 60 + minutes;
  return total === DAY_END - 1 ? DAY_END : total;
}

/** 570 → "09:30"; the end of the day is stored as "23:59" (the server's last minute). */
export function timeOfMinutes(minutes: number): string {
  const clamped = Math.min(Math.max(minutes, 0), DAY_END - 1);
  const hours = Math.floor(clamped / 60);
  return `${String(hours).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

/** What a time field shows: "24:00" reads better than the stored "23:59". */
export function shownTime(minutes: number): string {
  return minutes >= DAY_END ? "24:00" : timeOfMinutes(minutes);
}

export function snapped(minutes: number): number {
  return Math.min(
    DAY_END,
    Math.max(0, Math.round(minutes / SLIDER_STEP) * SLIDER_STEP),
  );
}

export function spanMinutes(span: DaySpan | null): number | null {
  return span && span.to > span.from ? span.to - span.from : null;
}

function emptyRow(weekday: Weekday): DayRow {
  return { weekday, span: null, goal: null, customGoal: false };
}

/**
 * The week as stored. A goal stored before the `custom` flag counts as
 * typed when it differs from its day's span, else as following it; a day
 * with a span and no goal (or goals never set up) follows its span.
 */
export function rowsOf(
  hours: readonly WorkHoursRange[],
  goals: readonly WorkGoal[] | null,
): DayRow[] {
  return WEEKDAYS.map((weekday) => {
    const range = hours.find((item) => item.weekday === weekday);
    const span = range
      ? { from: minutesOfTime(range.from), to: minutesOfTime(range.to) }
      : null;
    const length = spanMinutes(span);
    if (goals === null) return { weekday, span, goal: length, customGoal: false };
    const goal = goals.find((item) => item.weekday === weekday);
    if (!goal) return { weekday, span, goal: length, customGoal: false };
    return {
      weekday,
      span,
      goal: goal.minutes,
      customGoal: goal.custom ?? goal.minutes !== length,
    };
  });
}

/** A new span; a goal that follows the span follows it. */
export function withSpan(row: DayRow, span: DaySpan | null): DayRow {
  if (span === null) return emptyRow(row.weekday);
  return {
    ...row,
    span,
    goal: row.customGoal ? row.goal : spanMinutes(span),
  };
}

/** A typed goal stays; an emptied one follows the span again. */
export function withGoal(row: DayRow, minutes: number | null): DayRow {
  if (minutes === null)
    return { ...row, goal: spanMinutes(row.span), customGoal: false };
  return { ...row, goal: minutes, customGoal: true };
}

export function cleared(row: DayRow): DayRow {
  return emptyRow(row.weekday);
}

/** „Montag für alle Werktage übernehmen“: Tuesday to Friday as Monday. */
export function copiedToWorkdays(
  rows: readonly DayRow[],
  source: Weekday = "monday",
): DayRow[] {
  const from = rows.find((row) => row.weekday === source);
  if (!from) return [...rows];
  return rows.map((row) =>
    WORKDAYS.includes(row.weekday) && row.weekday !== source
      ? { ...from, weekday: row.weekday }
      : row,
  );
}

/** The days with a span, as the server stores them. */
export function hoursOf(rows: readonly DayRow[]): WorkHoursRange[] {
  return rows.flatMap((row) =>
    row.span && row.span.to > row.span.from
      ? [
          {
            weekday: row.weekday,
            from: timeOfMinutes(row.span.from),
            to: timeOfMinutes(row.span.to),
          },
        ]
      : [],
  );
}

export function goalsOf(rows: readonly DayRow[]): WorkGoal[] {
  return rows.flatMap((row) =>
    row.goal !== null && row.goal > 0
      ? [{ weekday: row.weekday, minutes: row.goal, custom: row.customGoal }]
      : [],
  );
}

/** Whether every span ends after it begins (only then can it be saved). */
export function spansInOrder(rows: readonly DayRow[]): boolean {
  return rows.every((row) => !row.span || row.span.to > row.span.from);
}

export function plannedMinutes(rows: readonly DayRow[]): number {
  return rows.reduce((sum, row) => sum + (row.goal ?? 0), 0);
}

/**
 * Hours as a goal field shows them: "8", "7,5", "7,25" for quarters,
 * otherwise "8:05".
 */
export function goalText(minutes: number | null): string {
  if (minutes === null) return "";
  if (minutes % 15 === 0) return String(minutes / 60).replace(".", ",");
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * A typed goal in minutes: "8", "7,5", "7.5", "7:30"; null for an empty
 * field. Throws a German sentence when it cannot be read or exceeds a day.
 */
export function goalOfText(text: string): number | null {
  const value = text.trim();
  if (value === "") return null;
  let minutes: number;
  const clock = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (clock) {
    if (Number(clock[2]) > 59) throw new Error(GOAL_ERROR);
    minutes = Number(clock[1]) * 60 + Number(clock[2]);
  } else if (/^\d{1,2}([.,]\d{1,2})?$/.test(value)) {
    minutes = Math.round(Number(value.replace(",", ".")) * 60);
  } else {
    throw new Error(GOAL_ERROR);
  }
  if (minutes < 1 || minutes > DAY_END) throw new Error(GOAL_ERROR);
  return minutes;
}

export const GOAL_ERROR =
  "Bitte gib das Ziel in Stunden ein, etwa 6 oder 7,5 (höchstens 24).";

/** "32 Std." or "7,5 Std."; a quarter hour or less as "15 Min." */
export function hoursLabel(minutes: number): string {
  if (minutes > 0 && minutes < 60) return `${minutes} Min.`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${String(hours).replace(".", ",")} Std.`;
}
