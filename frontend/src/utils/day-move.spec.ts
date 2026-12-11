import { describe, expect, it } from "vitest";
import {
  aDayPlanner,
  aPlannerHabit,
  aPlannerTodo,
  aWeekEventEntry,
  aWeekHabitEntry,
  aWeekTodoEntry,
} from "../test/builders";
import type { DayPlannerResponse } from "../types/day-planner";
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
  wireEntry,
  planRead,
  isItem,
  todayRead,
  type DayEntry,
  type ItemEntry,
  type PlanRead,
  type TodayRead,
} from "./day-entry";
import type { OrderRef } from "./day-order";
import {
  backlogMove,
  questlogMove,
  questlogStep,
  bringUpUndone,
  orderKeys,
  boardDrop,
  boardStep,
  dropAt,
  insertedOnTop,
  pillDrop,
  placedAt,
  placeLine,
  planMove,
  postponedToEnd,
  restoredPlaces,
  routineFollowUp,
  stepDrop,
  startedOnTop,
  stepNeighbour,
  todayDrop,
  todayStep,
  type Board,
  type BoardDrop,
  type MoveWrite,
  type OrderChange,
  type OrderOutcome,
  type TodayDay,
} from "./day-move";
import { entryRow } from "./row-actions";
import { arrangeToday, sortableRows } from "./today-agenda";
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
          aWeekTodoEntry({ todoId: 1, title: "Q1", scheduledDate: "2026-11-18" }),
          aWeekEventEntry({ eventId: 9, title: "E9", timeOfDay: "11:00" }),
          aWeekTodoEntry({ todoId: 2, title: "Q2", scheduledDate: "2026-11-18" }),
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
    wireEntry(entry, TODAY);
  const quest = shown(aWeekTodoEntry({ title: "Steuer", scheduledDate: TODAY }));
  const run = (moveUntil: string | null) => shown(aWeekHabitEntry({ moveUntil }));
  const event = shown(
    aWeekEventEntry({
      eventId: 3,
      title: "Zahnarzt",
      start: `${TODAY}T10:00:00Z`,
      end: `${TODAY}T11:00:00Z`,
    }),
  );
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
    ["a run beyond a later end says until which day", run(TOMORROW), "2026-11-19", { refused: "„Laufen“ lässt sich nur bis Mittwoch, 18. Nov. verschieben." }],
    ["a run that may not move says so", run(null), TOMORROW, { refused: "„Laufen“ lässt sich nicht verschieben." }],
    ["a Google event stays on its day", event, TOMORROW, { refused: "„Zahnarzt“ kommt aus Google Kalender und bleibt an seinem Tag. Verschieben lässt er sich nur dort." }],
    ["a forecast stays on its day", forecast, TODAY, { refused: "„Laufen“ ist erst eingeplant und bleibt an seinem Tag. Sortieren lässt es sich dort." }],
  ])("%s", (_, entry, date, outcome) => {
    expect(pillDrop(entry, date, TODAY)).toEqual(outcome);
  });
});

/* Heute: the focus card, the evening's challenge run, carried-over items. */

const item = (todoId: number, dayPosition: number, timeOfDay: string | null = null) =>
  aPlannerTodo({ todoId, title: `Q${todoId}`, plannedDurationMinutes: null, timeOfDay, dayPosition });
const heute = (
  items: DayPlannerResponse["items"],
  externalEvents: DayPlannerResponse["externalEvents"] = [],
): TodayRead => todayRead(aDayPlanner({ items, externalEvents }));
/* Today's quests and runs, in the read's order. */
const items = (read: TodayRead) => read.entries.filter(isItem);
/* Nine o'clock: no appointment runs, the head of the order is in focus. */
const nine = 9 * 60;
const ids = (order: { id: number }[]) => order.map(({ id }) => id);

/** A change of Heute's order as its written order, line and read shown. */
function landed(change: OrderOutcome<TodayRead>) {
  if (!change || "refused" in change) return null;
  const [write] = change.writes;
  expect(change.writes).toHaveLength(1);
  expect(change.fallbackError).toBe(
    "Die Reihenfolge konnte nicht gespeichert werden.",
  );
  return {
    order: write!.type === "order-day" ? write!.order : [],
    message: change.line,
    read: change.shown,
  };
}
const dropInDay = (
  planner: TodayRead,
  agenda: TodayDay["agenda"],
  from: number,
  to: number,
) => landed(todayDrop({ read: planner, agenda }, from, to));

/* The Monats-Challenge's run (occurrence 70), stored third; 20:00 is evening. */
const evening = 20 * 60;
const challengeRun = (dayPosition: number) =>
  aPlannerHabit({ occurrenceId: 70, habitId: 7, title: "Sport", dayPosition, monthChallenge: true });
const withChallenge = (
  items: DayPlannerResponse["items"],
): TodayRead => ({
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
    const shown = arrangeToday(move.read, nine).sequence;
    expect(shown.map((item) => item.kind === "quest" && item.todoId)).toEqual([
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
      ids(agenda.sequence.map(orderRef)),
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
    const day = { read: planner, agenda };
    const [, run, second, last] = sortableRows(agenda);
    expect(todayStep(day, run!, "down")).toBeNull();
    expect(todayStep(day, run!, "up")).toEqual(todayDrop(day, 1, 0));
    expect(todayStep(day, second!, "up")).toEqual(todayDrop(day, 2, 0));
    expect(todayStep(day, last!, "up")).toEqual(todayDrop(day, 3, 2));
  });
});

describe("the evening's challenge run carried over from an earlier day", () => {
  const planner = withChallenge([
    { ...challengeRun(0), isOverdue: true, scheduledDate: "2026-10-01" },
    item(1, 0),
    item(2, 1),
  ]);
  const earlier = items(planner)[0]!;
  const agenda = arrangeToday(planner, evening);

  it("stands below the focus card but does not move", () => {
    const rows = sortableRows(agenda);
    expect(rows[1]).toBe(earlier);
    const day = { read: planner, agenda };
    expect(dropInDay(planner, agenda, 1, 2)).toBeNull();
    expect(todayStep(day, earlier, "up")).toBeNull();
    expect(todayStep(day, earlier, "down")).toBeNull();
    // The rows below still step over it onto the focus card's place, and
    // the order written leaves it out.
    expect(ids(landed(todayStep(day, rows[2]!, "up"))!.order)).toEqual([2, 1]);
    // Dropped onto it alone, a row has crossed nothing with a place.
    expect(dropInDay(planner, agenda, 2, 1)).toBeNull();
  });
});

describe("todayStep: Nach oben, Nach unten", () => {
  const planner = heute([
    item(1, 0),
    item(2, 1, "10:00"),
    item(3, 2, "14:00"),
    item(4, 3),
  ]);
  const agenda = arrangeToday(planner, nine);
  const day = { read: planner, agenda };
  const [first, early, late, last] = sortableRows(agenda);

  it("steps one row, shows it at once and says where it stands", () => {
    const step = landed(todayStep(day, last!, "up"))!;
    expect(ids(step.order)).toEqual([1, 2, 4, 3]);
    expect(step.message).toBe("„Q4“ steht jetzt an Stelle 3 von 4.");
    expect(
      arrangeToday(step.read, nine).sequence.map((row) => row.title),
    ).toEqual(["Q1", "Q2", "Q4", "Q3"]);
  });

  it("never steps past an appointment on the clock, nor past the ends", () => {
    expect(todayStep(day, late!, "up")).toBeNull();
    expect(todayStep(day, early!, "down")).toBeNull();
    expect(todayStep(day, first!, "up")).toBeNull();
    expect(todayStep(day, last!, "down")).toBeNull();
  });
});

describe("a stopwatch and the order of the day", () => {
  const planner = heute([item(1, 0), item(2, 1), item(3, 2)]);

  it("lets the card the stopwatch is on be dragged below another, and keeps it there", () => {
    // Started and paused on Q1, which heads the day.
    const day = { read: planner, agenda: arrangeToday(planner, nine, "todo-1") };
    expect(day.agenda.focus?.title).toBe("Q1");
    const moved = landed(todayDrop(day, 0, 1))!;
    expect(ids(moved.order)).toEqual([2, 1, 3]);
    // Read back with the stopwatch still on Q1: the order holds.
    const after = arrangeToday(moved.read, nine, "todo-1");
    expect(after.focus?.title).toBe("Q2");
    expect(after.timed?.title).toBe("Q1");
    expect(sortableRows(after).map((row) => row.title)).toEqual(["Q2", "Q1", "Q3"]);
  });

  it("brings a card up once its stopwatch starts, stored like a drag", () => {
    const day = { read: planner, agenda: arrangeToday(planner, nine, "todo-3") };
    const brought = landed(startedOnTop(day, "todo-3"))!;
    expect(ids(brought.order)).toEqual([3, 1, 2]);
    expect(arrangeToday(brought.read, nine, "todo-3").focus?.title).toBe("Q3");
    // Nothing to do on the head of the day, or for a card not in it.
    expect(startedOnTop(day, "todo-1")).toBeNull();
    expect(startedOnTop(day, "todo-99")).toBeNull();
  });
});

describe("postponedToEnd: Nicht jetzt in the Fokus-Modus", () => {
  const planner = heute([item(1, 0), item(2, 1), item(3, 2, "14:00"), item(4, 3)]);
  const agenda = arrangeToday(planner, nine);
  const day = { read: planner, agenda };

  it("sends one item to the end; the appointment keeps its place", () => {
    const change = landed(postponedToEnd(day, items(planner)[0]!))!;
    expect(ids(change.order)).toEqual([2, 3, 4, 1]);
    expect(change.message).toBe("„Q1“ steht jetzt am Ende des Tages.");
    expect(arrangeToday(change.read, nine).focus?.title).toBe("Q2");
  });

  it("leaves an appointment and a day of one item alone", () => {
    expect(postponedToEnd(day, items(planner)[2]!)).toBeNull();
    const single = heute([item(1, 0)]);
    expect(
      postponedToEnd(
        { read: single, agenda: arrangeToday(single, nine) },
        items(single)[0]!,
      ),
    ).toBeNull();
  });
});

describe("routineFollowUp and restoredPlaces: after ticking a cue", () => {
  const brushing = { kind: "habit" as const, habitId: 1, title: "Zähneputzen" };
  const teeth = (status: "pending" | "completed" = "pending") =>
    aPlannerHabit({ occurrenceId: 11, habitId: 1, title: "Zähneputzen", status });
  const stretch = aPlannerHabit({
    occurrenceId: 12,
    habitId: 2,
    title: "Dehnen",
    cue: brushing,
  });
  /* Never sorted: no item carries a place. The meeting runs 8:45–9:45. */
  const meeting = aPlannerTodo({
    todoId: 5,
    title: "Meeting",
    timeOfDay: "08:45",
    plannedDurationMinutes: 60,
  });
  const chapter = aPlannerTodo({ todoId: 1, title: "Kapitel", plannedDurationMinutes: null });
  const dayOf = (read: TodayRead, timedKey: string | null = null): TodayDay => ({
    read,
    agenda: arrangeToday(read, nine, timedKey),
  });
  const cueOf = (read: TodayRead) =>
    items(read).find((entry) => entry.kind === "run" && entry.habitId === 1) as Extract<
      ItemEntry,
      { kind: "run" }
    >;

  it("names the follower before the tick, and brings it up after", () => {
    const before = heute([teeth(), chapter, stretch]);
    expect(routineFollowUp(dayOf(before), cueOf(before)).next?.title).toBe("Dehnen");
    const after = heute([teeth("completed"), meeting, chapter, stretch]);
    const followUp = routineFollowUp(dayOf(after), cueOf(after));
    expect(followUp.next?.title).toBe("Dehnen");
    const brought = landed(followUp.bringUp)!;
    expect(arrangeToday(brought.read, nine).focus?.title).toBe("Dehnen");
  });

  it("gives a day never sorted back never sorted, so the clock decides again", () => {
    const after = heute([teeth("completed"), meeting, chapter, stretch]);
    expect(arrangeToday(after, nine).focus?.title).toBe("Meeting");
    const followUp = routineFollowUp(dayOf(after), cueOf(after));
    const brought = landed(followUp.bringUp)!;

    const undo = restoredPlaces(dayOf(brought.read), followUp.before);
    expect(undo && "writes" in undo && undo.writes).toEqual([
      {
        type: "places",
        places: [
          { type: "todo", id: 5, dayPosition: null },
          { type: "todo", id: 1, dayPosition: null },
          { type: "habit", id: 12, dayPosition: null },
        ],
      },
    ]);
    const shown = undo && "shown" in undo ? undo.shown : null;
    expect(arrangeToday(shown!, nine).focus?.title).toBe("Meeting");
  });

  it("takes back only the bring-up: a day sorted since keeps its order", () => {
    const after = heute([teeth("completed"), meeting, chapter, stretch]);
    const followUp = routineFollowUp(dayOf(after), cueOf(after));
    const brought = landed(followUp.bringUp)!;
    const keys = orderKeys(dayOf(brought.read));
    expect(bringUpUndone(dayOf(brought.read), followUp.before, keys)).toEqual(
      restoredPlaces(dayOf(brought.read), followUp.before),
    );
    // Sorted during the toast: Kapitel dragged to the top.
    const day = dayOf(brought.read);
    const from = sortableRows(day.agenda).findIndex(
      (row) => row.title === "Kapitel",
    );
    const sorted = landed(todayDrop(day, from, 0))!;
    expect(bringUpUndone(dayOf(sorted.read), followUp.before, keys)).toBeNull();
  });

  it("gives a sorted day its places back as they were", () => {
    const after = heute([
      { ...teeth("completed"), dayPosition: 0 },
      { ...chapter, dayPosition: 1 },
      { ...stretch, dayPosition: 2 },
    ]);
    const followUp = routineFollowUp(dayOf(after), cueOf(after));
    expect(ids(landed(followUp.bringUp)!.order)).toEqual([12, 1]);
    expect(
      followUp.before.map(({ id, dayPosition }) => [id, dayPosition]),
    ).toEqual([
      [1, 1],
      [12, 2],
    ]);
  });

  it("leaves the focus to the stopwatch on another card (the Turn Rule)", () => {
    const after = heute([chapter, teeth("completed"), stretch]);
    const held = routineFollowUp(dayOf(after, "todo-1"), cueOf(after));
    expect(held.next?.title).toBe("Dehnen");
    expect(held.bringUp).toBeNull();
    // On the follower itself the stopwatch holds nothing back.
    expect(routineFollowUp(dayOf(after, "habit-12"), cueOf(after)).bringUp).not.toBeNull();
    expect(routineFollowUp(dayOf(after), cueOf(after)).bringUp).not.toBeNull();
  });

  it("asks nothing of a run without a follower, or one already in focus", () => {
    const alone = heute([teeth("completed"), chapter]);
    expect(routineFollowUp(dayOf(alone), cueOf(alone))).toMatchObject({
      next: null,
      bringUp: null,
    });
    const first = heute([teeth("completed"), stretch, chapter]);
    expect(routineFollowUp(dayOf(first), cueOf(first)).bringUp).toBeNull();
    expect(restoredPlaces(dayOf(first), [])).toBeNull();
  });
});

describe("insertedOnTop: a quick add on top", () => {
  const order: OrderRef[] = [
    { type: "todo", id: 1 },
    { type: "event", id: 9 },
  ];

  it("writes the day's order with the new quest first", () => {
    expect(
      insertedOnTop(order, { ref: { type: "todo", id: 5 }, timeOfDay: null }),
    ).toEqual([
      { type: "order-day", order: [{ type: "todo", id: 5 }, ...order] },
    ]);
  });

  it("leaves an appointment on the clock and an empty day alone", () => {
    expect(
      insertedOnTop(order, { ref: { type: "todo", id: 5 }, timeOfDay: "09:00" }),
    ).toEqual([]);
    expect(
      insertedOnTop([], { ref: { type: "todo", id: 5 }, timeOfDay: null }),
    ).toEqual([]);
  });
});

describe("backlogMove and questlogStep: the Questlog's own order", () => {
  const list = [
    { id: 1, title: "Eins", campaign: null },
    { id: 2, title: "Zwei", campaign: null },
    { id: 3, title: "Drei", campaign: null },
  ];

  it("puts a quest at its new place and writes the whole order", () => {
    expect(backlogMove(list, list[2]!, 0)).toEqual({
      shown: [list[2], list[0], list[1]],
      writes: [{ type: "order-questlog", order: [3, 1, 2] }],
      line: "„Drei“ steht jetzt im Questlog an Stelle 1 von 3.",
      fallbackError: "Die Reihenfolge konnte nicht gespeichert werden.",
    });
    expect(backlogMove(list, list[1]!, 1)).toBeNull();
  });

  it("steps one place, and nothing past its ends", () => {
    expect(questlogStep(list, list[1]!, "down")).toEqual(
      backlogMove(list, list[1]!, 2),
    );
    expect(questlogStep(list, list[0]!, "up")).toBeNull();
    expect(questlogStep(list, list[2]!, "down")).toBeNull();
  });
});

describe("questlogMove and questlogStep: sorted by campaign", () => {
  const book = { id: 7, title: "Buch", color: null, icon: null };
  const run = { id: 8, title: "Marathon", color: null, icon: null };
  // Stored order mixes the groups; shown and written grouped.
  const list = [
    { id: 1, title: "Kapitel", campaign: book },
    { id: 2, title: "Lose", campaign: null },
    { id: 3, title: "Laufen", campaign: run },
    { id: 4, title: "Lektorat", campaign: book },
  ];

  it("moves within its group and writes the whole grouped order", () => {
    expect(questlogMove(list, list[3]!, { group: "7", index: 0 })).toEqual({
      shown: [list[3], list[0], list[2], list[1]],
      writes: [{ type: "order-questlog", order: [4, 1, 3, 2] }],
      line: "„Lektorat“ steht jetzt an Stelle 1 von 2 in „Buch“.",
      fallbackError: "Die Reihenfolge konnte nicht gespeichert werden.",
    });
  });

  it("never leaves its group by dragging", () => {
    const change = questlogMove(list, list[0]!, { group: "8", index: 0 });
    expect(change?.shown.map(({ id }) => id)).toEqual([4, 1, 3, 2]);
  });

  it("steps within its group, not past its edges", () => {
    expect(questlogStep(list, list[0]!, "down")?.shown.map(({ id }) => id))
      .toEqual([4, 1, 3, 2]);
    expect(questlogStep(list, list[3]!, "down")).toBeNull();
    expect(questlogStep(list, list[2]!, "up")).toBeNull();
    expect(questlogStep(list, list[1]!, "up")).toBeNull();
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
    const planner = heute([item(1, 0), item(2, 1), item(3, 2)], [event(9, 11, null)]);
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
    expect(move.read.entries.at(-1)).toMatchObject({ kind: "event", dayPosition: 2 });
    // Read back, it stays there.
    expect(names(sortableRows(arrangeToday(move.read, nine)))).toEqual(["Q1", "Q3", "E9", "Q2"]);
  });

  it("drags itself among the cards without a time, never past an appointment", () => {
    // Q5 has a time (13:00); the event (11:00) stands before it.
    const planner = heute(
      [item(1, 0), item(2, 2), item(3, 3), item(5, 4, "13:00")],
      [event(9, 11, 1)],
    );
    const agenda = arrangeToday(planner, nine);
    expect(names(sortableRows(agenda))).toEqual(["Q1", "E9", "Q2", "Q3", "Q5"]);
    // Dragged down past Q2 and Q3, it lands right after them.
    const move = dropInDay(planner, agenda, 1, 3)!;
    expect(names(sortableRows(arrangeToday(move.read, nine)))).toEqual(["Q1", "Q2", "Q3", "E9", "Q5"]);
    expect(move.message).toBe("„E9“ steht jetzt an Stelle 4 von 5.");
    // Past the 13:00 appointment it stops right before it.
    const far = dropInDay(planner, agenda, 1, 4)!;
    expect(names(sortableRows(arrangeToday(far.read, nine)))).toEqual(["Q1", "Q2", "Q3", "E9", "Q5"]);
  });

  it("is stepped over by the keyboard", () => {
    const planner = heute([item(1, 0), item(2, 2)], [event(9, 11, 1)]);
    const agenda = arrangeToday(planner, nine);
    const day = { read: planner, agenda };
    const rows = sortableRows(agenda);
    expect(todayStep(day, rows[1]!, "up")).toBeNull();
    expect(todayStep(day, rows[2]!, "up")).toEqual(todayDrop(day, 2, 0));
  });
});

/* The board: the Plan and Heute's other days. */

const MONDAY = "2026-11-16";
const TODAY = "2026-11-17";
const WEDNESDAY = "2026-11-18";

/* Quests of today and runs of daily 5 (`aWeekTodoEntry`, `aWeekHabitEntry`). */
const quest = (todoId: number, overrides: Partial<WeekPlanTodoEntry> = {}) =>
  aWeekTodoEntry({ todoId, ...overrides });
const daily = (occurrenceId: number | null, overrides: Partial<WeekPlanHabitEntry> = {}) =>
  aWeekHabitEntry({ occurrenceId, ...overrides });

/** A stored run that may move until Wednesday. */
const run = (overrides: Partial<WeekPlanHabitEntry> = {}) =>
  daily(9, { moveUntil: WEDNESDAY, ...overrides });

/* A Google event on Wednesday (`aWeekEventEntry`). */
const event = (eventId: number, timeOfDay: string) => aWeekEventEntry({ eventId, timeOfDay });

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
    shown?: (landing: OrderChange<Board>, board: Board) => void;
  }[] = [
    {
      name: "a quest sorted within its day",
      board: on(SORTED_DAY),
      move: day(3, TODAY, 0),
      writes: [order(todo(3), todo(1), todo(2))],
      line: "„Quest 3“ steht jetzt an Stelle 1 von 3.",
      fallbackError: ORDER_FAILED,
      shown: (landing, board) => {
        expect(titles(landing.shown.plan, TODAY)).toEqual(["Quest 3", "Quest 1", "Quest 2"]);
        expect(landing.shown.backlog).toBe(board.backlog);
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
        expect(titles(landing.shown.plan, TODAY)).toEqual(["Quest 1"]);
        expect(titles(landing.shown.plan, WEDNESDAY)).toEqual(["Quest 3", "Quest 2", "Laufen"]);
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
        expect(titles(landing.shown.plan, WEDNESDAY)).toEqual(["Quest 2", "Quest 1"]),
    },
    {
      name: "a quest left behind, planned for the day it is dropped on",
      board: on(LEFT_BEHIND),
      move: day(1, TODAY, 1),
      writes: [moveQuest(1, TODAY), order(todo(2), todo(1))],
      line: "„Quest 1“ steht jetzt bei heute.",
      fallbackError: QUEST_FAILED,
      shown: (landing) => {
        expect(landing.shown.plan.overdue.map(({ title }) => title)).toEqual(["Laufen"]);
        expect(titles(landing.shown.plan, TODAY)).toEqual(["Quest 2", "Quest 1"]);
        expect(landing.shown.plan.days[1]!.entries[1]).toMatchObject({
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
        expect(titles(landing.shown.plan, WEDNESDAY)).toEqual(["Quest 2", "Neu"]);
        expect(landing.shown.backlog.map(({ id }) => id)).toEqual([8]);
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
        expect(titles(landing.shown.plan, TODAY)).toEqual(["Laufen", "Quest 1"]),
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
      shown: (landing) => expect(landing.shown.plan.overdue).toEqual([]),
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
        expect(titles(landing.shown.plan, WEDNESDAY)).toEqual(["Quest 1", "Quest 2", "Termin 9"]),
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
        expect(titles(landing.shown.plan, WEDNESDAY)).toEqual(["Quest 1", "Termin 9", "Quest 3"]),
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
        expect(titles(landing.shown.plan, WEDNESDAY)).toEqual(["Quest 1", "Lesen", "Quest 2"]),
    },
    {
      name: "the Questlog column sorted, its whole order stored",
      board: on(week({}), [queued(1), queued(2), queued(3)]),
      move: shelf(3, 0),
      writes: [{ type: "order-questlog", order: [3, 1, 2] }],
      line: "„Questlog 3“ steht jetzt im Questlog an Stelle 1 von 3.",
      fallbackError: ORDER_FAILED,
      shown: (landing, board) => {
        expect(landing.shown.plan).toBe(board.plan);
        expect(landing.shown.backlog.map(({ id }) => id)).toEqual([3, 1, 2]);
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
        expect(landing.shown.backlog[1]).toMatchObject({ id: 5, title: "Quest 5" });
        expect(titles(landing.shown.plan, WEDNESDAY)).toEqual([]);
      },
    },
    {
      name: "a campaign's quest off its day, into its own group of the column",
      board: on(SHELVES, [
        { ...queued(1), campaign: { id: 7, title: "Buch", color: null, icon: null } },
        queued(2),
      ]),
      move: { kind: "questlog", drop: { todoId: 5, index: 0, group: "none" } },
      writes: [
        { type: "unplan", todoId: 5 },
        { type: "order-questlog", order: [1, 5, 2] },
      ],
      line: "„Quest 5“ steht jetzt an Stelle 1 von 2 in „Ohne Kampagne“.",
      fallbackError: "Die Quest konnte nicht zurück in den Questlog.",
      shown: (landing) =>
        expect(landing.shown.backlog.map(({ id }) => id)).toEqual([1, 5, 2]),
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
      shown: (landing) => expect(landing.shown.plan.overdue).toEqual([]),
    },
  ];

  it.each(cases)("$name", ({ board, move, writes, line, fallbackError, shown }) => {
    const landing = planMove(board, move) as OrderChange<Board>;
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
      line: "„Laufen“ lässt sich nur bis Mittwoch, 18. Nov. verschieben.",
    },
    {
      name: "a run that may not move at all, on the Plan",
      board: on(week({ [TODAY]: [run({ moveUntil: null })] })),
      move: runTo(WEDNESDAY, 0),
      line: "„Laufen“ lässt sich nicht verschieben.",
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

  it("gives the order the step lands on (boardStep)", () => {
    const up = boardStep(on(sorted), sorted, entry(sorted, 3), "up");
    expect((up as OrderChange<Board>).writes).toEqual([
      order(todo(1), todo(3), todo(2)),
    ]);
    const past = boardStep(on(sorted), sorted, entry(sorted, 2), "up");
    expect((past as OrderChange<Board>).writes).toEqual([
      order(todo(2), todo(1), todo(3)),
    ]);
    expect(boardStep(on(sorted), sorted, entry(sorted, 3), "down")).toBeNull();
  });

  it("says how far a run may go when stepped sideways out of its window", () => {
    const late = week({ [WEDNESDAY]: [run()] });
    expect(boardStep(on(late), late, entry(late, "run"), "right")).toEqual({
      refused: "„Laufen“ lässt sich nur bis Mittwoch, 18. Nov. verschieben.",
    });
  });
});

describe("dropAt", () => {
  it("names a quest or a run the way a drop does", () => {
    const row = (entry: WeekPlanTodoEntry | WeekPlanHabitEntry) =>
      entryRow(wireEntry(entry, null) as ItemEntry);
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
    expect(
      boardDrop(card, element({ questlog: "", questlogGroup: "7" }), 1),
    ).toEqual({ kind: "questlog", drop: { todoId: 4, index: 1, group: "7" } });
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
