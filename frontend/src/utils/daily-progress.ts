import type { Absence } from "../types/absence";
import type { HabitResponse } from "../types/habit";
import type { HistoryResponse } from "../types/history";
import {
  APP_TIME_ZONE,
  addDays,
  getCurrentDateInTimeZone,
  weekStart,
} from "./date";
import type { HistoryDay } from "./day-marks";
import { shortDate } from "./history";
import { PROGRESS_MARKS, progressOf } from "./streak";

/*
 * What only the Dailies page says about a Daily's progress
 * (docs/dranbleiben.md › 1): where an Entspannt week stands, the level's
 * bar and the history of its modes and difficulties. The cards elsewhere show
 * none of it.
 */

/** An Entspannt week allows one miss; a weekly goal needs one less than its goal. */
const FREE_PER_WEEK = 1;

/**
 * Entspannt, while the week runs: „Diese Woche 5 von 7 geschafft, 1 Aussetzer
 * noch frei“ or „…, kein Aussetzer mehr frei“. A fixed rhythm counts its
 * due days this week: done and missed (or skipped by hand) from the 14-day
 * strip up to today, still open or forecast from the week the calendar
 * reads. An Auszeit's days are free on the strip and count for nothing. A
 * weekly goal counts its completions against the goal; its miss is free
 * while the days left still reach the goal. Null for any other difficulty
 * or mode, and while the data is missing.
 */
export function relaxedWeekLine(
  habit: Pick<HabitResponse, "id" | "isActive" | "currentSchedule" | "streak">,
  week: HistoryResponse | null,
  today: string,
): string | null {
  const { mode, difficulty } = progressOf(habit.streak);
  if (mode !== "streak" || difficulty !== "relaxed") return null;
  if (!week || !habit.isActive || !habit.currentSchedule) return null;
  const days = habit.streak.recentDays;
  if (!days) return null;
  const monday = weekStart(today);
  const thisWeek = days.filter(
    (day) => day.date >= monday && day.date <= today,
  );
  const count = (...states: HistoryDay["state"][]) =>
    thisWeek.filter((day) => states.includes(day.state)).length;

  if (habit.currentSchedule.schedule.type === "weekly_target") {
    const target = week.weeklyTargets?.find(
      (item) => item.habitId === habit.id,
    );
    if (!target) return null;
    const sunday = addDays(monday, 6);
    let daysLeft = 0;
    for (let day = today; day <= sunday; day = addDays(day, 1)) daysLeft += 1;
    // A day gives one completion; today's, once done, is spent.
    if (thisWeek.find((day) => day.date === today)?.state === "done")
      daysLeft -= 1;
    const free =
      target.target > 1 && target.completed + daysLeft >= target.target;
    return `Diese Woche ${target.completed} von ${target.target} geschafft, ${freeWords(free, target.target > 1)}`;
  }

  const ofHabit = (entry: { type: string; habitId: number | null }) =>
    entry.type === "habit" && entry.habitId === habit.id;
  const ahead = week.days.filter(
    (day) => day.date > today && day.planned?.some(ofHabit),
  ).length;
  const done = count("done");
  const missed = count("missed", "skipped");
  const due = done + missed + count("open") + ahead;
  if (due === 0) return null;
  return `Diese Woche ${done} von ${due} geschafft, ${freeWords(missed < FREE_PER_WEEK, true)}`;
}

function freeWords(free: boolean, allowed: boolean): string {
  if (!allowed) return "ohne Aussetzer";
  return free
    ? `${FREE_PER_WEEK} Aussetzer noch frei`
    : "kein Aussetzer mehr frei";
}

/** The level's bar in the Dailies list: 0–100, only in that mode. */
export function levelBar(habit: Pick<HabitResponse, "streak">): number | null {
  return progressOf(habit.streak).mode === "level"
    ? (habit.streak.level ?? null)
    : null;
}

type HistoryEntry = NonNullable<HabitResponse["progressHistory"]>[number];

/** „Abenteuer“, „Level“, „ohne Zahlen“: a history entry's name. */
function entryName(entry: HistoryEntry): string {
  if (entry.mode === "level") return "Level";
  if (entry.mode === "none") return "ohne Zahlen";
  return PROGRESS_MARKS[entry.difficulty].name;
}

/**
 * The history of its modes and difficulties in one line, only in the
 * Dailies list: „Seit 3. Nov. Abenteuer, vorher Hardcore“; a new series
 * says so („Seit 20. Nov. neue Serie auf Hardcore“). Null while nothing ever changed.
 */
export function progressHistoryLine(
  history: HabitResponse["progressHistory"],
): string | null {
  if (!history || history.length < 2) return null;
  const last = history.at(-1)!;
  const name = entryName(last);
  const before = [...history.slice(0, -1)]
    .reverse()
    .find((entry) => entryName(entry) !== name);
  const day = getCurrentDateInTimeZone(APP_TIME_ZONE, new Date(last.changedAt));
  const since = `Seit ${shortDate(day)}`;
  const fresh =
    last.mode === "streak" &&
    (last.reason === "new_hardcore_series" || last.reason === "ended");
  const now = fresh ? `neue Serie auf ${name}` : name;
  return before
    ? `${since} ${now}, vorher ${entryName(before)}`
    : `${since} ${now}`;
}

/**
 * The 14-day strip with an Auszeit's days told apart: a free day inside an
 * Auszeit of this Daily becomes `away`; done days stay done.
 */
export function stripDays(
  habitId: number,
  days: HistoryDay[],
  absences: Absence[],
): (Omit<HistoryDay, "state"> & { state: HistoryDay["state"] | "away" })[] {
  return days.map((day) =>
    day.state === "free" &&
    absences.some(
      (absence) =>
        absence.habitIds.includes(habitId) &&
        absence.from <= day.date &&
        day.date <= absence.to,
    )
      ? { ...day, state: "away" }
      : day,
  );
}
