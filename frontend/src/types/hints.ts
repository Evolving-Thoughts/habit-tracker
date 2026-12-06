/**
 * Hints from research (docs/hints.md): every hint of the catalog, in the
 * backend's order (`backend/src/hints/hint-ids.ts`), and what the server
 * keeps of them per person.
 */
export const HINT_IDS = [
  "cue-anchor",
  "start-simple",
  "missed-day",
  "planning-buffer",
  "fixed-time",
  "effort-goal",
  "campaign-why",
  "habit-two-months",
  "obstacle-plan",
  "fresh-start",
  "micro-break",
  "kind-restart",
] as const;

export type HintId = (typeof HINT_IDS)[number];

/** GET /hints, and the answer to every hint write. */
export type HintsResponse = {
  /** "Hinweise zeigen"; on until switched off. */
  enabled: boolean;
  /** The hints this person tapped "Verstanden" on, in catalog order. */
  acknowledged: HintId[];
};
