import type { Refusal } from '../../common/refusal';

/**
 * How a Daily shows its progress (docs/dranbleiben.md › 1): its series by a
 * difficulty, a level value, or nothing. Every change is kept with its moment
 * and reason, and the series is judged by the difficulty in force at each unit.
 */
export const PROGRESS_MODES = ['streak', 'level', 'none'] as const;
export type ProgressMode = (typeof PROGRESS_MODES)[number];

/** Hardcore, Abenteuer, Entspannt: hardest first. */
export const DIFFICULTIES = ['hardcore', 'adventure', 'relaxed'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const PROGRESS_REASONS = [
  'chosen',
  'kept_by_easier',
  'new_hardcore_series',
  'ended',
] as const;
export type ProgressReason = (typeof PROGRESS_REASONS)[number];

export const HELD_DECISIONS = ['keep', 'end', 'level'] as const;
export type HeldDecision = (typeof HELD_DECISIONS)[number];

export const DEFAULT_PROGRESS = {
  mode: 'streak',
  difficulty: 'adventure',
} as const satisfies Progress;

export type Progress = { mode: ProgressMode; difficulty: Difficulty };
export type ProgressChange = Progress & { reason: ProgressReason };

/** The difficulties easier than `difficulty`, the next easier one first. */
export function easierDifficulties(difficulty: Difficulty): Difficulty[] {
  return DIFFICULTIES.slice(DIFFICULTIES.indexOf(difficulty) + 1);
}

/** What the rules need to know about the series as it stands now. */
export type SeriesStanding = {
  /** A series that would end and awaits a decision. */
  held: { keepDifficulty: Difficulty | null } | null;
  /** The first day Entspannt may go up to Abenteuer; null while not Entspannt. */
  raiseFrom: string | null;
};

/**
 * The change a hand edit of mode and difficulty makes, null for none, or why it
 * is refused. Down always; Entspannt → Abenteuer only from `raiseFrom`; Hardcore
 * only as a new series (`newSeries`). While a series is held, its difficulty
 * changes only through the decision (or a new Hardcore series); leaving the
 * series mode then ends it.
 */
export function progressEdit(
  current: Progress,
  wanted: { mode?: ProgressMode; difficulty?: Difficulty; newSeries?: boolean },
  standing: SeriesStanding,
  today: string,
): ProgressChange | null | Refusal {
  const mode = wanted.mode ?? current.mode;
  const difficulty = wanted.difficulty ?? current.difficulty;
  if (wanted.newSeries && difficulty !== 'hardcore')
    return refusal(400, 'Eine neue Serie gibt es nur für Hardcore.');
  if (wanted.newSeries)
    return { mode, difficulty, reason: 'new_hardcore_series' };
  if (difficulty !== current.difficulty) {
    if (difficulty === 'hardcore')
      return refusal(
        409,
        'Hardcore beginnt immer mit einer neuen Serie, die bei 0 anfängt.',
      );
    if (standing.held)
      return refusal(
        409,
        'Deine Serie wartet noch auf eine Entscheidung. Die Frage kommt, wenn du Heute öffnest.',
      );
    const up =
      DIFFICULTIES.indexOf(difficulty) <
      DIFFICULTIES.indexOf(current.difficulty);
    if (up && (standing.raiseFrom === null || today < standing.raiseFrom))
      return refusal(
        409,
        `Zurück auf Abenteuer geht es nach 14 Tagen ohne Ausfall${
          standing.raiseFrom ? `, ab dem ${germanDate(standing.raiseFrom)}` : ''
        }.`,
      );
    return { mode, difficulty, reason: 'chosen' };
  }
  if (mode === current.mode) return null;
  const endsHeld = standing.held !== null && current.mode === 'streak';
  return { mode, difficulty, reason: endsHeld ? 'ended' : 'chosen' };
}

/**
 * The change a decision about a held series makes, or why it is refused:
 * keep it by the easier difficulty that holds it, let it end, or (when no
 * easier difficulty holds it, as from Entspannt) switch to level.
 */
export function heldDecision(
  current: Progress,
  decision: HeldDecision,
  standing: SeriesStanding,
): ProgressChange | Refusal {
  const held = standing.held;
  if (!held || current.mode !== 'streak')
    return refusal(409, 'Diese Serie wartet auf keine Entscheidung.');
  switch (decision) {
    case 'keep':
      return held.keepDifficulty
        ? {
            mode: 'streak',
            difficulty: held.keepDifficulty,
            reason: 'kept_by_easier',
          }
        : refusal(409, 'Keine leichtere Schwierigkeit hält diese Serie.');
    case 'end':
      return {
        mode: 'streak',
        difficulty: current.difficulty,
        reason: 'ended',
      };
    case 'level':
      return held.keepDifficulty
        ? refusal(
            409,
            'Zu Level geht es nur, wenn keine leichtere Schwierigkeit die Serie hält.',
          )
        : { mode: 'level', difficulty: current.difficulty, reason: 'ended' };
  }
}

/** "10.12.2026" */
function germanDate(day: string): string {
  return day.split('-').reverse().join('.');
}

function refusal(status: 400 | 409, message: string): Refusal {
  return { status, message };
}
