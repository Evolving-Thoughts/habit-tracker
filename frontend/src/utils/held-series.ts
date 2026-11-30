import type { HabitResponse } from "../types/habit";
import type { Difficulty } from "../types/streak";
import { addDays } from "./date";
import { weekLabel } from "./history";
import { shortDayLabel } from "./postpone-question";
import { counted, PROGRESS_MARKS, streakLine } from "./streak";

/*
 * The question when a series would end (docs/dranbleiben.md › When a
 * series would end): asked the next time Heute opens, one Daily at a time,
 * oldest first, without blame. From Hardcore: keep on Abenteuer or end;
 * from Abenteuer: keep on Entspannt or end; from Entspannt (or when no
 * easier difficulty keeps it): end, or switch to the level.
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
  /** „Auf Abenteuer weitermachen, Serie behalten“; null when no difficulty keeps it. */
  keep: { difficulty: Difficulty; label: string } | null;
  /** „Zu Level wechseln“ instead, when no easier difficulty keeps it. */
  toLevel: boolean;
};

const LEVEL_NOTE =
  "Willst du lieber das Level sehen? Das sinkt bei einem Ausfall nur ein Stück und fällt nicht auf null.";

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
    held.from === "hardcore"
      ? `${name} ist ${at} ausgefallen. Auf Hardcore endet damit deine Serie: ${series}.`
      : held.from === "adventure"
        ? `${name} ist ${at} ausgefallen, und kein Joker fängt das auf. Deine Serie würde enden: ${series}.`
        : `${name} ist in der Woche ${weekLabel(held.since)} öfter als einmal ausgefallen. Damit würde deine Serie enden: ${series}.`;
  const keepDifficulty = held.keepDifficulty;
  const lost =
    held.from === "hardcore"
      ? "Der Hardcore-Status geht verloren und lässt sich nur mit einer neuen Serie zurückholen."
      : "";
  const note = !keepDifficulty
    ? `${held.from === "relaxed" ? "Entspannt ist die leichteste Schwierigkeit." : "Auch eine leichtere Schwierigkeit hält diese Serie nicht."} ${LEVEL_NOTE}`
    : keepDifficulty === "relaxed"
      ? [
          lost,
          "Entspannt zählt ganze Wochen. Einmal pro Woche darfst du aussetzen. Zurück auf Abenteuer geht nach zwei Wochen ohne Ausfall.",
        ]
          .filter(Boolean)
          .join(" ")
      : lost;
  return {
    title: `Deine Serie bei ${name}`,
    lead,
    note,
    keep: keepDifficulty
      ? {
          difficulty: keepDifficulty,
          label: `Auf ${PROGRESS_MARKS[keepDifficulty].name} weitermachen, Serie behalten`,
        }
      : null,
    toLevel: !keepDifficulty,
  };
}

/** What the answer did, in one line for the toast, from the server's answer. */
export function heldResult(
  decision: "keep" | "end" | "level",
  habit: HabitResponse,
): string {
  const name = `„${habit.title}“`;
  const streak = habit.streak;
  if (decision === "level")
    return `${name} zeigt jetzt das Level: ${streak.level ?? 0}.`;
  if (decision === "keep") {
    const difficulty = PROGRESS_MARKS[streak.difficulty ?? "adventure"].name;
    const series = streakLine(streak);
    return series
      ? `${name} zählt jetzt auf ${difficulty} weiter: ${series}.`
      : `${name} zählt jetzt auf ${difficulty} weiter.`;
  }
  return streak.best > 0
    ? `${name} fängt eine neue Serie an. Deine beste bleibt bei ${counted(streak.best, streak.unit)}.`
    : `${name} fängt eine neue Serie an.`;
}
