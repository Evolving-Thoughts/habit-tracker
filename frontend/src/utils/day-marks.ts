import type { HabitResponse } from "../types/habit";

/** One day of a Daily's 14-day history strip. */
export type HistoryDay = NonNullable<
  HabitResponse["streak"]["recentDays"]
>[number];
/** The server's states, and `away`: a free day inside an Auszeit of the Daily. */
export type DayMarkState = HistoryDay["state"] | "away";
/** A strip day as the Dailies page draws it, an Auszeit's days told apart. */
export type StripDay = Omit<HistoryDay, "state"> & { state: DayMarkState };

/**
 * The glyph and the words of each day state in the history strip. The
 * strip and its legend both read them, so the two always match; the shape
 * differs per state, never only the colour (DESIGN.md).
 */
export const DAY_MARKS: Record<DayMarkState, { glyph: string; label: string }> =
  {
    done: { glyph: "✓", label: "Erledigt" },
    missed: { glyph: "−", label: "Verpasst" },
    skipped: { glyph: "↷", label: "Übersprungen" },
    open: { glyph: "○", label: "Noch offen" },
    free: { glyph: "·", label: "Kein Eintrag" },
    away: { glyph: "‖", label: "Auszeit" },
  };

/** The order the legend names the states in; `away` only where one shows. */
export const DAY_MARK_ORDER: DayMarkState[] = [
  "done",
  "missed",
  "skipped",
  "open",
  "free",
];
