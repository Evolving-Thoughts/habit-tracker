import { addDays } from "./date";
import { APP_LOCALE, type AppLocale } from "./locale";

/**
 * What the date and time fields (`DateField`, `TimeField`) read and write,
 * in the app's language (DESIGN.md › Datumsfeld, Uhrzeitfeld). Values are
 * always "YYYY-MM-DD" and "HH:MM" (24 hours); only what a person types and
 * sees follows the locale.
 */
type FieldFormat = {
  /** How a typed date orders its parts. */
  order: "dmy";
  separator: string;
  datePattern: string;
  timePattern: string;
  /** Words for days near today, typed instead of a date. */
  days: Record<string, number>;
  /** Index of the first weekday in a calendar row, 0 = Sunday. */
  weekStartsOn: number;
  dateError: string;
  timeError: string;
  earliest: (date: string) => string;
  latest: (date: string) => string;
};

const FORMATS: Record<AppLocale, FieldFormat> = {
  "de-DE": {
    order: "dmy",
    separator: ".",
    datePattern: "TT.MM.JJJJ",
    timePattern: "HH:MM",
    days: { heute: 0, morgen: 1, übermorgen: 2, gestern: -1 },
    weekStartsOn: 1,
    dateError: "Bitte gib ein Datum wie 01.12.2026 ein.",
    timeError: "Bitte gib eine Uhrzeit wie 13:30 ein.",
    earliest: (date) => `Bitte gib einen Tag ab dem ${date} ein.`,
    latest: (date) => `Bitte gib einen Tag bis zum ${date} ein.`,
  },
};

export const FIELD_FORMAT: FieldFormat = FORMATS[APP_LOCALE];

/* ---- Times ---- */

/** The steps of the time list. */
export const TIME_STEP_MINUTES = 15;

const TIME_VALUE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isTimeValue(value: string): boolean {
  return TIME_VALUE.test(value);
}

function timeOf(hours: number, minutes: number): string | null {
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * A typed time as "HH:MM": "13:30", "1330", "930", "9" (09:00), "9.30",
 * "9,30", "9 Uhr". "" for an empty field, null for anything else (24:00 too).
 */
export function parseTime(text: string): string | null {
  const typed = text
    .trim()
    .toLocaleLowerCase(APP_LOCALE)
    .replace(/\s*uhr$/, "");
  if (!typed) return "";
  const parts = /^(\d{1,2})(?:[:.,](\d{2}))?$/.exec(typed);
  if (parts) return timeOf(Number(parts[1]), Number(parts[2] ?? 0));
  const digits = /^(\d{1,2})(\d{2})$/.exec(typed);
  if (digits) return timeOf(Number(digits[1]), Number(digits[2]));
  return null;
}

/**
 * Whether a typed time is already whole while typing ("13:30", "1330"), so
 * the field may take it at once; "9" or "13:3" still waits for the end.
 */
export function isWholeTime(text: string): boolean {
  return /^(\d{1,2}[:.,]\d{2}|\d{4})$/.test(text.trim());
}

/** How a time value shows in the field: 24 hours, "13:30". */
export function formatTime(value: string): string {
  return value;
}

/** Every step of a day: "00:00", "00:15", … "23:45". */
export function timeSteps(step = TIME_STEP_MINUTES): string[] {
  const steps: string[] = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += step)
    steps.push(timeOf(Math.floor(minutes / 60), minutes % 60)!);
  return steps;
}

/** The index of the step nearest to a time; 23:53 stays on 23:45. */
export function nearestStep(value: string, step = TIME_STEP_MINUTES): number {
  const [hours, minutes] = value.split(":").map(Number);
  const index = Math.round((hours! * 60 + minutes!) / step);
  return Math.min(index, (24 * 60) / step - 1);
}

/* ---- Dates ---- */

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateOf(year: number, month: number, day: number): string | null {
  if (year < 1000 || year > 9999) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysIn(year, month)) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** A two-digit year in this century: "26" is 2026. */
function fullYear(text: string | undefined, today: string): number {
  if (!text) return Number(today.slice(0, 4));
  return text.length === 2 ? 2000 + Number(text) : Number(text);
}

/**
 * A typed date as "YYYY-MM-DD": "01.12.2026", "1.12.26", "1.12." and "1.12"
 * (this year), "01122026", "011226", "heute", "morgen", "übermorgen",
 * "gestern", and "2026-12-01" as pasted. "" for an empty field, null for
 * anything else (31.02. too).
 */
export function parseDate(text: string, today: string): string | null {
  const typed = text.trim().toLocaleLowerCase(APP_LOCALE);
  if (!typed) return "";
  const near = FIELD_FORMAT.days[typed];
  if (near !== undefined) return addDays(today, near);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typed);
  if (iso) return dateOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dotted = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{2}|\d{4})?)?$/.exec(typed);
  const digits = /^(\d{2})(\d{2})(\d{2}|\d{4})$/.exec(typed);
  const parts = dotted ?? digits;
  if (!parts) return null;
  return dateOf(fullYear(parts[3], today), Number(parts[2]), Number(parts[1]));
}

/**
 * Whether a typed date is already whole while typing (a four-digit year, a
 * word, a pasted ISO date), so the field may take it at once; "1.12.20"
 * may still become 2026.
 */
export function isWholeDate(text: string): boolean {
  const typed = text.trim().toLocaleLowerCase(APP_LOCALE);
  return (
    typed in FIELD_FORMAT.days ||
    /^\d{4}-\d{2}-\d{2}$/.test(typed) ||
    /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(typed) ||
    /^\d{8}$/.test(typed)
  );
}

/** How a date value shows in the field: "01.12.2026". */
export function formatDate(value: string): string {
  const [year, month, day] = value.split("-");
  const { separator } = FIELD_FORMAT;
  return `${day}${separator}${month}${separator}${year}`;
}

/** Why a typed date is refused, in words; null when it is fine. */
export function dateRefusal(
  value: string | null,
  min?: string,
  max?: string,
): string | null {
  if (value === null) return FIELD_FORMAT.dateError;
  if (!value) return null;
  if (min && value < min) return FIELD_FORMAT.earliest(formatDate(min));
  if (max && value > max) return FIELD_FORMAT.latest(formatDate(max));
  return null;
}

/** A date kept within `min` and `max`. */
export function clampDate(value: string, min?: string, max?: string): string {
  if (min && value < min) return min;
  if (max && value > max) return max;
  return value;
}

/* ---- The month calendar ---- */

const utc = (date: string) => new Date(`${date}T12:00:00Z`);

/** "2026-12" of a day. */
export function monthOfDate(date: string): string {
  return date.slice(0, 7);
}

/** The month `delta` months from `month` ("2026-12", 1 → "2027-01"). */
export function shiftMonth(month: string, delta: number): string {
  const [year, index] = month.split("-").map(Number);
  const value = new Date(Date.UTC(year!, index! - 1 + delta, 1));
  return value.toISOString().slice(0, 7);
}

/** The same day `delta` months on, on the month's last day where it is shorter. */
export function shiftDateByMonths(date: string, delta: number): string {
  const month = shiftMonth(monthOfDate(date), delta);
  const [year, index] = month.split("-").map(Number);
  const day = Math.min(Number(date.slice(8, 10)), daysIn(year!, index!));
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** The first and last day of the week holding `date`, in the calendar's order. */
export function weekEdges(date: string): { first: string; last: string } {
  const offset = (utc(date).getUTCDay() - FIELD_FORMAT.weekStartsOn + 7) % 7;
  const first = addDays(date, -offset);
  return { first, last: addDays(first, 6) };
}

/**
 * The weeks of a month as rows of seven, in the calendar's order (Monday
 * first); days of the months around are null.
 */
export function calendarWeeks(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const [year, index] = month.split("-").map(Number);
  const length = daysIn(year!, index!);
  const lead = (utc(first).getUTCDay() - FIELD_FORMAT.weekStartsOn + 7) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 0; day < length; day += 1) cells.push(addDays(first, day));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let start = 0; start < cells.length; start += 7)
    weeks.push(cells.slice(start, start + 7));
  return weeks;
}

/** The weekday heads of the calendar: "Mo" with "Montag", Monday first. */
export function weekdayHeads(): { short: string; long: string }[] {
  const short = new Intl.DateTimeFormat(APP_LOCALE, {
    weekday: "short",
    timeZone: "UTC",
  });
  const long = new Intl.DateTimeFormat(APP_LOCALE, {
    weekday: "long",
    timeZone: "UTC",
  });
  // 2026-11-01 is a Sunday.
  return Array.from({ length: 7 }, (_, index) => {
    const day = utc(addDays("2026-11-01", index + FIELD_FORMAT.weekStartsOn));
    return {
      short: short.format(day).replace(/\.$/, ""),
      long: long.format(day),
    };
  });
}

/** "Dezember 2026". */
export function calendarTitle(month: string): string {
  return new Intl.DateTimeFormat(APP_LOCALE, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(utc(`${month}-01`));
}

/** A day's full name for screen readers: "Dienstag, 1. Dezember 2026". */
export function calendarDayName(date: string): string {
  return new Intl.DateTimeFormat(APP_LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(utc(date));
}

/** Day and month in words: "1. Dezember". */
export function dayAndMonth(date: string): string {
  return new Intl.DateTimeFormat(APP_LOCALE, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(utc(date));
}
