import type { ItemTarget } from "../types/item-target";
import {
  dragOf,
  entryKey,
  isOpenItem,
  orderRef,
  withinWindow,
  type DayEntry,
  type EntryDay,
  type ItemEntry,
  type PlanRead,
  type QuestEntry,
  type RunEntry,
  type TodayRead,
} from "./day-entry";
import {
  anchoredOrder,
  clockBoundIndex,
  type OrderRef,
  type StoredPlace,
} from "./day-order";
import { eventStaysLine, forecastStaysLine, runWindowLine } from "./day-drop";
import {
  entryRow,
  movedLine,
  targetOf,
  type QuestRow,
  type RunRow,
} from "./row-actions";
import { nextInRoutine } from "./routine-cue";
import {
  groupKey,
  groupTitle,
  groupedOrder,
  groupedStepTarget,
  groupedTarget,
  showsGroups,
  type Groupable,
} from "./questlog-groups";
import {
  sortableRows,
  withDayOrder,
  withPlaces,
  type OrderRow,
  type TodayAgenda,
} from "./today-agenda";
import {
  doneEntries,
  openEntries,
  questlogEntry,
  type QuestlogQuest,
} from "./week-plan";

/*
 * Every change to an order, one engine for Heute, its other days, the Plan,
 * the Questlog, the quick add and the Fokus-Modus: a drag, a keyboard step,
 * a new quest on top, "Nicht jetzt" to the end of the day and the
 * Questlog's own order. Each change answers the same way (`OrderOutcome`):
 * what to show at once, its writes in order, the status line and the error
 * text; or a refusal with its reason; or null when nothing changes.
 * `useOrderChanges` shows, writes and takes back. Heute adds its own
 * product rules as input: the focus card and the evening's challenge run
 * stand apart from their stored place, carried-over items have none, and a
 * step passes over Google events. See docs/day-order.md.
 */

/** One write of a change; `sendOrderWrites` sends them in the order given. */
export type MoveWrite =
  /** Reschedules a quest or run (`writeMove`); `confirmFixed` keeps an appointment's time. */
  | { type: "move"; target: ItemTarget; date: string; confirmFixed: boolean }
  /** Gives a quest of the Questlog its day, with the Questlog's own save. */
  | { type: "plan"; quest: QuestlogQuest; date: string }
  /** Takes a quest's day away: it goes back into the Questlog. */
  | { type: "unplan"; todoId: number }
  | { type: "order-day"; order: OrderRef[] }
  /** Gives rows their stored places back as they stood, never sorted included. */
  | { type: "places"; places: StoredPlace[] }
  | { type: "order-questlog"; order: number[] };

/** A change that lands: `shown` at once, then written; a failure takes it back. */
export type OrderChange<S> = {
  shown: S;
  writes: MoveWrite[];
  /** The status line, read out since the card itself moved. */
  line: string;
  fallbackError: string;
};

/** A change, one that may not land and why, or null when nothing changes. */
export type OrderOutcome<S> = OrderChange<S> | { refused: string } | null;

const ORDER_FAILED = "Die Reihenfolge konnte nicht gespeichert werden.";

/* The order within a day */

/**
 * `item` put at `index` of the day's other rows, held on the clock between
 * the appointments before and after it (`clockBoundIndex`), then read the
 * way the server sorts the day (`anchoredOrder`).
 */
export function placedAt<T extends { timeOfDay: string | null }>(
  others: readonly T[],
  item: T,
  index: number,
): T[] {
  const rows = [...others];
  rows.splice(
    clockBoundIndex(rows, item, Math.max(0, Math.min(index, rows.length))),
    0,
    item,
  );
  return anchoredOrder(rows);
}

/**
 * Where one step up (-1) or down (1) from `item` lands among `rows`: the
 * rows `passes` names are stepped over, and a timed row never passes
 * another one on the clock. Null at the end or at such an appointment.
 */
export function stepNeighbour<T extends { timeOfDay: string | null }>(
  rows: readonly T[],
  item: T,
  direction: -1 | 1,
  passes: (row: T) => boolean = () => false,
): number | null {
  const from = rows.indexOf(item);
  if (from === -1) return null;
  for (let to = from + direction; to >= 0 && to < rows.length; to += direction) {
    const row = rows[to]!;
    if (passes(row)) continue;
    const time = row.timeOfDay;
    if (
      item.timeOfDay &&
      time &&
      (direction < 0 ? time < item.timeOfDay : time > item.timeOfDay)
    )
      return null;
    return to;
  }
  return null;
}

/**
 * "„Lesen“ steht jetzt an Stelle 2 von 3.": the entry at `at` of the day's
 * open `sequence`. A card counts among the own entries, an event among all.
 */
export function placeLine(sequence: readonly DayEntry[], at: number): string {
  const entry = sequence[at]!;
  const counts = (row: DayEntry) =>
    entry.kind === "event" || row.kind !== "event";
  const place = sequence.slice(0, at + 1).filter(counts).length;
  return `„${entry.title}“ steht jetzt an Stelle ${place} von ${
    sequence.filter(counts).length
  }.`;
}

/* Heute */

/** Heute's day: today's read and how it is arranged on screen. */
export type TodayDay = { read: TodayRead; agenda: TodayAgenda };

/** The day's new order of `sequence`, shown at once and written whole. */
function todayChange(
  { read }: TodayDay,
  sequence: readonly OrderRow[],
  line: string,
): OrderChange<TodayRead> {
  return {
    shown: withDayOrder(read, sequence),
    writes: [{ type: "order-day", order: sequence.map(orderRef) }],
    line,
    fallbackError: ORDER_FAILED,
  };
}

/**
 * Drags the row at `from` onto `to` (indices into `sortableRows`). The
 * rows crossed on screen count, Google events too: a card dropped right
 * after one stays after it. A Google event drags as well, among the cards
 * without a time; like an appointment it stays on the clock among the
 * other appointments and events. The focus card stands apart from its
 * stored place. The Monats-Challenge's run in the evening
 * (`eveningChallenge`) also stands apart from its stored place: a drag of
 * it, or onto it, sorts by what is on screen, and while it is open it keeps
 * showing right below the focus card wherever it was stored. One carried
 * over from an earlier day has no place in today's order and does not move.
 * Null when nothing would change.
 */
export function todayDrop(
  day: TodayDay,
  from: number,
  to: number,
): OrderOutcome<TodayRead> {
  if (from === to) return null;
  const { agenda } = day;
  const rows = sortableRows(agenda);
  const item = rows[from];
  // A Google event is never carried over; a carried-over item has no place.
  if (!item || item.isOverdue) return null;
  const down = from < to;
  const crossed = down
    ? rows.slice(from + 1, to + 1).reverse()
    : rows.slice(to, from);
  // Today's items and events have a place; a carried-over run is crossed.
  const placed = (entry: OrderRow | undefined): entry is OrderRow =>
    !!entry && !entry.isOverdue;
  const neighbour = crossed.find(placed);
  if (!neighbour) return null;
  // Moving the focus card or the evening's challenge run, or past one or
  // a Google event, sorts by what is on screen: the focus card heads the
  // screen wherever it is stored, and an event never sorted heads the day.
  const apart = (entry: OrderRow) =>
    entry === agenda.focus ||
    entry === agenda.eveningChallenge ||
    entry.kind === "event";
  const base =
    apart(item) || apart(neighbour) ? rows.filter(placed) : agenda.dayOrder;
  const others = anchoredOrder(base.filter((entry) => entry !== item));
  const sequence = placedAt(
    others,
    item,
    others.indexOf(neighbour) + Number(down),
  );
  return todayChange(day, sequence, placeLine(sequence, sequence.indexOf(item)));
}

/**
 * "Nach oben" / "Nach unten" on Heute: one step, as a drop on the row it
 * lands on. Events are stepped over, and an appointment never passes
 * another one on the clock. The evening's challenge run keeps its place
 * below the focus card: it only steps up (onto the focus card's place; not
 * when it was carried over from an earlier day), and the other rows step
 * over it. Null when it cannot move that way.
 */
export function todayStep(
  day: TodayDay,
  item: OrderRow,
  direction: "up" | "down",
): OrderOutcome<TodayRead> {
  const { agenda } = day;
  // A card carried over from an earlier day has no place in today's order.
  if (item.kind === "event" || item.isOverdue) return null;
  const pinned = agenda.eveningChallenge;
  if (item === pinned && direction === "down") return null;
  const rows = sortableRows(agenda);
  const to = stepNeighbour(
    rows,
    item,
    direction === "up" ? -1 : 1,
    (row) => row.kind === "event" || row === pinned,
  );
  return to === null ? null : todayDrop(day, rows.indexOf(item), to);
}

/**
 * A stopwatch started on a card of today's order brings that card up as
 * the focus card, stored like a drag to the head. Only once: afterwards
 * the order is the person's again, so it can be sorted down while the
 * stopwatch runs or waits. Null when it heads the day already or has no
 * place today.
 */
export function startedOnTop(
  day: TodayDay,
  key: string,
): OrderOutcome<TodayRead> {
  const from = sortableRows(day.agenda).findIndex(
    (row) => entryKey(row) === key,
  );
  return from > 0 ? todayDrop(day, from, 0) : null;
}

/** A row's stored place on Heute, named by its key: what `restoredPlaces` gives back. */
export type DayPlace = StoredPlace & { key: string };

function placeOf(row: OrderRow): DayPlace {
  const { type, id } = orderRef(row) as Extract<
    OrderRef,
    { type: StoredPlace["type"] }
  >;
  return { key: entryKey(row), type, id, dayPosition: row.dayPosition ?? null };
}

/** What follows a ticked cue on Heute (docs/routine-cues.md › After ticking the cue). */
export type RoutineFollowUp = {
  /** The first open follower due today, named in the toast; null without one. */
  next: RunEntry | null;
  /**
   * The follower brought up as the focus card, stored as the head of the
   * order like a drag. Null while the stopwatch runs or waits on another
   * card, when it is the focus already, or without a follower.
   */
  bringUp: OrderOutcome<TodayRead>;
  /** Every open row's place as it stands, for the undo (`restoredPlaces`). */
  before: DayPlace[];
};

/**
 * What follows once `ticked` is done. `day` is the day as it stands after
 * the tick (reloaded); asked before the tick it still names `next` alike,
 * since the followers stay open either way.
 */
export function routineFollowUp(
  day: TodayDay,
  ticked: RunEntry,
): RoutineFollowUp {
  const { agenda } = day;
  const next = nextInRoutine(agenda.sequence, ticked.habitId);
  const before = agenda.dayOrder.map(placeOf);
  if (!next || (agenda.timed && agenda.timed !== next))
    return { next, bringUp: null, before };
  const from = sortableRows(agenda).indexOf(next);
  return {
    next,
    bringUp: from > 0 ? todayDrop(day, from, 0) : null,
    before,
  };
}

/**
 * The undo of an order Heute stored on its own: every place back as it
 * stood, so a day never sorted is never sorted again and the clock decides
 * its focus. Null without places.
 */
export function restoredPlaces(
  day: TodayDay,
  places: readonly DayPlace[],
): OrderOutcome<TodayRead> {
  if (!places.length) return null;
  return {
    shown: withPlaces(day.read, places),
    writes: [
      {
        type: "places",
        places: places.map(({ type, id, dayPosition }) => ({
          type,
          id,
          dayPosition,
        })),
      },
    ],
    line: "",
    fallbackError: ORDER_FAILED,
  };
}

/** The keys of today's order, top to bottom, to tell later whether it changed. */
export function orderKeys(day: TodayDay): string[] {
  return day.agenda.dayOrder.map(entryKey);
}

/**
 * "Rückgängig" after a follower was brought up: only that one step goes
 * back. While the order is still as the bring-up left it (`brought`) every
 * place returns as it stood (`restoredPlaces`); once the person has sorted
 * the day since, their order stays and nothing is written.
 */
export function bringUpUndone(
  day: TodayDay,
  before: readonly DayPlace[],
  brought: readonly string[],
): OrderOutcome<TodayRead> {
  const now = orderKeys(day);
  const unchanged =
    now.length === brought.length && now.every((key, i) => key === brought[i]);
  return unchanged ? restoredPlaces(day, before) : null;
}

/**
 * "Nicht jetzt" in the Fokus-Modus: `item` goes to the end of today's
 * order; appointments keep their place. Null for an appointment or a day
 * with nothing after it.
 */
export function postponedToEnd(
  day: TodayDay,
  item: ItemEntry,
): OrderOutcome<TodayRead> {
  const { sequence } = day.agenda;
  if (item.timeOfDay || !sequence.includes(item) || sequence.length < 2)
    return null;
  return todayChange(
    day,
    [...sequence.filter((entry) => entry !== item), item],
    `„${item.title}“ steht jetzt am Ende des Tages.`,
  );
}

/**
 * A quest just added "on top" (`useInsertPlace`): the day's order with it
 * first. An appointment stays where the server anchors it on the clock,
 * and an empty day needs no order: both write nothing.
 */
export function insertedOnTop(
  order: readonly OrderRef[],
  added: { ref: OrderRef; timeOfDay: string | null },
): MoveWrite[] {
  if (added.timeOfDay !== null || !order.length) return [];
  return [{ type: "order-day", order: [added.ref, ...order] }];
}

/* The Questlog's own order */

/**
 * `item` put at `index` of the Questlog's order (the Questlog view and the
 * Plan's column): the list as shown, its whole new order written, and its
 * place said. Null when nothing changes.
 */
export function backlogMove<T extends { id: number; title: string }>(
  list: readonly T[],
  item: T,
  index: number,
): OrderChange<T[]> | null {
  const rows = list.filter((entry) => entry !== item);
  rows.splice(Math.max(0, Math.min(index, rows.length)), 0, item);
  if (rows.every((entry, at) => list[at] === entry)) return null;
  const order = rows.map(({ id }) => id);
  return {
    shown: rows,
    writes: [{ type: "order-questlog", order }],
    line: `„${item.title}“ steht jetzt im Questlog an Stelle ${
      order.indexOf(item.id) + 1
    } von ${order.length}.`,
    fallbackError: ORDER_FAILED,
  };
}

/**
 * A quest put at a place of the Questlog sorted by campaign
 * (`questlog-groups.ts`): `drop.index` counts within the list of
 * `drop.group`, or within the whole grouped list. It stays in its own
 * group, and the whole order is written in grouped form. Null when
 * nothing changes.
 */
export function questlogMove<T extends Groupable & { title: string }>(
  list: readonly T[],
  item: T,
  drop: { group?: string; index: number },
): OrderChange<T[]> | null {
  return withGroupLine(
    backlogMove(groupedOrder(list), item, groupedTarget(list, item, drop)),
    item,
  );
}

/** "Nach oben" / "Nach unten" in the Questlog: one place in its group; null at its edges. */
export function questlogStep<T extends Groupable & { title: string }>(
  list: readonly T[],
  item: T,
  direction: "up" | "down",
): OrderChange<T[]> | null {
  const to = groupedStepTarget(list, item, direction);
  return to === null
    ? null
    : withGroupLine(backlogMove(groupedOrder(list), item, to), item);
}

/** Once the Questlog shows groups, a quest's place is said within its group. */
function withGroupLine<T extends Groupable & { title: string }>(
  change: OrderChange<T[]> | null,
  item: T,
): OrderChange<T[]> | null {
  if (!change || !showsGroups(change.shown)) return change;
  const group = change.shown.filter(
    (quest) => groupKey(quest) === groupKey(item),
  );
  const place = group.findIndex((quest) => quest.id === item.id) + 1;
  return {
    ...change,
    line: `„${item.title}“ steht jetzt an Stelle ${place} von ${
      group.length
    } in „${groupTitle(item)}“.`,
  };
}

/* A day pill */

/** A card dropped on a day pill: it moves, it stays and says why, or nothing. */
export type PillOutcome = { move: ItemEntry } | { refused: string } | null;

/**
 * A card dropped on a day pill in Heute's head ("Auf morgen", "Heute"),
 * on today and on its other days alike: an open quest moves there without
 * a question (an appointment with its time), a run only to a day of its
 * window; a Google event and a forecast stay on their day and say why.
 * Null when there is nothing to move (done, or already on that day).
 */
export function pillDrop(
  entry: DayEntry,
  date: string,
  today: string,
): PillOutcome {
  if (entry.kind === "event") return { refused: eventStaysLine(entry.title) };
  if (entry.kind === "forecast")
    return { refused: forecastStaysLine(entry.title) };
  if (entry.status !== "pending" || !date || entry.date === date) return null;
  if (entry.kind === "quest" || withinWindow(entry, date, today))
    return { move: entry };
  return { refused: runWindowLine(entry.title, entry.moveUntil, today) };
}

/* The board: the Plan and Heute's other days */

/** A quest dropped on a day: `index` is its place among the day's open rows. */
export type Drop = { todoId: number; toDate: string; index: number };

/** A daily's stored run dropped on a day, at `index` among its open rows. */
export type RunDrop = { occurrenceId: number; toDate: string; index: number };

/**
 * A Google event dropped on a day, at `index` among its open rows. It keeps
 * its time, so it only sorts within its own day.
 */
export type EventDrop = { eventId: number; toDate: string; index: number };

/** A forecast run sorted within its day (it never moves to another). */
export type ForecastDrop = { habitId: number; toDate: string; index: number };

/**
 * A quest dropped into the Questlog column, at `index` of its list: the
 * list of campaign `group` (`questlog-groups.ts`), or the whole column.
 */
export type ShelfDrop = { todoId: number; index: number; group?: string };

/**
 * A move by the kind of entry: a quest onto a day (from a day, from what was
 * left behind or from the Questlog column), a run, an event or a forecast
 * within the rules of its kind, a quest into the Questlog column, or a card
 * dropped where it may not go (the view says why).
 */
export type BoardDrop =
  | { kind: "day"; drop: Drop }
  | { kind: "run"; drop: RunDrop }
  | { kind: "event"; drop: EventDrop }
  | { kind: "forecast"; drop: ForecastDrop }
  | { kind: "refused"; reason: "forecast"; title: string }
  | { kind: "questlog"; drop: ShelfDrop };

/** A move onto a day. */
type OnDay = Extract<BoardDrop, { kind: "day" | "run" | "event" | "forecast" }>;

/** What a move works on: the plan and the Questlog column (empty without one). */
export type Board = {
  plan: PlanRead;
  backlog: readonly QuestlogQuest[];
};

/** A change of the board: the plan and the Questlog column as shown. */
export type MoveOutcome = OrderOutcome<Board>;

/** The move that puts a quest or stored run at `index` of the day `toDate`. */
export function dropAt(
  row: QuestRow | RunRow,
  toDate: string,
  index: number,
): Extract<BoardDrop, { kind: "day" | "run" }> {
  return row.type === "quest"
    ? { kind: "day", drop: { todoId: row.todoId, toDate, index } }
    : {
        kind: "run",
        drop: { occurrenceId: row.occurrenceId, toDate, index },
      };
}

/** Whether `entry` is the entry the move names (an event even when ticked). */
function names(move: OnDay, entry: DayEntry): boolean {
  switch (move.kind) {
    case "day":
      return (
        entry.kind === "quest" &&
        entry.status === "pending" &&
        entry.todoId === move.drop.todoId
      );
    case "run":
      return (
        entry.kind === "run" &&
        entry.status === "pending" &&
        entry.occurrenceId === move.drop.occurrenceId
      );
    case "event":
      return entry.kind === "event" && entry.eventId === move.drop.eventId;
    case "forecast":
      return entry.kind === "forecast" && entry.habitId === move.drop.habitId;
  }
}

/** Where the entry a move names stands now: on a day or left behind. */
type Found = { entry: DayEntry; source?: EntryDay; overdue: boolean };

/**
 * The entry a move names. A quest or run is looked for in what was left
 * behind first, then on every day; an event or a forecast only on the day
 * it is dropped on, the one day it may stand on.
 */
function locate(plan: PlanRead, move: OnDay): Found | null {
  const matches = (entry: DayEntry) => names(move, entry);
  if (move.kind === "event" || move.kind === "forecast") {
    const day = plan.days.find((item) => item.date === move.drop.toDate);
    const entry = day?.entries.find(matches);
    return day && entry ? { entry, source: day, overdue: false } : null;
  }
  const left = plan.overdue.find(matches);
  if (left) return { entry: left, overdue: true };
  for (const day of plan.days) {
    const entry = day.entries.find(matches);
    if (entry) return { entry, source: day, overdue: false };
  }
  return null;
}

const withOpen = (day: EntryDay, open: DayEntry[]): EntryDay => ({
  ...day,
  entries: [...open, ...doneEntries(day)],
});

/** An open entry put on a day: the plan as shown, and the day's new order. */
type Placed = { plan: PlanRead; order: OrderRef[] | null };

/**
 * Puts the open `entry` at `index` of the day `toDate`, as `placed` (the
 * entry as it will stand there), held on the clock (`placedAt`). It comes
 * from the day `from.source`, from what was left behind (`from.overdue`),
 * or from nowhere (a quest of the Questlog). Returns null when nothing
 * changes or the day is past or not on the board.
 */
function place(
  plan: PlanRead,
  entry: DayEntry,
  placed: DayEntry,
  from: { source?: EntryDay; overdue: boolean; moves: boolean },
  toDate: string,
  index: number,
): Placed | null {
  const target = plan.days.find((day) => day.date === toDate);
  if (!target || toDate < plan.today) return null;
  const open = openEntries(target);
  const arranged = placedAt(
    open.filter((item) => item !== entry),
    placed,
    index,
  );

  const before = open.map(orderRef);
  const after = arranged.map(orderRef);
  const sorted =
    from.moves || JSON.stringify(before) !== JSON.stringify(after);
  if (!from.moves && !sorted) return null;

  return {
    plan: {
      ...plan,
      overdue: from.overdue
        ? plan.overdue.filter((item) => item !== entry)
        : plan.overdue,
      days: plan.days.map((day) => {
        if (day === target) return withOpen(day, arranged);
        if (day === from.source)
          return withOpen(
            day,
            openEntries(day).filter((item) => item !== entry),
          );
        return day;
      }),
    },
    order: sorted ? after : null,
  };
}

/**
 * A move onto a day, by kind:
 * - a quest moves when dropped on a day it is not planned for (another day,
 *   any day for one left behind); an appointment keeps its time, its place
 *   bounded by the clock. A quest of the Questlog column always moves, with
 *   the Questlog's own save, and leaves the column;
 * - a run moves only within its window (`withinWindow`, the rule of
 *   Heute's "Morgen"); beyond it the move is refused with `runWindowLine`;
 * - an event or a forecast only sorts within its own day.
 * Then the target day takes its new order, if it changed. Never into the
 * past; null when nothing changes.
 */
function onDay(board: Board, move: OnDay): MoveOutcome {
  const { plan } = board;
  const { toDate, index } = move.drop;
  const queued =
    move.kind === "day"
      ? board.backlog.find((quest) => quest.id === move.drop.todoId)
      : undefined;
  const found: Found | null = queued
    ? { entry: questlogEntry(queued, toDate), overdue: false }
    : locate(plan, move);
  if (!found) return null;
  const { entry, source, overdue } = found;

  let moves = false;
  let placed = entry;
  if (entry.kind === "quest" && move.kind === "day") {
    moves = !!queued || entry.date !== toDate;
    if (moves) placed = { ...entry, date: toDate, isOverdue: false };
  } else if (entry.kind === "run" && move.kind === "run") {
    moves = !source || source.date !== toDate;
    if (moves && !withinWindow(entry, toDate, plan.today))
      return { refused: runWindowLine(entry.title, entry.moveUntil, plan.today) };
    if (moves) placed = { ...entry, date: toDate, isOverdue: false };
  }

  const result = place(
    plan,
    entry,
    placed,
    { source, overdue, moves },
    toDate,
    index,
  );
  if (!result) {
    // A run that cannot go where it was moved says how far it may.
    return moves && entry.kind === "run"
      ? { refused: runWindowLine(entry.title, entry.moveUntil, plan.today) }
      : null;
  }

  const writes: MoveWrite[] = [];
  if (queued) writes.push({ type: "plan", quest: queued, date: toDate });
  else if (moves && isOpenItem(entry))
    writes.push({
      type: "move",
      target: targetOf(entryRow(entry)),
      date: toDate,
      confirmFixed: entry.kind === "quest" && entry.timeOfDay !== null,
    });
  if (result.order) writes.push({ type: "order-day", order: result.order });

  return {
    shown: {
      plan: result.plan,
      backlog: queued
        ? board.backlog.filter((quest) => quest !== queued)
        : board.backlog,
    },
    writes,
    ...wordsOf(move, {
      queued: !!queued,
      moved: moves,
      title: entry.title,
      plan: result.plan,
    }),
  };
}

/**
 * The status line and the error text of a move onto a day: where the entry
 * now stands, on another day or at its place in the day; an event and a
 * forecast only sort.
 */
function wordsOf(
  move: OnDay,
  landed: { queued: boolean; moved: boolean; title: string; plan: PlanRead },
): { line: string; fallbackError: string } {
  if (move.kind === "event")
    return {
      line: "Termin einsortiert, seine Uhrzeit bleibt.",
      fallbackError: "Der Termin konnte nicht einsortiert werden.",
    };
  if (move.kind === "forecast")
    return {
      line: "Daily einsortiert.",
      fallbackError: "Die Reihenfolge konnte nicht gespeichert werden.",
    };
  const { toDate } = move.drop;
  if (!landed.moved) {
    const day = landed.plan.days.find(({ date }) => date === toDate)!;
    const open = openEntries(day);
    return {
      line: placeLine(open, open.findIndex((item) => names(move, item))),
      fallbackError: "Die Reihenfolge konnte nicht gespeichert werden.",
    };
  }
  return {
    line: movedLine(landed.title, toDate, landed.plan.today),
    fallbackError: landed.queued
      ? "Die Quest konnte nicht eingeplant werden."
      : move.kind === "day"
        ? "Die Quest konnte nicht verschoben werden."
        : "Das Daily konnte nicht verschoben werden.",
  };
}

/** The board without the open quest `todoId`. */
function withoutQuest(plan: PlanRead, todoId: number): PlanRead {
  const keep = (entry: DayEntry) =>
    !(
      entry.kind === "quest" &&
      entry.status === "pending" &&
      entry.todoId === todoId
    );
  return {
    ...plan,
    overdue: plan.overdue.filter(keep),
    days: plan.days.map((day) => ({
      ...day,
      entries: day.entries.filter(keep),
    })),
  };
}

/**
 * A quest dropped into the Questlog column: a quest of the column takes its
 * new place; a quest from a day (or one left behind) loses its day and lands
 * where it was dropped. Then the column's whole new order is stored. Dailies
 * and done quests stay; null when nothing changes.
 */
function shelve(board: Board, drop: ShelfDrop): MoveOutcome {
  const { plan, backlog } = board;
  const queued = backlog.find((quest) => quest.id === drop.todoId);
  const entry = queued
    ? undefined
    : [...plan.overdue, ...plan.days.flatMap((day) => day.entries)].find(
        (item): item is QuestEntry =>
          item.kind === "quest" &&
          item.status === "pending" &&
          item.todoId === drop.todoId,
      );
  const quest: QuestlogQuest | undefined =
    queued ??
    (entry && {
      id: entry.todoId,
      title: entry.title,
      plannedDurationMinutes: entry.plannedDurationMinutes,
      campaign: entry.campaign,
      timerEligible: true,
    });
  if (!quest) return null;
  const sorted = questlogMove(backlog, quest, drop);
  if (!sorted) return null;
  return {
    ...sorted,
    shown: {
      plan: queued ? plan : withoutQuest(plan, quest.id),
      backlog: sorted.shown,
    },
    // From a day it loses its day first, then takes its place.
    writes: queued
      ? sorted.writes
      : [{ type: "unplan", todoId: quest.id }, ...sorted.writes],
    fallbackError: queued
      ? sorted.fallbackError
      : "Die Quest konnte nicht zurück in den Questlog.",
  };
}

/**
 * What a move does on the board: the board shown at once, the writes in
 * their order, the status line and the error text; a refusal
 * with the words the view says in sight (a forecast dropped on another day,
 * a run beyond its window); or null when nothing changes.
 */
export function planMove(board: Board, move: BoardDrop): MoveOutcome {
  if (move.kind === "refused") return { refused: forecastStaysLine(move.title) };
  if (move.kind === "questlog") return shelve(board, move.drop);
  return onDay(board, move);
}

/**
 * Where the open entry that `matches` goes in a step: up and down to the
 * next place in its day's order (`stepNeighbour`), left and right to the
 * end of the shown day before or after (never into the past). Null where
 * there is no such place.
 */
function stepPlace(
  plan: PlanRead,
  matches: (entry: DayEntry) => boolean,
  direction: "up" | "down" | "left" | "right",
): { toDate: string; index: number } | null {
  const dayIndex = plan.days.findIndex((day) =>
    openEntries(day).some(matches),
  );
  const day = plan.days[dayIndex];
  if (!day) return null;
  if (direction === "left" || direction === "right") {
    const next = plan.days[dayIndex + (direction === "left" ? -1 : 1)];
    if (!next || next.date < plan.today) return null;
    return { toDate: next.date, index: openEntries(next).length };
  }
  const open = openEntries(day);
  const index = stepNeighbour(
    open,
    open.find(matches)!,
    direction === "up" ? -1 : 1,
  );
  return index === null ? null : { toDate: day.date, index };
}

/**
 * Where a step takes an open quest or run of the shown days: up and down
 * ("Nach oben", "Nach unten", the arrow keys) to the next place in the
 * day's order, left and right (the arrow keys) to the end of the day before
 * or after; a run only within its window, so it never goes where Heute
 * could not move it. Null where there is no such place (the edge of the
 * board, the past, a fixed time) and for any other entry.
 */
export function stepDrop(
  plan: PlanRead,
  entry: DayEntry,
  direction: "up" | "down" | "left" | "right",
): BoardDrop | null {
  if (!isOpenItem(entry)) return null;
  const row = entryRow(entry);
  const probe = dropAt(row, "", 0);
  const step = stepPlace(plan, (item) => names(probe, item), direction);
  if (!step) return null;
  if (
    entry.kind === "run" &&
    (direction === "left" || direction === "right") &&
    !withinWindow(entry, step.toDate, plan.today)
  )
    return null;
  return dropAt(row, step.toDate, step.index);
}

/**
 * A step on the board (`stepDrop`) as the change it makes, within `shown`
 * (the days in view): a run stepped sideways out of its window stays and
 * says how far it may go; null where there is no step.
 */
export function boardStep(
  board: Board,
  shown: PlanRead,
  entry: DayEntry,
  direction: "up" | "down" | "left" | "right",
): MoveOutcome {
  const drop = stepDrop(shown, entry, direction);
  if (drop) return planMove(board, drop);
  if (
    entry.kind === "run" &&
    entry.status === "pending" &&
    (direction === "left" || direction === "right")
  )
    return { refused: runWindowLine(entry.title, entry.moveUntil, shown.today) };
  return null;
}

/**
 * What a drag means, read from the card (`dragOf`) and the list it landed
 * in: a day's list names its date (`data-date`), the Questlog column's list
 * says so (`data-questlog`). The column of what was left behind takes no
 * drops, a run never goes into the Questlog, and a forecast only sorts
 * within its own day.
 */
export function boardDrop(
  item: HTMLElement,
  list: HTMLElement,
  index: number,
): BoardDrop | null {
  const drag = dragOf(item);
  if (!drag) return null;
  if (drag.kind === "quest" && list.dataset.questlog !== undefined) {
    const group = list.dataset.questlogGroup;
    return {
      kind: "questlog",
      drop: { todoId: drag.todoId, index, ...(group && { group }) },
    };
  }
  const toDate = list.dataset.date;
  if (!toDate) return null;
  switch (drag.kind) {
    case "forecast":
      return toDate === drag.date
        ? { kind: "forecast", drop: { habitId: drag.habitId, toDate, index } }
        : { kind: "refused", reason: "forecast", title: drag.title };
    case "event":
      return { kind: "event", drop: { eventId: drag.eventId, toDate, index } };
    case "run":
      return {
        kind: "run",
        drop: { occurrenceId: drag.occurrenceId, toDate, index },
      };
    case "quest":
      return { kind: "day", drop: { todoId: drag.todoId, toDate, index } };
  }
}
