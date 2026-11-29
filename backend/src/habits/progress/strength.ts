import type { SeriesUnit } from './series';

/** Half-life of 13 units, like Loop Habit Tracker. */
const FACTOR = 0.5 ** (1 / 13);

/**
 * A Daily's strength, 0–100 (docs/dranbleiben.md › Stärke): per unit in
 * order `s = s·f + d·(1−f)`, `d` 1 for done and 0 for missed (a hand skip
 * too, except before `legacyBefore` where it was neutral); a weekly goal's
 * settled week gives `completions / goal`. Neutral units leave it as it is.
 */
export function strength(
  units: SeriesUnit[],
  legacyBefore: string | null,
): number {
  let value = 0;
  for (const unit of [...units].sort((a, b) => a.at.localeCompare(b.at))) {
    const done = doneShare(unit, legacyBefore);
    if (done !== null) value = value * FACTOR + done * (1 - FACTOR);
  }
  return Math.round(value * 100);
}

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
