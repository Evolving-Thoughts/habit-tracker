import { describe, expect, it } from "vitest";
import {
  NO_QUEST_HOURS,
  PLANNER_HABIT_FIELDS,
  PLANNER_TODO_FIELDS,
  WEEK_ENTRY_FIELDS,
  WEEK_HABIT_FIELDS,
} from "../types/fixtures";
import type {
  DayPlannerHabitItem,
  DayPlannerResponse,
  DayPlannerTodoItem,
} from "../types/day-planner";
import type { MonthChallenge } from "../types/month-challenge";
import type {
  WeekPlanDay,
  WeekPlanEventEntry,
  WeekPlanHabitEntry,
  WeekPlanResponse,
  WeekPlanTodoEntry,
} from "../types/week-plan";
import {
  orderRef,
  planEntry,
  planRead,
  type DayEntry,
  type ItemEntry,
  type PlanRead,
  plannerEntry,
} from "./day-entry";
import type { OrderRef } from "./day-order";
import {
  boardDrop,
  dropAt,
  dropInDay,
  pillDrop,
  placedAt,
  placeLine,
  planMove,
  postponedToEnd,
  sortableRows,
  stepDrop,
  stepInDay,
  stepNeighbour,
  type Board,
  type BoardDrop,
  type Landing,
  type MoveWrite,
} from "./day-move";
import { entryRow } from "./row-actions";
import { arrangeToday } from "./today-agenda";
import type { QuestlogQuest } from "./week-plan";

/* The rules every screen shares: a place in the day, a step, the lines. */

type Row = { name: string; timeOfDay: string | null };
const row = (name: string, timeOfDay: string | null = null): Row => ({
  name,
  timeOfDay,
});
const named = (rows: readonly Row[]) => rows.map(({ name }) => name);

describe("placedAt: a place in the day, held on the clock", () => {
  const nine = row("09", "09:00");
  const noon = row("12", "12:00");
  const others = [row("a"), nine, row("b"), noon, row("c")];
  it.each<[string, Row, number, string[]]>([
    ["an untimed row lands where it is put", row("x"), 2, ["a", "09", "x", "b", "12", "c"]],
    ["beyond the end it lands last", row("x"), 9, ["a", "09", "b", "12", "c", "x"]],
    ["an appointment stops after the earlier one", row("10", "10:00"), 0, ["a", "09", "10", "b", "12", "c"]],
    ["and before the later one", row("10", "10:00"), 5, ["a", "09", "b", "10", "12", "c"]],
  ])("%s", (_, item, index, expected) => {
    expect(named(placedAt(others, item, index))).toEqual(expected);
  });
});

describe("stepNeighbour: one step up or down", () => {
  const nine = row("09", "09:00");
  const ten = row("10", "10:00");
  const first = row("a");
  const last = row("b");
  const rows = [first, nine, ten, last];
  it.each<[string, Row, -1 | 1, ((row: Row) => boolean) | undefined, number | null]>([
    ["a row steps onto the next one", last, -1, undefined, 2],
    ["not past the head", first, -1, undefined, null],
    ["an untimed row passes an appointment", first, 1, undefined, 1],
    ["an appointment never passes another on the clock", ten, -1, undefined, null],
    ["rows the screen passes over are skipped", last, -1, (item) => item === ten, 1],
    ["a row not in the list goes nowhere", row("x"), 1, undefined, null],
  ])("%s", (_, item, direction, passes, expected) => {
    expect(stepNeighbour(rows, item, direction, passes)).toBe(expected);
  });
});

describe("placeLine", () => {
  const entries = planRead({
    startDate: "2026-11-18",
    endDate: "2026-11-18",
    today: "2026-11-17",
    days: [
      {
        date: "2026-11-18",
        entries: [
          { ...WEEK_ENTRY_FIELDS, type: "todo", todoId: 1, title: "Q1", status: "pending", scheduledDate: "2026-11-18" },
          {
            ...WEEK_ENTRY_FIELDS,
            type: "event",
            eventId: 9,
            title: "E9",
            status: "pending",
            start: "2026-11-18T10:00:00Z",
            end: "2026-11-18T11:00:00Z",
            timeOfDay: "11:00",
          },
          { ...WEEK_ENTRY_FIELDS, type: "todo", todoId: 2, title: "Q2", status: "pending", scheduledDate: "2026-11-18" },
        ],
      },
    ],
    overdue: [],
  }).days[0]!.entries;
  it.each<[string, number, string]>([
    ["a card counts among the own entries", 2, "„Q2“ steht jetzt an Stelle 2 von 2."],
    ["an event among all rows", 1, "„E9“ steht jetzt an Stelle 2 von 3."],
  ])("%s", (_, at, line) => {
    expect(placeLine(entries, at)).toBe(line);
  });
});

describe("pillDrop: a card dropped on a day pill", () => {
  const TODAY = "2026-11-17";
  const TOMORROW = "2026-11-18";
  const shown = (entry: WeekPlanTodoEntry | WeekPlanHabitEntry | WeekPlanEventEntry) =>
    planEntry(entry, TODAY);
  const quest = shown({
    ...WEEK_ENTRY_FIELDS,
    type: "todo",
    todoId: 1,
    title: "Steuer",
    status: "pending",
    scheduledDate: TODAY,
  });
  const run = (moveUntil: string | null) =>
    shown({
      ...WEEK_ENTRY_FIELDS,
      ...WEEK_HABIT_FIELDS,
      type: "habit",
      habitId: 5,
      occurrenceId: 9,
      title: "Laufen",
      status: "pending",
      moveUntil,
    });
  const event = shown({
    ...WEEK_ENTRY_FIELDS,
    type: "event",
    eventId: 3,
    title: "Zahnarzt",
    status: "pending",
    start: `${TODAY}T10:00:00Z`,
    end: `${TODAY}T11:00:00Z`,
  });
  const forecast: DayEntry = {
    ...(run(null) as ItemEntry),
    kind: "forecast",
    status: "pending",
    habitId: 5,
    date: "2026-11-20",
    streak: null,
    monthChallenge: false,
  } as DayEntry;

  it.each<[string, DayEntry, string, ReturnType<typeof pillDrop>]>([
    ["a quest moves", quest, TOMORROW, { move: quest as ItemEntry }],
    ["a quest onto its own day stays quiet", quest, TODAY, null],
    ["a done quest stays quiet", { ...quest, status: "completed" } as DayEntry, TOMORROW, null],
    ["a run moves within its window", run(TOMORROW), TOMORROW, { move: run(TOMORROW) as ItemEntry }],
    ["a run beyond its window says how far", run(TODAY), TOMORROW, { refused: "„Laufen“ lässt sich nur bis heute verschieben." }],
    ["a run that may not move says so", run(null), TOMORROW, { refused: "„Laufen“ lässt sich nicht verschieben." }],
    ["a Google event stays on its day", event, TOMORROW, { refused: "„Zahnarzt“ kommt aus Google Kalender und bleibt an seinem Tag. Verschieben lässt er sich nur dort." }],
    ["a forecast stays on its day", forecast, TODAY, { refused: "„Laufen“ ist erst eingeplant und bleibt an seinem Tag. Sortieren lässt es sich dort." }],
  ])("%s", (_, entry, date, outcome) => {
    expect(pillDrop(entry, date, TODAY)).toEqual(outcome);
  });
});

/* Heute: the focus card, the evening's challenge run, carried-over items. */

const item = (
  todoId: number,
  dayPosition: number,
  timeOfDay: string | null = null,
): DayPlannerTodoItem => ({
  ...PLANNER_TODO_FIELDS,
  type: "todo",
  todoId,
  title: `Q${todoId}`,
  status: "pending",
  scheduledDate: "2026-10-02",
  completedAt: null,
  plannedDurationMinutes: null,
  isOverdue: false,
  timerEligible: true,
  timeOfDay,
  dayPosition,
});
const heute = (items: DayPlannerResponse["items"]): DayPlannerResponse => ({
  date: "2026-10-02",
  items,
  externalEvents: [],
  workedMinutes: 0,
  questHours: NO_QUEST_HOURS,
});
/* Nine o'clock: no appointment runs, the head of the order is in focus. */
const nine = 9 * 60;
const ids = (order: { id: number }[]) => order.map(({ id }) => id);

/* The Monats-Challenge's run (occurrence 70), stored third; 20:00 is evening. */
const evening = 20 * 60;
const challengeRun = (dayPosition: number): DayPlannerHabitItem => ({
  ...PLANNER_HABIT_FIELDS,
  type: "habit",
  occurrenceId: 70,
  habitId: 7,
  title: "Sport",
  status: "pending",
  scheduledDate: "2026-10-02",
  plannedDurationMinutes: null,
  moveUntil: null,
  scheduleType: "interval",
  isOverdue: false,
  timerEligible: true,
  timeOfDay: null,
  dayPosition,
  monthChallenge: true,
});
const withChallenge = (
  items: DayPlannerResponse["items"],
): DayPlannerResponse => ({
  ...heute(items),
  monthChallenge: {
    todayRun: "open",
    todayOccurrenceId: 70,
    reminderTime: null,
  } as MonthChallenge,
});

describe("dropInDay", () => {
  it("places a row before the one it crossed and says where it stands", () => {
    const planner = heute([item(1, 0), item(2, 1), item(3, 2)]);
    const agenda = arrangeToday(planner, nine);
    const move = dropInDay(planner, agenda, 2, 1)!;
    expect(ids(move.order)).toEqual([1, 3, 2]);
    expect(move.message).toBe("„Q3“ steht jetzt an Stelle 2 von 3.");
    const shown = arrangeToday(move.planner, nine).sequence;
    expect(shown.map((item) => item.type === "todo" && item.todoId)).toEqual([
      1, 3, 2,
    ]);
  });

  it("sorts the focus card by what is on screen", () => {
    const planner = heute([item(1, 0), item(2, 1), item(3, 2)]);
    const agenda = arrangeToday(planner, nine);
    expect(sortableRows(agenda)[0]).toBe(agenda.focus);
    expect(ids(dropInDay(planner, agenda, 0, 1)!.order)).toEqual([2, 1, 3]);
  });

  it("keeps an appointment on the clock among the others", () => {
    const planner = heute([
      item(1, 0),
      item(2, 1, "10:00"),
      item(3, 2, "14:00"),
      item(4, 3),
    ]);
    const agenda = arrangeToday(planner, nine);
    expect(ids(dropInDay(planner, agenda, 2, 1)!.order)).toEqual([1, 2, 3, 4]);
    expect(ids(dropInDay(planner, agenda, 3, 1)!.order)).toEqual([1, 4, 2, 3]);
  });

  it("changes nothing without a stored row crossed", () => {
    const planner = heute([item(1, 0), item(2, 1)]);
    const agenda = arrangeToday(planner, nine);
    expect(dropInDay(planner, agenda, 1, 1)).toBeNull();
    expect(dropInDay(planner, agenda, 5, 0)).toBeNull();
  });
});

describe("the evening's challenge run in the order", () => {
  const planner = withChallenge([
    item(1, 0),
    item(2, 1),
    challengeRun(2),
    item(4, 3),
  ]);
  const agenda = arrangeToday(planner, evening);

  it("stands second on screen while its stored place stays third", () => {
    const rows = sortableRows(agenda);
    expect(rows[1]).toBe(agenda.eveningChallenge);
    expect(
      ids(agenda.sequence.map((item) => orderRef(plannerEntry(item)))),
    ).toEqual([1, 2, 70, 4]);
  });

  it("sorts by what is on screen when it is dragged or crossed", () => {
    // Dragged down to the end: stored there, shown below the focus while open.
    expect(ids(dropInDay(planner, agenda, 1, 3)!.order)).toEqual([1, 2, 4, 70]);
    // Dragged onto the focus card: it heads the day and becomes the focus.
    expect(ids(dropInDay(planner, agenda, 1, 0)!.order)).toEqual([70, 1, 2, 4]);
    // A row dragged up onto it lands right below it.
    expect(ids(dropInDay(planner, agenda, 3, 1)!.order)).toEqual([1, 4, 70, 2]);
  });

  it("only steps up, and the other rows step over it", () => {
    const [, run, second, last] = sortableRows(agenda);
    expect(stepInDay(agenda, run!, 1)).toBeNull();
    expect(stepInDay(agenda, run!, -1)).toBe(0);
    expect(stepInDay(agenda, second!, -1)).toBe(0);
    expect(stepInDay(agenda, last!, -1)).toBe(2);
  });
});

describe("the evening's challenge run carried over from an earlier day", () => {
  const earlier = { ...challengeRun(0), isOverdue: true, scheduledDate: "2026-10-01" };
  const planner = withChallenge([earlier, item(1, 0), item(2, 1)]);
  const agenda = arrangeToday(planner, evening);

  it("stands below the focus card but does not move", () => {
    const rows = sortableRows(agenda);
    expect(rows[1]).toBe(earlier);
    expect(dropInDay(planner, agenda, 1, 2)).toBeNull();
    expect(stepInDay(agenda, earlier, -1)).toBeNull();
    expect(stepInDay(agenda, earlier, 1)).toBeNull();
    // The rows below still step over it onto the focus card's place, and
    // the order written leaves it out.
    expect(stepInDay(agenda, rows[2]!, -1)).toBe(0);
    expect(ids(dropInDay(planner, agenda, 2, 0)!.order)).toEqual([2, 1]);
    // Dropped onto it alone, a row has crossed nothing with a place.
    expect(dropInDay(planner, agenda, 2, 1)).toBeNull();
  });
});

describe("stepInDay", () => {
  it("steps one row and never past an appointment on the clock", () => {
    const planner = heute([
      item(1, 0),
      item(2, 1, "10:00"),
      item(3, 2, "14:00"),
      item(4, 3),
    ]);
    const agenda = arrangeToday(planner, nine);
    const [first, early, late, last] = sortableRows(agenda);
    expect(stepInDay(agenda, last!, -1)).toBe(2);
    expect(stepInDay(agenda, late!, -1)).toBeNull();
    expect(stepInDay(agenda, early!, 1)).toBeNull();
    expect(stepInDay(agenda, first!, -1)).toBeNull();
  });
});

describe("postponedToEnd", () => {
  it("sends one item to the end and keeps the rest in order", () => {
    const items = [item(1, 0), item(2, 1), item(3, 2)];
    expect(postponedToEnd(items, items[0]!)).toEqual([
      { type: "todo", id: 2 },
      { type: "todo", id: 3 },
      { type: "todo", id: 1 },
    ]);
  });
});

describe("a Google event in the order of the day", () => {
  const event = (id: number, hour: number, dayPosition: number | null) => ({
    id,
    title: `E${id}`,
    start: `2026-10-02T${String(hour - 2).padStart(2, "0")}:00:00Z`,
    end: `2026-10-02T${String(hour - 1).padStart(2, "0")}:00:00Z`,
    dayPosition,
    done: false,
  });

  const names = (rows: ReturnType<typeof sortableRows>) =>
    rows.map((row) => row.title);

  it("keeps a card dropped next to it there", () => {
    // Berlin is UTC+2: the event is at 11:00. Never sorted, it heads the
    // list below the focus card.
    const planner = { ...heute([item(1, 0), item(2, 1), item(3, 2)]), externalEvents: [event(9, 11, null)] };
    const agenda = arrangeToday(planner, nine);
    expect(names(sortableRows(agenda))).toEqual(["Q1", "E9", "Q2", "Q3"]);
    // Q3 dragged up onto the event lands right above it.
    const move = dropInDay(planner, agenda, 3, 1)!;
    expect(move.order).toEqual([
      { type: "todo", id: 1 },
      { type: "todo", id: 3 },
      { type: "event", id: 9 },
      { type: "todo", id: 2 },
    ]);
    expect(move.message).toBe("„Q3“ steht jetzt an Stelle 2 von 3.");
    expect(move.planner.externalEvents[0]!.dayPosition).toBe(2);
    // Read back, it stays there.
    expect(names(sortableRows(arrangeToday(move.planner, nine)))).toEqual(["Q1", "Q3", "E9", "Q2"]);
  });

  it("drags itself among the cards without a time, never past an appointment", () => {
    // Q5 has a time (13:00); the event (11:00) stands before it.
    const planner = {
      ...heute([item(1, 0), item(2, 2), item(3, 3), item(5, 4, "13:00")]),
      externalEvents: [event(9, 11, 1)],
    };
    const agenda = arrangeToday(planner, nine);
    expect(names(sortableRows(agenda))).toEqual(["Q1", "E9", "Q2", "Q3", "Q5"]);
    // Dragged down past Q2 and Q3, it lands right after them.
    const move = dropInDay(planner, agenda, 1, 3)!;
    expect(names(sortableRows(arrangeToday(move.planner, nine)))).toEqual(["Q1", "Q2", "Q3", "E9", "Q5"]);
    expect(move.message).toBe("„E9“ steht jetzt an Stelle 4 von 5.");
    // Past the 13:00 appointment it stops right before it.
    const far = dropInDay(planner, agenda, 1, 4)!;
    expect(names(sortableRows(arrangeToday(far.planner, nine)))).toEqual(["Q1", "Q2", "Q3", "E9", "Q5"]);
  });

  it("is stepped over by the keyboard", () => {
    const planner = { ...heute([item(1, 0), item(2, 2)]), externalEvents: [event(9, 11, 1)] };
    const agenda = arrangeToday(planner, nine);
    const rows = sortableRows(agenda);
    expect(stepInDay(agenda, rows[1]!, -1)).toBeNull();
    expect(stepInDay(agenda, rows[2]!, -1)).toBe(0);
  });
});

/* The board: the Plan and Heute's other days. */

const MONDAY = "2026-11-16";
const TODAY = "2026-11-17";
const WEDNESDAY = "2026-11-18";

const quest = (
  todoId: number,
  overrides: Partial<WeekPlanTodoEntry> = {},
): WeekPlanTodoEntry => ({
  ...WEEK_ENTRY_FIELDS,
  type: "todo",
  todoId,
  title: `Quest ${todoId}`,
  status: "pending",
  scheduledDate: TODAY,
  ...overrides,
});

const daily = (
  occurrenceId: number | null,
  overrides: Partial<WeekPlanHabitEntry> = {},
): WeekPlanHabitEntry => ({
  ...WEEK_ENTRY_FIELDS,
  ...WEEK_HABIT_FIELDS,
  type: "habit",
  habitId: 5,
  occurrenceId,
  title: "Laufen",
  status: "pending",
  ...overrides,
});

/** A stored run that may move until Wednesday. */
const run = (overrides: Partial<WeekPlanHabitEntry> = {}) =>
  daily(9, { moveUntil: WEDNESDAY, ...overrides });

const event = (eventId: number, timeOfDay: string): WeekPlanEventEntry => ({
  ...WEEK_ENTRY_FIELDS,
  type: "event",
  eventId,
  status: "pending",
  start: `${WEDNESDAY}T10:00:00Z`,
  end: `${WEDNESDAY}T11:00:00Z`,
  title: `Termin ${eventId}`,
  timeOfDay,
});

/** The Plan's read of a week from Monday, as entries (`planRead`). */
function week(
  days: Record<string, WeekPlanDay["entries"]>,
  overdue: WeekPlanResponse["overdue"] = [],
): PlanRead {
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${MONDAY}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
  return planRead({
    startDate: MONDAY,
    endDate: dates[6]!,
    today: TODAY,
    days: dates.map((date) => ({ date, entries: days[date] ?? [] })),
    overdue,
  });
}

const queued = (id: number, title = `Questlog ${id}`): QuestlogQuest => ({
  id,
  title,
  plannedDurationMinutes: null,
  campaign: null,
  timerEligible: true,
});

const on = (plan: PlanRead, backlog: QuestlogQuest[] = []): Board => ({
  plan,
  backlog,
});

const titles = (plan: PlanRead, date: string) =>
  plan.days.find((day) => day.date === date)!.entries.map(({ title }) => title);

const todo = (id: number) => ({ type: "todo" as const, id });
const habit = (id: number) => ({ type: "habit" as const, id });
const order = (...items: OrderRef[]): MoveWrite => ({
  type: "order-day",
  order: items,
});
const moveQuest = (id: number, date: string, confirmFixed = false): MoveWrite => ({
  type: "move",
  target: { kind: "todo", targetId: id, title: `Quest ${id}` },
  date,
  confirmFixed,
});
const moveRun = (date: string): MoveWrite => ({
  type: "move",
  target: { kind: "occurrence", targetId: 9, title: "Laufen" },
  date,
  confirmFixed: false,
});
const day = (todoId: number, toDate: string, index: number): BoardDrop => ({
  kind: "day",
  drop: { todoId, toDate, index },
});
const runTo = (toDate: string, index: number): BoardDrop => ({
  kind: "run",
  drop: { occurrenceId: 9, toDate, index },
});
const shelf = (todoId: number, index: number): BoardDrop => ({
  kind: "questlog",
  drop: { todoId, index },
});

const QUEST_FAILED = "Die Quest konnte nicht verschoben werden.";
const RUN_FAILED = "Das Daily konnte nicht verschoben werden.";
const ORDER_FAILED = "Die Reihenfolge konnte nicht gespeichert werden.";

const SORTED_DAY = week({ [TODAY]: [quest(1), quest(2), quest(3)] });
const RUN_TODAY = week({ [TODAY]: [quest(1), run()] });
const LEFT_BEHIND = week({ [TODAY]: [quest(2)] }, [
  quest(1, { isOverdue: true, scheduledDate: MONDAY }),
  daily(4, { isOverdue: true }),
]);
const FROM_QUESTLOG = on(
  week({ [WEDNESDAY]: [quest(2, { scheduledDate: WEDNESDAY })] }),
  [{ ...queued(7, "Neu"), plannedDurationMinutes: 20 }, queued(8)],
);
const SHELVES = week(
  { [WEDNESDAY]: [quest(5, { scheduledDate: WEDNESDAY })] },
  [quest(6, { isOverdue: true, scheduledDate: MONDAY })],
);

describe("planMove: a move that lands", () => {
  const cases: {
    name: string;
    board: Board;
    move: BoardDrop;
    writes: MoveWrite[];
    line: string;
    fallbackError: string;
    shown?: (landing: Landing, board: Board) => void;
  }[] = [
    {
      name: "a quest sorted within its day",
      board: on(SORTED_DAY),
      move: day(3, TODAY, 0),
      writes: [order(todo(3), todo(1), todo(2))],
      line: "„Quest 3“ steht jetzt an Stelle 1 von 3.",
      fallbackError: ORDER_FAILED,
      shown: (landing) => {
        expect(titles(landing.plan, TODAY)).toEqual(["Quest 3", "Quest 1", "Quest 2"]);
        expect(landing.backlog).toBeNull();
      },
    },
    {
      name: "a quest moved to another day, where it was dropped",
      board: on(
        week({
          [TODAY]: [quest(1), quest(2)],
          [WEDNESDAY]: [quest(3, { scheduledDate: WEDNESDAY }), daily(9)],
        }),
      ),
      move: day(2, WEDNESDAY, 1),
      writes: [
        moveQuest(2, WEDNESDAY),
        order(todo(3), todo(2), habit(9)),
      ],
      line: "„Quest 2“ steht jetzt bei morgen.",
      fallbackError: QUEST_FAILED,
      shown: (landing) => {
        expect(titles(landing.plan, TODAY)).toEqual(["Quest 1"]);
        expect(titles(landing.plan, WEDNESDAY)).toEqual(["Quest 3", "Quest 2", "Laufen"]);
      },
    },
    {
      name: "an appointment moved with its time confirmed",
      board: on(
        week({
          [TODAY]: [quest(1, { timeOfDay: "10:00" })],
          [WEDNESDAY]: [quest(2, { scheduledDate: WEDNESDAY })],
        }),
      ),
      move: day(1, WEDNESDAY, 1),
      writes: [moveQuest(1, WEDNESDAY, true), order(todo(2), todo(1))],
      line: "„Quest 1“ steht jetzt bei morgen.",
      fallbackError: QUEST_FAILED,
      shown: (landing) =>
        expect(titles(landing.plan, WEDNESDAY)).toEqual(["Quest 2", "Quest 1"]),
    },
    {
      name: "a quest left behind, planned for the day it is dropped on",
      board: on(LEFT_BEHIND),
      move: day(1, TODAY, 1),
      writes: [moveQuest(1, TODAY), order(todo(2), todo(1))],
      line: "„Quest 1“ steht jetzt bei heute.",
      fallbackError: QUEST_FAILED,
      shown: (landing) => {
        expect(landing.plan.overdue.map(({ title }) => title)).toEqual(["Laufen"]);
        expect(titles(landing.plan, TODAY)).toEqual(["Quest 2", "Quest 1"]);
        expect(landing.plan.days[1]!.entries[1]).toMatchObject({
          isOverdue: false,
          date: TODAY,
        });
      },
    },
    {
      name: "a quest of the Questlog column, planned with the Questlog's save",
      board: FROM_QUESTLOG,
      move: day(7, WEDNESDAY, 1),
      writes: [
        { type: "plan", quest: FROM_QUESTLOG.backlog[0]!, date: WEDNESDAY },
        order(todo(2), todo(7)),
      ],
      line: "„Neu“ steht jetzt bei morgen.",
      fallbackError: "Die Quest konnte nicht eingeplant werden.",
      shown: (landing) => {
        expect(titles(landing.plan, WEDNESDAY)).toEqual(["Quest 2", "Neu"]);
        expect(landing.backlog!.map(({ id }) => id)).toEqual([8]);
      },
    },
    {
      name: "a run sorted within its day",
      board: on(RUN_TODAY),
      move: runTo(TODAY, 0),
      writes: [order(habit(9), todo(1))],
      line: "„Laufen“ steht jetzt an Stelle 1 von 2.",
      fallbackError: ORDER_FAILED,
      shown: (landing) =>
        expect(titles(landing.plan, TODAY)).toEqual(["Laufen", "Quest 1"]),
    },
    {
      name: "a run moved within its window",
      board: on(week({ [TODAY]: [run()] })),
      move: runTo(WEDNESDAY, 0),
      writes: [moveRun(WEDNESDAY), order(habit(9))],
      line: "„Laufen“ steht jetzt bei morgen.",
      fallbackError: RUN_FAILED,
    },
    {
      name: "a run left behind, moved onto today",
      board: on(week({}, [run({ isOverdue: true })])),
      move: runTo(TODAY, 0),
      writes: [moveRun(TODAY), order(habit(9))],
      line: "„Laufen“ steht jetzt bei heute.",
      fallbackError: RUN_FAILED,
      shown: (landing) => expect(landing.plan.overdue).toEqual([]),
    },
    {
      name: "a Google event sorted among the cards without a time",
      board: on(
        week({
          [WEDNESDAY]: [
            event(9, "11:00"),
            quest(1, { scheduledDate: WEDNESDAY }),
            quest(2, { scheduledDate: WEDNESDAY }),
          ],
        }),
      ),
      move: { kind: "event", drop: { eventId: 9, toDate: WEDNESDAY, index: 2 } },
      writes: [order(todo(1), todo(2), { type: "event", id: 9 })],
      line: "Termin einsortiert, seine Uhrzeit bleibt.",
      fallbackError: "Der Termin konnte nicht einsortiert werden.",
      shown: (landing) =>
        expect(titles(landing.plan, WEDNESDAY)).toEqual(["Quest 1", "Quest 2", "Termin 9"]),
    },
    {
      name: "a Google event that never passes an appointment",
      board: on(
        week({
          [WEDNESDAY]: [
            event(9, "11:00"),
            quest(1, { scheduledDate: WEDNESDAY }),
            quest(3, { scheduledDate: WEDNESDAY, timeOfDay: "13:00" }),
          ],
        }),
      ),
      move: { kind: "event", drop: { eventId: 9, toDate: WEDNESDAY, index: 2 } },
      writes: [order(todo(1), { type: "event", id: 9 }, todo(3))],
      line: "Termin einsortiert, seine Uhrzeit bleibt.",
      fallbackError: "Der Termin konnte nicht einsortiert werden.",
      shown: (landing) =>
        expect(titles(landing.plan, WEDNESDAY)).toEqual(["Quest 1", "Termin 9", "Quest 3"]),
    },
    {
      name: "a forecast run sorted within its day, its place written with the day",
      board: on(
        week({
          [WEDNESDAY]: [
            quest(1, { scheduledDate: WEDNESDAY }),
            quest(2, { scheduledDate: WEDNESDAY }),
            daily(null, { title: "Lesen" }),
          ],
        }),
      ),
      move: { kind: "forecast", drop: { habitId: 5, toDate: WEDNESDAY, index: 1 } },
      writes: [
        order(todo(1), { type: "forecast", id: 5, date: WEDNESDAY }, todo(2)),
      ],
      line: "Daily einsortiert.",
      fallbackError: ORDER_FAILED,
      shown: (landing) =>
        expect(titles(landing.plan, WEDNESDAY)).toEqual(["Quest 1", "Lesen", "Quest 2"]),
    },
    {
      name: "the Questlog column sorted, its whole order stored",
      board: on(week({}), [queued(1), queued(2), queued(3)]),
      move: shelf(3, 0),
      writes: [{ type: "order-questlog", order: [3, 1, 2] }],
      line: "„Questlog 3“ steht jetzt im Questlog an Stelle 1 von 3.",
      fallbackError: ORDER_FAILED,
      shown: (landing, board) => {
        expect(landing.plan).toBe(board.plan);
        expect(landing.backlog!.map(({ id }) => id)).toEqual([3, 1, 2]);
      },
    },
    {
      name: "a quest off its day, back into the Questlog where it was dropped",
      board: on(SHELVES, [queued(1), queued(2)]),
      move: shelf(5, 1),
      writes: [
        { type: "unplan", todoId: 5 },
        { type: "order-questlog", order: [1, 5, 2] },
      ],
      line: "„Quest 5“ steht jetzt im Questlog an Stelle 2 von 3.",
      fallbackError: "Die Quest konnte nicht zurück in den Questlog.",
      shown: (landing) => {
        expect(landing.backlog![1]).toMatchObject({ id: 5, title: "Quest 5" });
        expect(titles(landing.plan, WEDNESDAY)).toEqual([]);
      },
    },
    {
      name: "a quest left behind, back into the Questlog",
      board: on(SHELVES),
      move: shelf(6, 4),
      writes: [
        { type: "unplan", todoId: 6 },
        { type: "order-questlog", order: [6] },
      ],
      line: "„Quest 6“ steht jetzt im Questlog an Stelle 1 von 1.",
      fallbackError: "Die Quest konnte nicht zurück in den Questlog.",
      shown: (landing) => expect(landing.plan.overdue).toEqual([]),
    },
  ];

  it.each(cases)("$name", ({ board, move, writes, line, fallbackError, shown }) => {
    const landing = planMove(board, move) as Landing;
    expect(landing).not.toBeNull();
    expect("refused" in landing).toBe(false);
    expect(landing.writes).toEqual(writes);
    expect(landing.line).toBe(line);
    expect(landing.fallbackError).toBe(fallbackError);
    shown?.(landing, board);
  });
});

describe("planMove: a move that may not land says why", () => {
  it.each([
    {
      name: "a forecast dropped on another day",
      board: on(week({})),
      move: { kind: "refused", reason: "forecast", title: "Lesen" } as BoardDrop,
      line: "„Lesen“ ist erst eingeplant und bleibt an seinem Tag. Sortieren lässt es sich dort.",
    },
    {
      name: "a run beyond its window, on the Plan",
      board: on(week({ [TODAY]: [run()] })),
      move: runTo("2026-11-19", 0),
      line: "„Laufen“ kann höchstens bis Mittwoch, 18. Nov. warten.",
    },
    {
      name: "a run that may not move at all, on the Plan",
      board: on(week({ [TODAY]: [run({ moveUntil: null })] })),
      move: runTo(WEDNESDAY, 0),
      line: "„Laufen“ bleibt an seinem Tag.",
    },
  ])("$name", ({ board, move, line }) => {
    expect(planMove(board, move)).toEqual({ refused: line });
  });
});

describe("planMove: a move that changes nothing", () => {
  const done = week({ [TODAY]: [quest(1), quest(2, { status: "completed" })] });
  const appointment = week({
    [TODAY]: [quest(1, { timeOfDay: "10:00" })],
    [WEDNESDAY]: [quest(2, { scheduledDate: WEDNESDAY })],
  });
  it.each([
    { name: "a quest into the past", board: on(done), move: day(1, MONDAY, 0) },
    { name: "a done quest", board: on(done), move: day(2, TODAY, 0) },
    { name: "a quest onto its own place", board: on(done), move: day(1, TODAY, 0) },
    { name: "an appointment onto its own day", board: on(appointment), move: day(1, TODAY, 0) },
    { name: "a quest of the Questlog into the past", board: FROM_QUESTLOG, move: day(7, MONDAY, 0) },
    { name: "a run onto its own place", board: on(week({ [TODAY]: [run()] })), move: runTo(TODAY, 0) },
    {
      name: "a Google event onto another day",
      board: on(week({ [WEDNESDAY]: [event(9, "11:00")] })),
      move: { kind: "event", drop: { eventId: 9, toDate: TODAY, index: 0 } } as BoardDrop,
    },
    {
      name: "a quest of the column onto its own place",
      board: on(week({}), [queued(1), queued(2), queued(3)]),
      move: shelf(2, 1),
    },
    {
      name: "a daily into the column",
      board: on(week({ [TODAY]: [daily(8), quest(9, { status: "completed" })] })),
      move: shelf(8, 0),
    },
    {
      name: "a done quest into the column",
      board: on(week({ [TODAY]: [daily(8), quest(9, { status: "completed" })] })),
      move: shelf(9, 0),
    },
  ])("$name", ({ board, move }) => {
    expect(planMove(board, move)).toBeNull();
  });
});

describe("stepDrop", () => {
  const sorted = week({
    [MONDAY]: [],
    [TODAY]: [quest(1, { timeOfDay: "09:00" }), quest(2), quest(3)],
  });
  const withRun = week({ [TODAY]: [quest(1), run()] });
  const entry = (plan: PlanRead, key: number | "run") =>
    plan.days
      .flatMap((item) => item.entries)
      .find((item) =>
        key === "run" ? item.kind === "run" : item.kind === "quest" && item.todoId === key,
      )!;

  it.each([
    { name: "a quest one place up", plan: sorted, key: 3, direction: "up", drop: day(3, TODAY, 1) },
    { name: "not past the end", plan: sorted, key: 3, direction: "down", drop: null },
    { name: "an appointment down past the next card", plan: sorted, key: 1, direction: "down", drop: day(1, TODAY, 1) },
    { name: "a card up past an appointment", plan: sorted, key: 2, direction: "up", drop: day(2, TODAY, 0) },
    { name: "to the end of the next day", plan: sorted, key: 2, direction: "right", drop: day(2, WEDNESDAY, 0) },
    { name: "never into the past", plan: sorted, key: 2, direction: "left", drop: null },
    { name: "an appointment to the next day too", plan: sorted, key: 1, direction: "right", drop: day(1, WEDNESDAY, 0) },
    { name: "a run up", plan: withRun, key: "run", direction: "up", drop: runTo(TODAY, 0) },
    { name: "a run not past the end", plan: withRun, key: "run", direction: "down", drop: null },
    { name: "a run within its window", plan: withRun, key: "run", direction: "right", drop: runTo(WEDNESDAY, 0) },
    { name: "a run never into the past", plan: withRun, key: "run", direction: "left", drop: null },
    {
      name: "a run never beyond its window",
      plan: week({ [WEDNESDAY]: [run()] }),
      key: "run",
      direction: "right",
      drop: null,
    },
  ] as const)("$name", ({ plan, key, direction, drop }) => {
    expect(stepDrop(plan, entry(plan, key), direction)).toEqual(drop);
  });

  it("steps nothing but open quests and runs", () => {
    const plan = week({
      [TODAY]: [quest(1), quest(2, { status: "completed" }), event(9, "11:00")],
    });
    expect(stepDrop(plan, plan.days[1]!.entries[1]!, "up")).toBeNull();
    expect(stepDrop(plan, plan.days[1]!.entries[2]!, "up")).toBeNull();
  });

  it("gives the order the step lands on", () => {
    const up = stepDrop(sorted, entry(sorted, 3), "up")!;
    expect((planMove(on(sorted), up) as Landing).writes).toEqual([
      order(todo(1), todo(3), todo(2)),
    ]);
    const past = stepDrop(sorted, entry(sorted, 2), "up")!;
    expect((planMove(on(sorted), past) as Landing).writes).toEqual([
      order(todo(2), todo(1), todo(3)),
    ]);
  });
});

describe("dropAt", () => {
  it("names a quest or a run the way a drop does", () => {
    const row = (entry: WeekPlanTodoEntry | WeekPlanHabitEntry) =>
      entryRow(planEntry(entry, null) as ItemEntry);
    expect(dropAt(row(quest(3)), WEDNESDAY, 2)).toEqual(day(3, WEDNESDAY, 2));
    expect(dropAt(row(run()), WEDNESDAY, 0)).toEqual(runTo(WEDNESDAY, 0));
  });
});

describe("boardDrop", () => {
  const element = (data: Record<string, string>) => {
    const node = document.createElement("li");
    Object.assign(node.dataset, data);
    return node;
  };

  it("reads a drop on a day or into the Questlog column from the list", () => {
    const card = element({ todoId: "4" });
    expect(boardDrop(card, element({ date: WEDNESDAY }), 2)).toEqual({
      kind: "day",
      drop: { todoId: 4, toDate: WEDNESDAY, index: 2 },
    });
    expect(boardDrop(card, element({ questlog: "" }), 0)).toEqual({
      kind: "questlog",
      drop: { todoId: 4, index: 0 },
    });
  });

  it("reads a run's drop on a day, never into the Questlog", () => {
    const card = element({ runId: "9" });
    expect(boardDrop(card, element({ date: WEDNESDAY }), 1)).toEqual({
      kind: "run",
      drop: { occurrenceId: 9, toDate: WEDNESDAY, index: 1 },
    });
    expect(boardDrop(card, element({ questlog: "" }), 0)).toBeNull();
  });

  it("sorts a forecast within its own day and refuses any other", () => {
    const card = element({ forecastId: "5", forecastDate: WEDNESDAY, title: "Lesen" });
    expect(boardDrop(card, element({ date: WEDNESDAY }), 1)).toEqual({
      kind: "forecast",
      drop: { habitId: 5, toDate: WEDNESDAY, index: 1 },
    });
    expect(boardDrop(card, element({ date: TODAY }), 0)).toEqual({
      kind: "refused",
      reason: "forecast",
      title: "Lesen",
    });
  });

  it("ignores a card without drag data and the column of what was left behind", () => {
    expect(boardDrop(element({}), element({ date: TODAY }), 0)).toBeNull();
    expect(boardDrop(element({ todoId: "4" }), element({}), 0)).toBeNull();
  });
});
