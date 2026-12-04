/**
 * Every hint of the catalog (docs/research/hinweise.md, docs/hints.md), in
 * the same order as the frontend's `HINT_IDS`. Texts and places live in the
 * frontend; the server only keeps who has tapped "Verstanden" on which.
 */
export const HINT_IDS = [
  'cue-anchor',
  'start-simple',
  'missed-day',
  'planning-buffer',
  'fixed-time',
  'effort-goal',
  'campaign-why',
  'habit-two-months',
  'obstacle-plan',
  'fresh-start',
  'micro-break',
  'kind-restart',
] as const;

export type HintId = (typeof HINT_IDS)[number];

export function isHintId(value: string): value is HintId {
  return (HINT_IDS as readonly string[]).includes(value);
}
