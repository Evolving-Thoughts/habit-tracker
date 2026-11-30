import type { HabitResponse, UpdateHabitInput } from "../types/habit";
import type { Difficulty, ProgressMode } from "../types/streak";
import { shortDate } from "./history";
import { PROGRESS_MARKS, progressOf, type ProgressMark } from "./streak";

/*
 * The section „Fortschritt“ of a Daily's editor and its creation form
 * (docs/dranbleiben.md › 1): which mode it shows and, for the series,
 * which difficulty. The rules mirror the server's (habits/progress/
 * progress-rules.ts), so the form offers only what the server accepts and
 * says why the rest waits.
 */

/** The series as it stands now, as the rules need it; null while creating. */
export type ProgressStanding = {
  mode: ProgressMode;
  difficulty: Difficulty;
  /** First day Entspannt may go up to Abenteuer. */
  raiseFrom: string | null;
  /** A series that would end awaits the decision in Heute. */
  held: boolean;
};

export function progressStanding(habit: HabitResponse): ProgressStanding {
  const { mode, difficulty } = progressOf({
    mode: habit.progressMode ?? habit.streak.mode,
    difficulty: habit.difficulty ?? habit.streak.difficulty,
  });
  return {
    mode,
    difficulty,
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

/** „Fortschritt anzeigen“: Level, Serie (by its difficulty's icon), Nichts davon. */
export function modeChoices(difficulty: Difficulty): ModeChoice[] {
  return [
    {
      mode: "level",
      name: "Level",
      text: "Eine Zahl von 0 bis 100, die mit jeder Erledigung steigt. Ein einzelner Ausfall kostet wenig, mehrere in Folge kosten mehr.",
      mark: "level",
    },
    {
      mode: "streak",
      name: "Serie",
      text: "Wie oft in Folge du es geschafft hast, nach den Regeln ihrer Schwierigkeit.",
      mark: difficulty,
    },
    {
      mode: "none",
      name: "Nichts davon",
      text: "Keine Zahlen, nur ob ein Lauf erledigt ist.",
      mark: null,
    },
  ];
}

export type DifficultyChoice = {
  difficulty: Difficulty;
  name: string;
  text: string;
  /** Why it cannot be chosen now; null when it can. */
  locked: string | null;
};

const DIFFICULTY_TEXTS: Record<Difficulty, string> = {
  hardcore: "Ein Ausfall beendet die Serie. Auszeit nur im Voraus.",
  adventure:
    "Pro 7 Erledigungen in Folge gibt es einen Joker, höchstens 2. Ein Joker fängt einen Ausfall auf, aber nie zwei hintereinander.",
  relaxed: "Zählt ganze Wochen. Einmal pro Woche darfst du aussetzen.",
};

/** While the decision waits, the difficulty stays as it is. */
export const HELD_LOCK =
  "Deine Serie wartet noch auf eine Entscheidung. Die Frage kommt, wenn du Heute öffnest.";

/**
 * Hardcore, Abenteuer, Entspannt and why one waits. A new Daily may start
 * on any. An existing one goes down always; up only Entspannt → Abenteuer
 * from `raiseFrom`; Hardcore only as a new series (`newSeries`). While a
 * series is held, nothing but a new Hardcore series changes its difficulty.
 */
export function difficultyChoices(
  standing: ProgressStanding | null,
  today: string,
  newSeries: boolean,
): DifficultyChoice[] {
  return (["hardcore", "adventure", "relaxed"] as const).map((difficulty) => ({
    difficulty,
    name: PROGRESS_MARKS[difficulty].name,
    text: DIFFICULTY_TEXTS[difficulty],
    locked: standing
      ? difficultyLock(difficulty, standing, today, newSeries)
      : null,
  }));
}

function difficultyLock(
  difficulty: Difficulty,
  standing: ProgressStanding,
  today: string,
  newSeries: boolean,
): string | null {
  if (difficulty === standing.difficulty) return null;
  if (difficulty === "hardcore")
    return newSeries ? null : "Nur mit einer neuen Serie wählbar.";
  if (standing.held) return HELD_LOCK;
  if (
    difficulty === "adventure" &&
    standing.difficulty === "relaxed" &&
    (standing.raiseFrom === null || today < standing.raiseFrom)
  )
    return standing.raiseFrom
      ? `Zurück auf Abenteuer geht es ab dem ${shortDate(standing.raiseFrom)}, nach 14 Tagen ohne Ausfall.`
      : "Zurück auf Abenteuer geht es nach 14 Tagen ohne Ausfall.";
  return null;
}

/** „Neue Serie auf Hardcore beginnen …“: for a series not on Hardcore yet. */
export function offersNewHardcore(standing: ProgressStanding | null): boolean {
  return !!standing && standing.difficulty !== "hardcore";
}

/** What the disclosure names while closed: „Serie · Abenteuer“, „Level“. */
export function progressSummary(
  mode: ProgressMode,
  difficulty: Difficulty,
): string {
  if (mode === "level") return "Level";
  if (mode === "none") return "Nichts davon";
  return `Serie · ${PROGRESS_MARKS[difficulty].name}`;
}

/** The form's part of it. */
export type ProgressFields = {
  progressMode: ProgressMode;
  difficulty: Difficulty;
  newSeries: boolean;
};

/** What changed, for `PATCH /habits/:id`; a new Hardcore series says so. */
export function progressChanges(
  fields: ProgressFields,
  loaded: HabitResponse,
): Pick<UpdateHabitInput, "progressMode" | "difficulty" | "newSeries"> {
  const standing = progressStanding(loaded);
  const input: Pick<
    UpdateHabitInput,
    "progressMode" | "difficulty" | "newSeries"
  > = {};
  if (fields.progressMode !== standing.mode)
    input.progressMode = fields.progressMode;
  if (
    fields.newSeries &&
    fields.difficulty === "hardcore" &&
    fields.progressMode === "streak"
  ) {
    input.difficulty = "hardcore";
    input.newSeries = true;
  } else if (
    fields.difficulty !== standing.difficulty &&
    fields.difficulty !== "hardcore"
  )
    input.difficulty = fields.difficulty;
  return input;
}
