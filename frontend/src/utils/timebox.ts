import { clockLabel } from "./logbook";

/**
 * Planen per Ziehen (docs/timebox.md): a quest dragged from Heute's list
 * into the day calendar gets the day shown and the time it was dropped on,
 * its Soll stays its length; it becomes an appointment (Termin). The same
 * grid moves an own appointment's block in the calendar and drags its end.
 */

/** A drop and a dragged block snap to quarter hours. */
export const TIMEBOX_SNAP = 15;
/** How long a quest without a Soll takes on the axis, as any appointment. */
export const TIMEBOX_DEFAULT_MINUTES = 30;
const DAY_MINUTES = 24 * 60;

/** The lane of a day calendar that takes a dragged quest. */
export const TIMEBOX_DROP = "[data-timebox-lane]";

/** The length a quest takes once dropped: its Soll, else half an hour. */
export function timeboxMinutes(planned: number | null | undefined): number {
  return planned && planned > 0 ? planned : TIMEBOX_DEFAULT_MINUTES;
}

const snap = (minutes: number) =>
  Math.round(minutes / TIMEBOX_SNAP) * TIMEBOX_SNAP;

/**
 * Where on the axis a pointer at `y` is: minutes after midnight, from the
 * lane's box and the hours it shows.
 */
export function minuteAt(
  y: number,
  lane: { top: number; height: number },
  axis: { from: number; to: number },
): number {
  const total = (axis.to - axis.from) * 60;
  const share = lane.height > 0 ? (y - lane.top) / lane.height : 0;
  return axis.from * 60 + share * total;
}

/**
 * The start of a block of `minutes` placed at `pointer`: on the quarter
 * hour, and whole within the day (it never runs past midnight).
 */
export function snappedStart(pointer: number, minutes: number): number {
  const room = DAY_MINUTES - Math.min(minutes, DAY_MINUTES);
  const latest = Math.floor(room / TIMEBOX_SNAP) * TIMEBOX_SNAP;
  return Math.max(0, Math.min(snap(pointer), latest));
}

/**
 * Where a dragged appointment's end may go: on the quarter hour, at least
 * one step after its start, never past midnight.
 */
export function snappedEnd(pointer: number, start: number): number {
  return Math.max(start + TIMEBOX_SNAP, Math.min(snap(pointer), DAY_MINUTES));
}

/**
 * The status line while a quest is over the calendar; `now` (minutes, on
 * today only) adds that the time is already over, and the drop still goes.
 */
export function timeboxHint(
  title: string,
  start: number,
  now: number | null = null,
): string {
  const over = now !== null && start < now ? ", schon vorbei" : "";
  return `Loslassen legt „${title}“ auf ${clockLabel(start)}${over}. Escape bricht ab.`;
}

/** The undo toast after a drop. */
export function timeboxDoneLine(title: string, start: number): string {
  return `„${title}“ um ${clockLabel(start)} eingeplant`;
}

/** Announced after a drop, for screen readers. */
export function timeboxAnnouncement(
  title: string,
  start: number,
  minutes: number,
): string {
  return `„${title}“ steht jetzt von ${clockLabel(start)} bis ${clockLabel(Math.min(start + minutes, DAY_MINUTES))} im Kalender.`;
}

/** What a Daily's run says when dropped on the calendar: its time is its schedule's. */
export function runTimeLine(title: string): string {
  return `„${title}“ ist ein Daily: Seine Uhrzeit steht in seinem Zeitplan.`;
}

/** After an appointment's block was moved or lengthened in the calendar. */
export function blockMovedLine(
  title: string,
  start: number,
  end: number,
): string {
  return `„${title}“ geht jetzt von ${clockLabel(start)} bis ${clockLabel(end)}.`;
}
