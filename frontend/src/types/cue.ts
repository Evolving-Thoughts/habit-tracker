/**
 * When a Daily happens as a situation (docs/routine-cues.md): right after
 * another Daily, or in the person's own words. Cards say "nach <title>" or
 * the words as they are.
 */
export type Cue =
  | { kind: "habit"; habitId: number; title: string }
  | { kind: "text"; text: string };

/** A Daily named by its title, as the "Wann?" links show it. */
export type HabitLink = { id: number; title: string };
