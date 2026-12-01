import { APP_LOCALE } from "./locale";
import type { MonthChallenge } from "../types/month-challenge";
import {
  entryKey,
  isItem,
  type EventEntry,
  type ItemEntry,
  type RunEntry,
  type TodayRead,
} from "./day-entry";
import { anchoredOrder, withAnchors } from "./day-order";
import { tallyOfEntries, type DayTally } from "./day-tally";
import { chainLinks, waitsForCue } from "./routine-cue";

/*
 * Heute's agenda: today's entries (`todayRead`) arranged around what is up
 * now. Heute and the Fokus-Modus read the day through it; the other days
 * read theirs straight from the Plan (`TodayOtherDay`). Cards, moves and
 * keys work on the same entries (`day-entry.ts`, `day-move.ts`).
 */

/**
 * A row of the order of the day: an own quest or run, or a Google event,
 * which holds a place among them, at its start on the clock, but never
 * moves in time.
 */
export type OrderRow = ItemEntry | EventEntry;

/**
 * An appointment of the day at its start: a timed quest or run, or a
 * calendar event. `past` once it is over: an item after its window, an
 * event after its end.
 */
export type AppointmentEntry = {
  entry: ItemEntry | EventEntry;
  minutes: number;
  time: string;
  past: boolean;
};

/**
 * One entry of Heute's list below the focus card: an item that only has its
 * day (no time), or an appointment anchored by its time.
 */
export type ListEntry =
  | AppointmentEntry
  | { entry: ItemEntry; time: null; past: false };

export type TodayAgenda = {
  /**
   * The one thing that is up now, shown large with its why: the open item
   * the stopwatch is on (`timed`), else what is due (`due`). The Turn Rule:
   * nothing else takes the focus from a stopwatch.
   */
  focus: ItemEntry | null;
  /** The open item the stopwatch runs or is paused on (`timedKey`); null without one. */
  timed: ItemEntry | null;
  /** What is up now by the clock and the order (`currentItem`), whatever the stopwatch is on. */
  due: ItemEntry | null;
  /** Start and end of the focus when it is an appointment whose turn it is. */
  focusWindow: AppointmentWindow | null;
  /** Open items from earlier days, offered for catching up. */
  carriedOver: ItemEntry[];
  /**
   * Today's open appointments, timed dailies and events by clock, without
   * the focus. Heute lists them in the order of the day, anchored by time.
   */
  appointments: AppointmentEntry[];
  /**
   * The rest of the day in one sequence, without the focus: the order of
   * the day with the appointments and the calendar's events anchored in it
   * (`day-order.ts`). In the evening
   * today's open run of the Monats-Challenge leads it (`eveningChallenge`).
   */
  list: ListEntry[];
  /**
   * Today's open run of the Monats-Challenge while it stands at the head of
   * `list`, right below the focus card, out of its stored place: from the
   * challenge's reminder time (19:00 without one) until it is done or
   * skipped. A run carried over from an earlier day comes up out of
   * `carriedOver` then. Null at any other time, and when the run is the
   * focus itself.
   */
  eveningChallenge: RunEntry | null;
  /**
   * Every open item of today in the order of the day, the focus included:
   * what a new order is written from, so appointments keep their place.
   */
  sequence: ItemEntry[];
  /** `sequence` with the Google events at their places: what a drag writes. */
  dayOrder: OrderRow[];
  /** The first of `appointments` that has not begun yet. */
  nextAppointment: AppointmentEntry | null;
  /**
   * Everything open that only has its day, in the order of the day. Its first
   * entry is the focus unless an appointment is running right now.
   */
  queue: ItemEntry[];
  resolved: ItemEntry[];
  /**
   * Google events ticked off: under "abgeschlossen" with the resolved
   * items, never counted in the tally (they are no quests).
   */
  resolvedEvents: EventEntry[];
  /** The day counted by the rule all views share (`day-tally.ts`). */
  tally: DayTally;
};

/**
 * How long an appointment without a planned duration stays its turn: long
 * enough for a short call, short enough not to hold the focus card all
 * morning when nobody set a duration.
 */
export const DEFAULT_APPOINTMENT_MINUTES = 30;

/** Minutes since midnight: an appointment's turn, from start until end. */
export type AppointmentWindow = { start: number; end: number };

const timeFormat = new Intl.DateTimeFormat(APP_LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Berlin",
});

function clockOf(instant: string): { minutes: number; time: string } {
  const time = timeFormat.format(new Date(instant));
  const [hours, minutes] = time.split(":").map(Number);
  return { minutes: hours! * 60 + minutes!, time };
}

/**
 * The clock time an appointment, timed daily or event is fixed to, if it
 * has one.
 */
export function plannedClock(entry: {
  timeOfDay: string | null;
}): { minutes: number; time: string } | null {
  if (!entry.timeOfDay) return null;
  const [hours, minutes] = entry.timeOfDay.split(":").map(Number);
  return {
    minutes: hours! * 60 + minutes!,
    time: entry.timeOfDay.slice(0, 5),
  };
}

/** Without a reminder time, the challenge's run moves up at 19:00. */
export const CHALLENGE_EVENING_MINUTES = 19 * 60;

/**
 * From when on today's open run of the Monats-Challenge stands right below
 * the focus card: the challenge's reminder time ("HH:MM", Berlin), or
 * CHALLENGE_EVENING_MINUTES when it has none. Minutes since midnight.
 */
export function challengeEveningAt(challenge: MonthChallenge): number {
  if (!challenge.reminderTime) return CHALLENGE_EVENING_MINUTES;
  const [hours, minutes] = challenge.reminderTime.split(":").map(Number);
  return hours! * 60 + minutes!;
}

/**
 * Today's open run of the running Monats-Challenge: the run the server names
 * (`todayOccurrenceId`), still open; on today or carried over into it from
 * an earlier day (a weekly target's run, say). Null without one.
 */
export function openChallengeRun(read: TodayRead): RunEntry | null {
  const challenge = read.monthChallenge;
  if (!challenge || challenge.todayRun !== "open") return null;
  return (
    read.entries.find(
      (entry): entry is RunEntry =>
        entry.kind === "run" &&
        entry.occurrenceId === challenge.todayOccurrenceId &&
        entry.status === "pending",
    ) ?? null
  );
}

/** When an appointment or timed daily is its turn; null without a time. */
export function appointmentWindow(item: {
  timeOfDay: string | null;
  plannedDurationMinutes: number | null;
}): AppointmentWindow | null {
  const clock = plannedClock(item);
  if (!clock) return null;
  return {
    start: clock.minutes,
    end:
      clock.minutes +
      (item.plannedDurationMinutes ?? DEFAULT_APPOINTMENT_MINUTES),
  };
}

/** "09:00–10:00" for a window, in minutes since midnight. */
export function formatWindow(window: AppointmentWindow): string {
  const clock = (minutes: number) => {
    const wrapped = ((minutes % 1440) + 1440) % 1440;
    return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
  };
  return `${clock(window.start)}–${clock(window.end)}`;
}

/**
 * What is up now: the one rule Heute's focus card and the Fokus-Modus share.
 * Once the day has a stored order (an open item carries a dayPosition), it
 * is the first open item in that order, an appointment too, even one that
 * has not started yet. Without a stored order an appointment is up from its
 * start until its end (start plus its planned duration, or
 * DEFAULT_APPOINTMENT_MINUTES); when several are, the one that began last.
 * Otherwise it is the first untimed item of the order (`queue`), or nothing
 * when only appointments are left and none is running.
 */
export function currentItem(
  pending: readonly ItemEntry[],
  queue: readonly ItemEntry[],
  now: number,
): ItemEntry | null {
  if (pending.some((item) => item.dayPosition != null)) return pending[0] ?? null;
  let running: { item: ItemEntry; start: number } | null = null;
  for (const item of pending) {
    const window = appointmentWindow(item);
    if (!window || window.start > now || now >= window.end) continue;
    if (!running || window.start > running.start)
      running = { item, start: window.start };
  }
  return (
    running?.item ??
    queue.find((item) => !waitsForCue(item, pending)) ??
    queue[0] ??
    null
  );
}

/**
 * The next minute at which `currentItem` or the list of appointments can
 * change: an appointment starts (and the next one is another) or ends (and
 * is over), or the evening begins for an open run of the Monats-Challenge
 * (`challengeEveningAt`). With `leadMinutes`, also that long before an
 * appointment starts, for a view that names it ahead (`soonAppointment`).
 * Null when nothing changes any more today. A timer waits for exactly this
 * instead of polling the clock.
 */
export function nextChangeAt(
  read: TodayRead,
  now: number,
  leadMinutes = 0,
): number | null {
  const moments: number[] = [];
  const ahead = (start: number) => (leadMinutes ? [start - leadMinutes] : []);
  for (const entry of read.entries) {
    if (entry.kind === "event") {
      const { minutes } = plannedClock(entry)!;
      moments.push(...ahead(minutes), minutes + 1, eventEnd(entry));
      continue;
    }
    if (entry.status !== "pending" || entry.isOverdue) continue;
    const window = appointmentWindow(entry);
    if (window)
      moments.push(
        ...ahead(window.start),
        window.start,
        window.start + 1,
        window.end,
      );
  }
  if (openChallengeRun(read))
    moments.push(challengeEveningAt(read.monthChallenge!));
  const later = moments.filter((moment) => moment > now && moment < 1440);
  return later.length ? Math.min(...later) : null;
}

/** Where an event ends today; one running past midnight ends at 1440. */
function eventEnd(event: EventEntry): number {
  const start = clockOf(event.start).minutes;
  const end = clockOf(event.end).minutes;
  const length = Date.parse(event.end) - Date.parse(event.start);
  return end < start || length >= 86_400_000 ? 1440 : end;
}

/**
 * Arranges today around what is up now. `now` is minutes since midnight in
 * Berlin. The focus card always heads the day; in the evening today's open
 * run of the Monats-Challenge follows it right away (`eveningChallenge`).
 * With `timedKey` (the `entryKey` of what the stopwatch is on, running or
 * paused) that item is the focus while it is open, wherever it is stored,
 * one carried over from an earlier day too.
 */
export function arrangeToday(
  read: TodayRead,
  now: number,
  timedKey: string | null = null,
): TodayAgenda {
  const items = read.entries.filter(isItem);
  const timed = timedKey
    ? (items.find(
        (item) => item.status === "pending" && entryKey(item) === timedKey,
      ) ?? null)
    : null;
  let carriedOver = items.filter(
    (item) => item.isOverdue && item.status === "pending" && item !== timed,
  );
  const today = items.filter((item) => !item.isOverdue);
  const pending = today.filter((item) => item.status === "pending");
  const resolved = today.filter((item) => item.status !== "pending");

  const clocked = pending
    .flatMap((item) => {
      const clock = plannedClock(item);
      return clock ? [{ item, clock }] : [];
    })
    .sort((first, second) => first.clock.minutes - second.clock.minutes);
  const queue = pending.filter((item) => plannedClock(item) === null);
  const due = currentItem(pending, queue, now);
  const focus = timed ?? due;

  // A ticked-off event leaves the open list for "abgeschlossen"; the day
  // calendar on the side keeps it.
  const events = read.entries.filter(
    (entry): entry is EventEntry => entry.kind === "event",
  );
  const openEvents: AppointmentEntry[] = events
    .filter((event) => event.status === "pending")
    .map((event) => ({
      entry: event,
      ...plannedClock(event)!,
      past: eventEnd(event) <= now,
    }));
  const timedItems: AppointmentEntry[] = clocked
    .filter(({ item }) => item !== focus)
    .map(({ item, clock }) => ({
      entry: item,
      ...clock,
      past: appointmentWindow(item)!.end <= now,
    }));
  const appointments = [...timedItems, ...openEvents].sort(
    (first, second) => first.minutes - second.minutes,
  );

  // The server sends the day in its order; the events join at their places
  // (one never sorted right after the appointment before it on the clock).
  const dayOrder = withAnchors<OrderRow>(
    pending,
    openEvents.map(({ entry }) => entry),
  );
  const anchored = new Map<OrderRow, AppointmentEntry>(
    appointments.map((appointment) => [appointment.entry, appointment]),
  );
  const list: ListEntry[] = dayOrder
    .filter((row) => row !== focus)
    .map(
      (row) =>
        anchored.get(row) ?? { entry: row as ItemEntry, time: null, past: false },
    );

  // "Am Ende vom Tag": the challenge's open run moves up below the focus.
  const run = openChallengeRun(read);
  const eveningChallenge =
    run && run !== focus && now >= challengeEveningAt(read.monthChallenge!)
      ? run
      : null;
  if (eveningChallenge?.isOverdue) {
    carriedOver = carriedOver.filter((item) => item !== eveningChallenge);
    list.unshift({ entry: eveningChallenge, time: null, past: false });
  } else if (eveningChallenge) {
    const index = list.findIndex(({ entry }) => entry === eveningChallenge);
    if (index > 0) list.unshift(...list.splice(index, 1));
  }

  return {
    focus,
    timed,
    due,
    focusWindow: focus ? appointmentWindow(focus) : null,
    carriedOver,
    appointments,
    list,
    eveningChallenge,
    sequence: dayOrder.filter(isItem),
    dayOrder,
    nextAppointment:
      appointments.find((entry) => entry.minutes >= now) ?? null,
    queue,
    resolved,
    resolvedEvents: events.filter((event) => event.status !== "pending"),
    tally: tallyOfEntries(read.entries),
  };
}

/**
 * The rows Heute lets you sort, top to bottom: the focus card first, then
 * the list below it. A Google event holds its row: it never lifts on its
 * own day's clock, but a card dropped next to it keeps that place.
 */
export function sortableRows(agenda: TodayAgenda): OrderRow[] {
  return [
    ...(agenda.focus ? [agenda.focus] : []),
    ...agenda.list.map(({ entry }) => entry),
  ];
}

/**
 * The rows of `sortableRows` that hang in a routine's chain (`chainLinks`)
 * and where their line stands: under the ring, or after the time column
 * when the chain's head is an appointment (docs/routine-cues.md › Chain
 * line).
 */
export function chainIndents(
  agenda: TodayAgenda,
): Map<OrderRow, "ring" | "time"> {
  const rows = sortableRows(agenda);
  const links = chainLinks(
    rows.map((row) =>
      row.kind === "run" ? { habitId: row.habitId, cue: row.cue } : null,
    ),
  );
  const timed = new Set<OrderRow>(
    agenda.appointments.map(({ entry }) => entry),
  );
  const indents = new Map<OrderRow, "ring" | "time">();
  let head: OrderRow | undefined;
  rows.forEach((row, index) => {
    if (!links[index]) head = row;
    else indents.set(row, head && timed.has(head) ? "time" : "ring");
  });
  return indents;
}

/** How long before its start the Fokus-Modus names an appointment. */
export const APPOINTMENT_LEAD_MINUTES = 15;

/**
 * The next appointment when it starts within `leadMinutes`; null while it
 * is further away, so the time before it stays free of it.
 */
export function soonAppointment(
  agenda: TodayAgenda,
  now: number,
  leadMinutes = APPOINTMENT_LEAD_MINUTES,
): AppointmentEntry | null {
  const entry = agenda.nextAppointment;
  return entry && entry.minutes - now <= leadMinutes ? entry : null;
}

/**
 * Today's read with its open items and events in the order `sequence`
 * gives, appointments and events kept on the clock, each with its new
 * stored place. Everything else keeps its place, so the result reads like
 * the server's answer.
 */
export function withDayOrder(
  read: TodayRead,
  sequence: readonly OrderRow[],
): TodayRead {
  return withPlaces(
    read,
    anchoredOrder(sequence).map((row, dayPosition) => ({
      key: entryKey(row),
      dayPosition,
    })),
  );
}

/**
 * Today's read with the rows `places` names (by `entryKey`) in that order
 * and at the stored places given, null for never sorted; the rest keeps
 * its place. What an undo of a stored order shows at once.
 */
export function withPlaces(
  read: TodayRead,
  places: readonly { key: string; dayPosition: number | null }[],
): TodayRead {
  const byKey = new Map(read.entries.map((entry) => [entryKey(entry), entry]));
  const placed = places.flatMap(({ key, dayPosition }) => {
    const entry = byKey.get(key);
    return entry && (isItem(entry) || entry.kind === "event")
      ? [{ ...entry, dayPosition }]
      : [];
  });
  const named = new Map(placed.map((row) => [entryKey(row), row]));
  // The items take the places of the items they reorder, one after another.
  const items = placed.filter(isItem);
  return {
    ...read,
    entries: read.entries.map((entry) => {
      const row = named.get(entryKey(entry));
      if (!row) return entry;
      return row.kind === "event" ? row : items.shift()!;
    }),
  };
}

/** "Donnerstag, 12. Nov." for an ISO day. */
export function formatDayHeading(date: string): string {
  return new Intl.DateTimeFormat(APP_LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

/** "1 Std. 10 Min." or "25 Min." */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} Min.`;
  return rest ? `${hours} Std. ${rest} Min.` : `${hours} Std.`;
}

export function nowInBerlin(date = new Date()): number {
  return clockOf(date.toISOString()).minutes;
}
