import type { SeriesUnit } from './series';

/** Extra share lost by the 1st, 2nd and 3rd (and every further) miss in a row. */
const CUT_IN_A_ROW = [0, 0.1, 0.15] as const;

/**
 * A Daily's strength, 0–100 (docs/dranbleiben.md › Stärke): per unit in
 * order `s = s·f + d·(1−f)`, `d` 1 for done and 0 for missed (a hand skip
 * too, except before `legacyBefore` where it was neutral); a weekly goal's
 * settled week gives `completions / goal`. Neutral units leave it as it is.
 * A miss after a miss costs a share more (`CUT_IN_A_ROW`).
 */
export function strength(
  units: SeriesUnit[],
  legacyBefore: string | null,
): number {
  let value = 0;
  let inARow = 0;
  for (const unit of [...units].sort((a, b) => a.at.localeCompare(b.at))) {
    const done = doneShare(unit, legacyBefore);
    if (done === null) continue;
    const factor = factorOf(unit);
    value = value * factor + done * (1 - factor);
    if (isMiss(unit, done)) {
      inARow += 1;
      value *= 1 - CUT_IN_A_ROW[Math.min(inARow, CUT_IN_A_ROW.length) - 1];
    } else if (done === 1) inARow = 0;
  }
  return Math.round(value * 100);
}

/**
 * Loop Habit Tracker's half-life of 13/√(runs per day) days, taken per
 * unit: `√(days · runs) / 13` halvings for a unit of `runs` over `days`.
 */
function factorOf(unit: SeriesUnit): number {
  const daysTimesRuns =
    unit.kind === 'week' ? 7 * unit.target : (unit.everyDays ?? 1);
  return 0.5 ** (Math.sqrt(daysTimesRuns) / 13);
}

/**
 * A missed run, or a week with less than half its goal. A week with half or
 * more neither adds to a row of misses nor ends it.
 */
const isMiss = (unit: SeriesUnit, done: number) =>
  unit.kind === 'week' ? done < 0.5 : done === 0;

function doneShare(
  unit: SeriesUnit,
  legacyBefore: string | null,
): number | null {
  if (unit.kind === 'week') {
    if (unit.completions >= unit.target) return 1;
    return unit.settled ? unit.completions / unit.target : null;
  }
  switch (unit.outcome) {
    case 'done':
      return 1;
    case 'missed':
      return 0;
    case 'skipped':
      return legacyBefore === null || unit.at < legacyBefore ? null : 0;
    default:
      return null;
  }
}
