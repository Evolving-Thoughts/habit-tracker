import type { Absence, CreateAbsenceInput } from "../types/absence";
import type { HabitResponse } from "../types/habit";
import { addDays, isValidIsoDate } from "./date";
import { rangeLabel } from "./history";
import { shortDayLabel } from "./postpone-question";
import { progressOf } from "./streak";

/*
 * Auszeit in the Dailies view (docs/dranbleiben.md › 2), by the server's
 * rules (backend/src/absences/absence-rules.ts): it starts up to 7 days
 * back, a Daily on Hardcore only from tomorrow; a running one ends early
 * (yesterday becomes its last day), one that starts within the last 7
 * days (or later) can be deleted.
 */

export const ABSENCE_DAYS_BACK = 7;

/** The earliest first day the form allows. */
export function earliestStart(today: string): string {
  return addDays(today, -ABSENCE_DAYS_BACK);
}

/** A Daily the form offers, and whether Hardcore keeps it out for this start. */
export type AbsenceDaily = {
  id: number;
  title: string;
  hardcore: boolean;
  /** On Hardcore and the Auszeit starts today or earlier. */
  blocked: boolean;
};

/** Every active Daily, in the order given; Hardcore ones only from tomorrow. */
export function absenceDailies(
  habits: HabitResponse[],
  from: string,
  today: string,
): AbsenceDaily[] {
  return habits
    .filter((habit) => habit.isActive)
    .map((habit) => {
      const { mode, difficulty } = progressOf({
        mode: habit.progressMode ?? habit.streak.mode,
        difficulty: habit.difficulty ?? habit.streak.difficulty,
      });
      const hardcore = mode === "streak" && difficulty === "hardcore";
      return {
        id: habit.id,
        title: habit.title,
        hardcore,
        blocked: hardcore && from <= today,
      };
    });
}

/**
 * What `POST /absences` gets, or why not yet: dates in order, not more
 * than 7 days back, at least one Daily ticked and none blocked.
 */
export function absenceInput(
  form: { from: string; to: string; habitIds: number[] },
  dailies: AbsenceDaily[],
  today: string,
): CreateAbsenceInput {
  if (!isValidIsoDate(form.from) || !isValidIsoDate(form.to))
    throw new Error("Bitte wähle den ersten und den letzten Tag.");
  if (form.to < form.from)
    throw new Error("Der letzte Tag liegt vor dem ersten.");
  if (form.from < earliestStart(today))
    throw new Error("Eine Auszeit beginnt höchstens 7 Tage zurück.");
  const allowed = new Set(
    dailies.filter((daily) => !daily.blocked).map((daily) => daily.id),
  );
  const habitIds = form.habitIds.filter((id) => allowed.has(id));
  if (!habitIds.length) throw new Error("Wähle mindestens ein Daily.");
  return { from: form.from, to: form.to, habitIds };
}

/** One Auszeit as the list shows it, with what can be done about it. */
export type AbsenceRow = {
  absence: Absence;
  /** „23.–26. Nov.“ */
  days: string;
  /** „läuft bis Do., 26. Nov.“, „ab Mo., 30. Nov.“, „vorbei“. */
  state: string;
  /** „Alle Dailies“ or their titles. */
  dailies: string;
  /** Running since before today: yesterday becomes its last day. */
  canEndEarly: boolean;
  canDelete: boolean;
};

/**
 * The ones still worth naming: ahead, running, or over within the last 7
 * days; ahead first, then the latest.
 */
export function absenceRows(
  absences: Absence[],
  habits: HabitResponse[],
  today: string,
): AbsenceRow[] {
  const active = habits.filter((habit) => habit.isActive).map((h) => h.id);
  const titles = new Map(habits.map((habit) => [habit.id, habit.title]));
  return absences
    .filter((absence) => absence.to >= earliestStart(today))
    .sort((a, b) => b.from.localeCompare(a.from))
    .map((absence) => {
      const running = absence.from <= today && today <= absence.to;
      const all =
        active.length > 1 &&
        active.every((id) => absence.habitIds.includes(id));
      return {
        absence,
        days: rangeLabel(absence.from, absence.to),
        state: running
          ? `läuft bis ${shortDayLabel(absence.to)}`
          : absence.from > today
            ? `ab ${shortDayLabel(absence.from)}`
            : "vorbei",
        dailies: all
          ? "Alle Dailies"
          : absence.habitIds
              .map((id) => titles.get(id))
              .filter((title): title is string => !!title)
              .join(", "),
        canEndEarly: running && absence.from < today,
        canDelete: absence.from >= earliestStart(today),
      };
    });
}
