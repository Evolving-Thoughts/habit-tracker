import type { Postponed } from "../types/postpone";
import { addDays } from "./date";
import { shortDate, weekdayName } from "./history";

/**
 * Often postponed quests (docs/postponed-quests.md): what the card says and
 * when a move asks first. The server counts (`postpone-count.ts`) and says
 * which count a move to a later day would bring when it should ask
 * (`question`); here only the move's day and the setting decide.
 */

/** From this count on, the card says how often. */
export const SHOWN_FROM = 3;

/**
 * The count the question names when moving to `date` should ask first,
 * else null: only a move to a day after today puts a quest off, and only
 * while the setting asks.
 */
export function questionCount(
  postponed: Postponed | null | undefined,
  date: string,
  today: string,
  askOnPostpone: boolean,
): number | null {
  if (!askOnPostpone || !postponed?.question || date <= today) return null;
  return postponed.question;
}

/** "Mo., 23. Nov." */
export function shortDayLabel(date: string): string {
  return `${weekdayName(date).slice(0, 2)}., ${shortDate(date)}`;
}

/** The card's chip from the 3rd time: "zum 3. Mal verschoben", "seit Mo., 23. Nov.". */
export function postponedChip(
  postponed: Postponed | null | undefined,
): { text: string; since: string } | null {
  if (!postponed || postponed.count < SHOWN_FROM) return null;
  return {
    text: `zum ${postponed.count}. Mal verschoben`,
    since: `seit ${shortDayLabel(postponed.since)}`,
  };
}

/** "„Steuer sortieren“ zum 3. Mal verschieben?" */
export function questionTitle(title: string, count: number): string {
  return `„${title}“ zum ${count}. Mal verschieben?`;
}

/**
 * How long the quest waits, in words: "seit gestern", "seit Montag" within
 * a week, else "seit dem 23. Nov.".
 */
export function waitingSince(since: string, today: string): string {
  if (since >= addDays(today, -1)) return "seit gestern";
  if (since > addDays(today, -7)) return `seit ${weekdayName(since)}`;
  return `seit dem ${shortDate(since)}`;
}

/** The quiet way on: "Trotzdem auf morgen", or to whatever day it was going. */
export function goOnLabel(date: string, today: string): string {
  return date === addDays(today, 1)
    ? "Trotzdem auf morgen"
    : `Trotzdem auf ${shortDayLabel(date)}`;
}
