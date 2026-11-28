import type { DayEntry } from "./day-entry";
import type { DayTally } from "./day-tally";

/*
 * Heute on another day (‹ › in its head, docs/day-order.md › Andere Tage).
 * The day comes from the Plan's read (`GET /day-planner/plan`, one day), so
 * a past day shows what was done and a later day what is planned, with the
 * daily runs the schedule forecasts. Its cards are Heute's, on the day
 * entries of the Plan's read (`planRead`).
 */

/** "Gestern", "Morgen", "in 3 Tagen", "vor 5 Tagen"; null for today. */
export function relationLabel(date: string, today: string): string | null {
  const days = Math.round(
    (Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) /
      86_400_000,
  );
  if (days === 0) return null;
  if (days === -1) return "Gestern";
  if (days === 1) return "Morgen";
  if (days === -2) return "Vorgestern";
  if (days === 2) return "Übermorgen";
  return days < 0 ? `vor ${-days} Tagen` : `in ${days} Tagen`;
}

/** The day counted like every view counts one. */
export function tallyOfEntries(entries: readonly DayEntry[]): DayTally {
  const tally: DayTally = { completed: 0, open: 0, carriedOver: 0, skipped: 0 };
  for (const entry of entries) {
    // A Google event is not the person's to do: it does not count.
    if (entry.kind === "event") continue;
    if (entry.status === "completed") tally.completed += 1;
    else if (entry.status === "skipped") tally.skipped += 1;
    else tally[entry.isOverdue ? "carriedOver" : "open"] += 1;
  }
  return tally;
}
