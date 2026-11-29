import type { HabitResponse } from "../types/habit";
import type { StreakLevel } from "../types/streak";
import { addDays } from "./date";
import { fullStop, weekLabel } from "./history";
import { shortDayLabel } from "./postpone-question";
import { counted, PROGRESS_MARKS, streakLine } from "./streak";

/*
 * The question when a series would end (docs/dranbleiben.md › When a
 * series would end): asked the next time Heute opens, one Daily at a time,
 * oldest first, without blame. From Streng: keep on Normal or end; from
 * Normal: keep on Locker or end; from Locker (or when no easier level
 * keeps it): end, or switch to the strength.
 */

export type HeldHabit = HabitResponse & {
  streak: HabitResponse["streak"] & {
    held: NonNullable<HabitResponse["streak"]["held"]>;
  };
};

/** The Dailies whose series waits for a decision, the oldest break first. */
export function heldQueue(habits: HabitResponse[]): HeldHabit[] {
  return habits
    .filter((habit): habit is HeldHabit => !!habit.streak.held)
    .sort(
      (a, b) =>
        a.streak.held.since.localeCompare(b.streak.held.since) || a.id - b.id,
    );
}

export type HeldQuestion = {
  title: string;
  lead: string;
  note: string;
  /** „Auf Normal weitermachen, Serie behalten“; null when no level keeps it. */
  keep: { level: StreakLevel; label: string } | null;
  /** „Zu Stärke wechseln“ instead, when no easier level keeps it. */
  strength: boolean;
};

const STRENGTH_NOTE =
  "Willst du lieber die Stärke sehen? Die sinkt bei einem Ausfall nur ein Stück und fällt nicht auf null.";

/** „gestern“, „heute“, „am Mo., 23. Nov.“; a week: „in der Woche 16.–22. Nov.“. */
function when(since: string, weeks: boolean, today: string): string {
  if (weeks) return `in der Woche ${weekLabel(since)}`;
  if (since === today) return "heute";
  if (since === addDays(today, -1)) return "gestern";
  return `am ${shortDayLabel(since)}`;
}

export function heldQuestion(habit: HeldHabit, today: string): HeldQuestion {
  const { held, unit } = habit.streak;
  const name = `„${habit.title}“`;
  const series = streakLine(habit.streak) ?? "0 in Folge";
  const at = when(held.since, unit === "weeks", today);
  const lead =
    held.from === "strict"
      ? `${name} ist ${at} ausgefallen. Auf Streng endet damit deine Serie: ${series}.`
      : held.from === "normal"
        ? `${fullStop(`${name} ist zweimal in Folge ausgefallen, zuletzt ${at}`)} Zwei Ausfälle in Folge fängt kein Joker auf, deine Serie würde enden: ${series}.`
        : `${name} ist in der Woche ${weekLabel(held.since)} öfter als einmal ausgefallen. Damit würde deine Serie enden: ${series}.`;
  const keepLevel = held.keepLevel;
  const lost =
    held.from === "strict"
      ? "Der Streng-Status geht verloren und lässt sich nur mit einer neuen Serie zurückholen."
      : "";
  const note = !keepLevel
    ? `${held.from === "easy" ? "Locker ist die leichteste Stufe." : "Auch eine leichtere Stufe hält diese Serie nicht."} ${STRENGTH_NOTE}`
    : keepLevel === "easy"
      ? [
          lost,
          "Locker zählt ganze Wochen. Einmal pro Woche darfst du aussetzen. Zurück auf Normal geht nach zwei Wochen ohne Ausfall.",
        ]
          .filter(Boolean)
          .join(" ")
      : lost;
  return {
    title: `Deine Serie bei ${name}`,
    lead,
    note,
    keep: keepLevel
      ? {
          level: keepLevel,
          label: `Auf ${PROGRESS_MARKS[keepLevel].name} weitermachen, Serie behalten`,
        }
      : null,
    strength: !keepLevel,
  };
}

/** What the answer did, in one line for the toast, from the server's answer. */
export function heldResult(
  decision: "keep" | "end" | "strength",
  habit: HabitResponse,
): string {
  const name = `„${habit.title}“`;
  const streak = habit.streak;
  if (decision === "strength")
    return `${name} zeigt jetzt die Stärke: ${streak.strength ?? 0}.`;
  if (decision === "keep") {
    const level = PROGRESS_MARKS[streak.level ?? "normal"].name;
    const series = streakLine(streak);
    return series
      ? `${name} zählt jetzt auf ${level} weiter: ${series}.`
      : `${name} zählt jetzt auf ${level} weiter.`;
  }
  return streak.best > 0
    ? `${name} fängt eine neue Serie an. Deine beste bleibt bei ${counted(streak.best, streak.unit)}.`
    : `${name} fängt eine neue Serie an.`;
}
