import { describe, expect, it } from "vitest";
import {
  aDayPlanner,
  aPlannedItem,
  aPlannerHabit,
  aPlannerTodo,
  aWeekEventEntry,
  aWeekHabitEntry,
  aWeekTodoEntry,
} from "../test/builders";
import type { HistoryPlannedItem } from "../types/history";
import type { WeekPlanEntry } from "../types/week-plan";
import {
  dragData,
  dragOf,
  drags,
  entryKey,
  historyEntry,
  isDragged,
  orderRef,
  planEntry,
  planRead,
  plannerEntry,
  plannerEventEntry,
  todayRead,
  withEventDone,
  withinWindow,
  type DayEntry,
} from "./day-entry";

const TODAY = "2026-11-17";
const TOMORROW = "2026-11-18";
const STREAK = { current: 2, best: 5, unit: "runs" as const };
const CAMPAIGN = { id: 4, title: "Halbmarathon", color: null, icon: null };

const plannerTodo = aPlannerTodo({
  todoId: 7,
  title: "Steuer",
  scheduledDate: TODAY,
  timeOfDay: "10:00",
  timerEligible: false,
  why: "Ruhe",
  categoryName: "Haus",
  workedMinutes: 12,
  campaign: CAMPAIGN,
});
const plannerRun = aPlannerHabit({
  habitId: 3,
  title: "Laufen",
  scheduledDate: "2026-11-16",
  moveUntil: TOMORROW,
  scheduleType: "fixed_weekdays",
  isOverdue: true,
  streak: STREAK,
});
const weekTodo: WeekPlanEntry = aWeekTodoEntry({ todoId: 7, title: "Steuer", scheduledDate: TODAY });
const weekRun: WeekPlanEntry = aWeekHabitEntry({
  habitId: 3,
  occurrenceId: 20,
  moveUntil: TOMORROW,
  timerEligible: true,
  streak: STREAK,
  monthChallenge: true,
});
/* On TOMORROW, 10 to 11 UTC. */
const weekEvent: WeekPlanEntry = aWeekEventEntry({
  eventId: 9,
  title: "Zahnarzt",
  status: "completed",
  timeOfDay: "11:00",
});
const planned = (changes: Partial<HistoryPlannedItem>) =>
  aPlannedItem({
    key: "planned-1",
    type: "habit",
    id: 20,
    habitId: 3,
    title: "Laufen",
    date: TODAY,
    scheduledDate: "2026-11-16",
    moveUntil: TOMORROW,
    ...changes,
  });

describe("the adapters: one entry from each read", () => {
  it.each<[string, DayEntry | null, Partial<DayEntry> | null]>([
    [
      "Heute's quest keeps its context and the server's stopwatch flag",
      plannerEntry(plannerTodo),
      {
        kind: "quest",
        todoId: 7,
        date: TODAY,
        timeOfDay: "10:00",
        timerEligible: false,
        why: "Ruhe",
        categoryName: "Haus",
        workedMinutes: 12,
        campaign: CAMPAIGN,
      },
    ],
    [
      "Heute's run stands on its own day",
      plannerEntry(plannerRun),
      {
        kind: "run",
        occurrenceId: 20,
        habitId: 3,
        date: "2026-11-16",
        moveUntil: TOMORROW,
        isOverdue: true,
        streak: STREAK,
        monthChallenge: false,
      },
    ],
    [
      "Heute's Google event, ticked off, at its clock time",
      plannerEventEntry(
        { id: 9, title: "Zahnarzt", start: "s", end: "e", dayPosition: 2, done: true },
        TODAY,
        "11:00",
      ),
      { kind: "event", eventId: 9, status: "completed", date: TODAY, timeOfDay: "11:00", dayPosition: 2 },
    ],
    [
      "the Plan's open quest can be measured; the read has no context",
      planEntry(weekTodo, TODAY),
      { kind: "quest", date: TODAY, timerEligible: true, why: null, categoryName: null, workedMinutes: 0 },
    ],
    [
      "the Plan's done quest cannot",
      planEntry({ ...weekTodo, status: "completed" } as WeekPlanEntry, TODAY),
      { kind: "quest", timerEligible: false },
    ],
    [
      "the Plan's stored run stands in its column",
      planEntry(weekRun, TOMORROW),
      { kind: "run", occurrenceId: 20, date: TOMORROW, timerEligible: true, monthChallenge: true },
    ],
    [
      "the Plan's run left behind has no column",
      planEntry(weekRun, null),
      { kind: "run", date: null },
    ],
    [
      "the Plan's run without an occurrence is a forecast: nothing invented",
      planEntry({ ...weekRun, occurrenceId: null } as WeekPlanEntry, TOMORROW),
      { kind: "forecast", habitId: 3, date: TOMORROW, status: "pending", streak: STREAK },
    ],
    [
      "the Plan's Google event on its day",
      planEntry(weekEvent, TOMORROW),
      { kind: "event", eventId: 9, status: "completed", date: TOMORROW, dayPosition: null },
    ],
    [
      "the Kalender's run due by today can be measured",
      historyEntry(planned({}), TODAY),
      { kind: "run", occurrenceId: 20, date: "2026-11-16", timerEligible: true, streak: null },
    ],
    [
      "the Kalender's run of a later day cannot",
      historyEntry(planned({ date: TOMORROW }), TODAY),
      { kind: "run", timerEligible: false },
    ],
    [
      "the Kalender's forecast",
      historyEntry(planned({ id: null }), TODAY),
      { kind: "forecast", habitId: 3, date: "2026-11-16" },
    ],
    [
      "the Kalender's quest",
      historyEntry(planned({ type: "todo", id: 7, habitId: null }), TODAY),
      { kind: "quest", todoId: 7, timerEligible: true },
    ],
    [
      "the Kalender's row without its quest has none",
      historyEntry(planned({ type: "todo", id: null, habitId: null }), TODAY),
      null,
    ],
    [
      "the Kalender's row without its daily has none",
      historyEntry(planned({ habitId: null }), TODAY),
      null,
    ],
  ])("%s", (_, entry, expected) => {
    if (expected === null) expect(entry).toBeNull();
    else expect(entry).toMatchObject(expected);
  });

  it("reads the Plan's whole answer, days and what was left behind", () => {
    const read = planRead({
      startDate: TODAY,
      endDate: TOMORROW,
      today: TODAY,
      days: [
        { date: TODAY, entries: [weekTodo] },
        { date: TOMORROW, entries: [weekRun] },
      ],
      overdue: [{ ...weekRun, isOverdue: true } as WeekPlanEntry],
    });
    expect(read.days[1]!.entries[0]).toMatchObject({ kind: "run", date: TOMORROW });
    expect(read.overdue[0]).toMatchObject({ kind: "run", date: null, isOverdue: true });
  });
});

describe("entryKey and orderRef", () => {
  const forecast = planEntry({ ...weekRun, occurrenceId: null } as WeekPlanEntry, TOMORROW);
  it.each<[string, DayEntry, string, ReturnType<typeof orderRef>]>([
    ["a quest", planEntry(weekTodo, TODAY), "todo-7", { type: "todo", id: 7 }],
    ["a stored run", plannerEntry(plannerRun), "habit-20", { type: "habit", id: 20 }],
    ["a forecast, by its day", forecast, `forecast-3-${TOMORROW}`, { type: "forecast", id: 3, date: TOMORROW }],
    ["an event, by its day", planEntry(weekEvent, TOMORROW), `event-9-${TOMORROW}`, { type: "event", id: 9 }],
  ])("%s", (_, entry, key, ref) => {
    expect(entryKey(entry)).toBe(key);
    expect(orderRef(entry)).toEqual(ref);
  });

  it("keys a quest the same from every read", () => {
    expect(entryKey(plannerEntry(plannerTodo))).toBe(entryKey(planEntry(weekTodo, TODAY)));
    expect(entryKey(historyEntry(planned({ type: "todo", id: 7, habitId: null }), TODAY)!)).toBe(
      "todo-7",
    );
  });
});

describe("withinWindow: the one rule of a run's window", () => {
  it.each<[string, string | null, string, boolean]>([
    ["today, within its window", TOMORROW, TODAY, true],
    ["the last day of its window", TOMORROW, TOMORROW, true],
    ["beyond its window", TOMORROW, "2026-11-19", false],
    ["never into the past", TOMORROW, "2026-11-16", false],
    ["nowhere without a window", null, TODAY, false],
  ])("%s", (_, moveUntil, date, expected) => {
    expect(withinWindow({ moveUntil }, date, TODAY)).toBe(expected);
  });
});

describe("the drag data pair", () => {
  const card = (entry: DayEntry) => {
    const node = document.createElement("li");
    for (const [name, value] of Object.entries(dragData(entry, TODAY)))
      node.setAttribute(name, String(value));
    return node;
  };
  const forecast = planEntry({ ...weekRun, occurrenceId: null } as WeekPlanEntry, TOMORROW);
  const openEvent = planEntry({ ...weekEvent, status: "pending" } as WeekPlanEntry, TOMORROW);

  it.each<[string, DayEntry]>([
    ["an open quest", planEntry(weekTodo, TODAY)],
    ["a stored run", planEntry(weekRun, TODAY)],
    ["an event of a day from today on", openEvent],
    ["a forecast of a later day", forecast],
  ])("%s carries what it is and is read back as itself", (_, entry) => {
    const node = card(entry);
    expect(node.dataset.sortKey).toBe(entryKey(entry));
    const drag = dragOf(node)!;
    expect(isDragged(entry, drag)).toBe(true);
  });

  it.each<[string, DayEntry]>([
    ["a done quest", planEntry({ ...weekTodo, status: "completed" } as WeekPlanEntry, TODAY)],
    ["a ticked-off event", planEntry(weekEvent, TOMORROW)],
    ["an event of a past day", planEntry({ ...weekEvent, status: "pending" } as WeekPlanEntry, "2026-11-16")],
    ["a forecast left behind", planEntry({ ...weekRun, occurrenceId: null } as WeekPlanEntry, null)],
  ])("%s does not drag", (_, entry) => {
    expect(drags(entry, TODAY)).toBe(false);
    expect(dragData(entry, TODAY)).toEqual({});
  });

  it("tells a forecast of another day apart", () => {
    const later = planEntry({ ...weekRun, occurrenceId: null } as WeekPlanEntry, "2026-11-20");
    expect(isDragged(later, dragOf(card(forecast))!)).toBe(false);
    expect(dragOf(document.createElement("li"))).toBeNull();
  });
});

describe("todayRead: Heute's whole read as entries", () => {
  it("lists the items in the server's order, then the events on Berlin's clock", () => {
    const read = todayRead(
      aDayPlanner({
        date: TODAY,
        items: [plannerTodo, plannerRun],
        externalEvents: [
          { id: 9, title: "Zahnarzt", start: `${TODAY}T08:30:00Z`, end: `${TODAY}T09:00:00Z`, dayPosition: 1, done: false },
        ],
      }),
    );
    expect(read.entries.map(entryKey)).toEqual(["todo-7", "habit-20", `event-9-${TODAY}`]);
    // November: Berlin is UTC+1.
    expect(read.entries[2]).toMatchObject({ kind: "event", timeOfDay: "09:30", dayPosition: 1 });
    expect(read.monthChallenge).toBeNull();
  });
});

describe("withEventDone: a tick shown at once, in either read", () => {
  it("ticks Heute's event and leaves the others", () => {
    const today = todayRead(
      aDayPlanner({
        date: TODAY,
        externalEvents: [
          { id: 9, title: "Zahnarzt", start: `${TODAY}T09:00:00Z`, end: `${TODAY}T10:00:00Z`, dayPosition: null, done: false },
          { id: 4, title: "Essen", start: `${TODAY}T11:00:00Z`, end: `${TODAY}T12:00:00Z`, dayPosition: null, done: false },
        ],
      }),
    );
    const ticked = withEventDone(today, 9, true);
    expect(ticked.entries.map(({ status }) => status)).toEqual(["completed", "pending"]);
    expect(withEventDone(ticked, 9, false)).toEqual(today);
  });

  it("ticks the Plan's event on every day it stands", () => {
    const plan = planRead({
      startDate: TODAY,
      endDate: TOMORROW,
      today: TODAY,
      days: [
        { date: TODAY, entries: [{ ...weekEvent, status: "pending" } as WeekPlanEntry] },
        { date: TOMORROW, entries: [{ ...weekEvent, status: "pending" } as WeekPlanEntry, weekTodo] },
      ],
      overdue: [],
    });
    const ticked = withEventDone(plan, 9, true);
    expect(ticked.days.flatMap((day) => day.entries.map(({ status }) => status))).toEqual([
      "completed",
      "completed",
      "pending",
    ]);
    expect(withEventDone(ticked, 9, false)).toEqual(plan);
    expect(withEventDone(plan, 4, true)).toEqual(plan);
  });
});
