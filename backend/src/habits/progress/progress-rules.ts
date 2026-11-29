import type { Refusal } from '../../common/refusal';

/**
 * How a Daily shows its progress (docs/dranbleiben.md › 1): its series by a
 * level, a strength value, or nothing. Every change is kept with its moment
 * and reason, and the series is judged by the level in force at each unit.
 */
export const PROGRESS_MODES = ['streak', 'strength', 'none'] as const;
export type ProgressMode = (typeof PROGRESS_MODES)[number];

/** Streng, Normal, Locker: strictest first. */
export const STREAK_LEVELS = ['strict', 'normal', 'easy'] as const;
export type StreakLevel = (typeof STREAK_LEVELS)[number];

export const PROGRESS_REASONS = [
  'chosen',
  'kept_by_easier',
  'new_strict_series',
  'ended',
] as const;
export type ProgressReason = (typeof PROGRESS_REASONS)[number];

export const HELD_DECISIONS = ['keep', 'end', 'strength'] as const;
export type HeldDecision = (typeof HELD_DECISIONS)[number];

export const DEFAULT_PROGRESS = {
  mode: 'streak',
  level: 'normal',
} as const satisfies Progress;

export type Progress = { mode: ProgressMode; level: StreakLevel };
export type ProgressChange = Progress & { reason: ProgressReason };

/** The levels easier than `level`, the next easier one first. */
export function easierLevels(level: StreakLevel): StreakLevel[] {
  return STREAK_LEVELS.slice(STREAK_LEVELS.indexOf(level) + 1);
}

/** What the rules need to know about the series as it stands now. */
export type SeriesStanding = {
  /** A series that would end and awaits a decision. */
  held: { keepLevel: StreakLevel | null } | null;
  /** The first day Locker may go up to Normal; null while not Locker. */
  raiseFrom: string | null;
};

/**
 * The change a hand edit of mode and level makes, null for none, or why it
 * is refused. Down always; Locker → Normal only from `raiseFrom`; Streng
 * only as a new series (`newSeries`). While a series is held, its level
 * changes only through the decision (or a new Streng series); leaving the
 * series mode then ends it.
 */
export function progressEdit(
  current: Progress,
  wanted: { mode?: ProgressMode; level?: StreakLevel; newSeries?: boolean },
  standing: SeriesStanding,
  today: string,
): ProgressChange | null | Refusal {
  const mode = wanted.mode ?? current.mode;
  const level = wanted.level ?? current.level;
  if (wanted.newSeries && level !== 'strict')
    return refusal(400, 'Eine neue Serie gibt es nur für Streng.');
  if (wanted.newSeries) return { mode, level, reason: 'new_strict_series' };
  if (level !== current.level) {
    if (level === 'strict')
      return refusal(
        409,
        'Streng beginnt immer mit einer neuen Serie, die bei 0 anfängt.',
      );
    if (standing.held)
      return refusal(
        409,
        'Deine Serie wartet noch auf eine Entscheidung. Die Frage kommt, wenn du Heute öffnest.',
      );
    const up =
      STREAK_LEVELS.indexOf(level) < STREAK_LEVELS.indexOf(current.level);
    if (up && (standing.raiseFrom === null || today < standing.raiseFrom))
      return refusal(
        409,
        `Zurück auf Normal geht es nach 14 Tagen ohne Ausfall${
          standing.raiseFrom
            ? `, ab dem ${germanDate(standing.raiseFrom)}`
            : ''
        }.`,
      );
    return { mode, level, reason: 'chosen' };
  }
  if (mode === current.mode) return null;
  const endsHeld = standing.held !== null && current.mode === 'streak';
  return { mode, level, reason: endsHeld ? 'ended' : 'chosen' };
}

/**
 * The change a decision about a held series makes, or why it is refused:
 * keep it by the easier level that holds it, let it end, or (when no
 * easier level holds it, as from Locker) switch to strength.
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
      return held.keepLevel
        ? { mode: 'streak', level: held.keepLevel, reason: 'kept_by_easier' }
        : refusal(409, 'Keine leichtere Stufe hält diese Serie.');
    case 'end':
      return { mode: 'streak', level: current.level, reason: 'ended' };
    case 'strength':
      return held.keepLevel
        ? refusal(
            409,
            'Zu Stärke geht es nur, wenn keine leichtere Stufe die Serie hält.',
          )
        : { mode: 'strength', level: current.level, reason: 'ended' };
  }
}

/** "10.12.2026" */
function germanDate(day: string): string {
  return day.split('-').reverse().join('.');
}

function refusal(status: 400 | 409, message: string): Refusal {
  return { status, message };
}
