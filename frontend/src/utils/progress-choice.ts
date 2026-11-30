import type { HabitResponse, UpdateHabitInput } from "../types/habit";
import type { ProgressMode, StreakLevel } from "../types/streak";
import { shortDate } from "./history";
import { PROGRESS_MARKS, progressOf, type ProgressMark } from "./streak";

/*
 * The section „Fortschritt“ of a Daily's editor and its creation form
 * (docs/dranbleiben.md › 1): which mode it shows and, for the series,
 * which level. The rules mirror the server's (habits/progress/
 * progress-rules.ts), so the form offers only what the server accepts and
 * says why the rest waits.
 */

/** The series as it stands now, as the rules need it; null while creating. */
export type ProgressStanding = {
  mode: ProgressMode;
  level: StreakLevel;
  /** First day Locker may go up to Normal. */
  raiseFrom: string | null;
  /** A series that would end awaits the decision in Heute. */
  held: boolean;
};

export function progressStanding(habit: HabitResponse): ProgressStanding {
  const { mode, level } = progressOf({
    mode: habit.progressMode ?? habit.streak.mode,
    level: habit.streakLevel ?? habit.streak.level,
  });
  return {
    mode,
    level,
    raiseFrom: habit.streak.raiseFrom ?? null,
    held: !!habit.streak.held,
  };
}

export type ModeChoice = {
  mode: ProgressMode;
  name: string;
  text: string;
  /** The icon beside the name; none for „Nichts davon“. */
  mark: ProgressMark | null;
};

/** „Fortschritt anzeigen“: Stärke, Serie (by its level's icon), Nichts davon. */
export function modeChoices(level: StreakLevel): ModeChoice[] {
  return [
    {
      mode: "strength",
      name: "Stärke",
      text: "Eine Zahl von 0 bis 100, die mit jeder Erledigung steigt. Ein einzelner Ausfall kostet wenig, mehrere in Folge kosten mehr.",
      mark: "strength",
    },
    {
      mode: "streak",
      name: "Serie",
      text: "Wie oft in Folge du es geschafft hast, nach den Regeln ihrer Stufe.",
      mark: level,
    },
    {
      mode: "none",
      name: "Nichts davon",
      text: "Keine Zahlen, nur ob ein Lauf erledigt ist.",
      mark: null,
    },
  ];
}

export type LevelChoice = {
  level: StreakLevel;
  name: string;
  text: string;
  /** Why it cannot be chosen now; null when it can. */
  locked: string | null;
};

const LEVEL_TEXTS: Record<StreakLevel, string> = {
  strict: "Ein Ausfall beendet die Serie. Auszeit nur im Voraus.",
  normal:
    "Pro 7 Erledigungen in Folge gibt es einen Joker, höchstens 2. Ein Joker fängt einen Ausfall auf, aber nie zwei hintereinander.",
  easy: "Zählt ganze Wochen. Einmal pro Woche darfst du aussetzen.",
};

/** While the decision waits, the level stays as it is. */
export const HELD_LOCK =
  "Deine Serie wartet noch auf eine Entscheidung. Die Frage kommt, wenn du Heute öffnest.";

/**
 * Streng, Normal, Locker and why one waits. A new Daily may start on any.
 * An existing one goes down always; up only Locker → Normal from
 * `raiseFrom`; Streng only as a new series (`newSeries`). While a series is
 * held, nothing but a new Streng series changes its level.
 */
export function levelChoices(
  standing: ProgressStanding | null,
  today: string,
  newSeries: boolean,
): LevelChoice[] {
  return (["strict", "normal", "easy"] as const).map((level) => ({
    level,
    name: PROGRESS_MARKS[level].name,
    text: LEVEL_TEXTS[level],
    locked: standing ? levelLock(level, standing, today, newSeries) : null,
  }));
}

function levelLock(
  level: StreakLevel,
  standing: ProgressStanding,
  today: string,
  newSeries: boolean,
): string | null {
  if (level === standing.level) return null;
  if (level === "strict")
    return newSeries ? null : "Nur mit einer neuen Serie wählbar.";
  if (standing.held) return HELD_LOCK;
  if (
    level === "normal" &&
    standing.level === "easy" &&
    (standing.raiseFrom === null || today < standing.raiseFrom)
  )
    return standing.raiseFrom
      ? `Zurück auf Normal geht es ab dem ${shortDate(standing.raiseFrom)}, nach 14 Tagen ohne Ausfall.`
      : "Zurück auf Normal geht es nach 14 Tagen ohne Ausfall.";
  return null;
}

/** „Neue Serie auf Streng beginnen …“: for a series not on Streng yet. */
export function offersNewStrict(standing: ProgressStanding | null): boolean {
  return !!standing && standing.level !== "strict";
}

/** What the disclosure names while closed: „Serie · Normal“, „Stärke“. */
export function progressSummary(
  mode: ProgressMode,
  level: StreakLevel,
): string {
  if (mode === "strength") return "Stärke";
  if (mode === "none") return "Nichts davon";
  return `Serie · ${PROGRESS_MARKS[level].name}`;
}

/** The form's part of it. */
export type ProgressFields = {
  progressMode: ProgressMode;
  streakLevel: StreakLevel;
  newSeries: boolean;
};

/** What changed, for `PATCH /habits/:id`; a new Streng series says so. */
export function progressChanges(
  fields: ProgressFields,
  loaded: HabitResponse,
): Pick<UpdateHabitInput, "progressMode" | "streakLevel" | "newSeries"> {
  const standing = progressStanding(loaded);
  const input: Pick<
    UpdateHabitInput,
    "progressMode" | "streakLevel" | "newSeries"
  > = {};
  if (fields.progressMode !== standing.mode)
    input.progressMode = fields.progressMode;
  if (
    fields.newSeries &&
    fields.streakLevel === "strict" &&
    fields.progressMode === "streak"
  ) {
    input.streakLevel = "strict";
    input.newSeries = true;
  } else if (
    fields.streakLevel !== standing.level &&
    fields.streakLevel !== "strict"
  )
    input.streakLevel = fields.streakLevel;
  return input;
}
