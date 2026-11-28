import { describe, expect, it } from "vitest";
import type {
  DayPlannerHabitItem,
  DayPlannerItem,
  DayPlannerTodoItem,
} from "../types/day-planner";
import {
  HABIT_FIELDS,
  PLANNED_FIELDS,
  PLANNER_HABIT_FIELDS,
  PLANNER_TODO_FIELDS,
  TODO_FIELDS,
  WEEK_ENTRY_FIELDS,
  WEEK_HABIT_FIELDS,
} from "../types/fixtures";
import type { HabitResponse } from "../types/habit";
import type { HistoryItem, HistoryPlannedItem } from "../types/history";
import type { TodoResponse } from "../types/todo";
import type { WeekPlanEntry } from "../types/week-plan";
import {
  dailyFacts,
  focusCardFacts,
  historyFacts,
  planFacts,
  plannerFacts,
  questFacts,
  recordFacts,
  stageFacts,
  upcomingSchedule,
  type CardFacts,
} from "./card-facts";
import { planEntry, plannerEntry } from "./day-entry";

/* The cards read day entries; the tests start from the server's shapes. */
const plannerFactsOf = (
  item: DayPlannerItem,
  options?: Parameters<typeof plannerFacts>[1],
) => plannerFacts(plannerEntry(item), options);
const planFactsOf = (entry: WeekPlanEntry) =>
  planFacts(planEntry(entry, "2026-11-17"));

const CAMPAIGN = { id: 4, title: "Halbmarathon", color: "plum", icon: null };
const SPORT = { name: "Sport", mark: "var(--color-mark-pine)" };

/** The meta line as words, the way a reader meets it. */
function said({ line }: CardFacts): string[] {
  return line.map((fact) => {
    switch (fact.kind) {
      case "daily":
        return "Daily";
      case "challenge":
        return fact.line ? `Challenge: ${fact.line}` : "Challenge";
      case "category":
        return `Kategorie ${fact.name}`;
      case "campaign":
        return `Chip ${fact.campaign.title}`;
      case "text":
        return fact.text;
    }
  });
}

function quest(over: Partial<DayPlannerTodoItem> = {}): DayPlannerTodoItem {
  return {
    ...PLANNER_TODO_FIELDS,
    type: "todo",
    todoId: 1,
    title: "Steuer",
    status: "pending",
    scheduledDate: "2026-11-28",
    completedAt: null,
    plannedDurationMinutes: null,
    isOverdue: false,
    timerEligible: true,
    ...over,
  };
}

function run(over: Partial<DayPlannerHabitItem> = {}): DayPlannerHabitItem {
  return {
    ...PLANNER_HABIT_FIELDS,
    type: "habit",
    occurrenceId: 20,
    habitId: 10,
    title: "Joggen",
    status: "pending",
    scheduledDate: "2026-11-28",
    plannedDurationMinutes: null,
    moveUntil: null,
    scheduleType: "interval",
    isOverdue: false,
    timerEligible: true,
    ...over,
  };
}

describe("plannerFacts (Heute)", () => {
  it.each<[string, DayPlannerItem, { timeShown?: boolean }, string[]]>([
    ["a quest says nothing it has not", quest(), {}, []],
    [
      "a quest names its category, Soll and campaign",
      quest({
        categoryName: "Sport",
        plannedDurationMinutes: 30,
        campaign: CAMPAIGN,
      }),
      {},
      ["Kategorie Sport", "30 Min.", "Chip Halbmarathon"],
    ],
    [
      "a campaign's own quest wears no chip",
      quest({ todoId: 4, campaign: CAMPAIGN }),
      {},
      [],
    ],
    [
      "an appointment says Termin without a time column",
      quest({ timeOfDay: "10:00" }),
      {},
      ["Termin"],
    ],
    [
      "an appointment leaves Termin to its time column",
      quest({ timeOfDay: "10:00" }),
      { timeShown: true },
      [],
    ],
    [
      "a run leads with Daily and its series",
      run({ streak: { current: 12, best: 21, unit: "runs" } }),
      {},
      ["Daily", "12 in Folge"],
    ],
    [
      "a run without a series says no zero",
      run({ streak: { current: 0, best: 21, unit: "runs" } }),
      {},
      ["Daily"],
    ],
    [
      "a timed run says no Termin",
      run({ timeOfDay: "07:00" }),
      {},
      ["Daily"],
    ],
    [
      "a skipped run says so before its series",
      run({ status: "skipped", streak: { current: 3, best: 3, unit: "weeks" } }),
      {},
      ["Daily", "Übersprungen", "3 Wochen in Folge"],
    ],
    [
      "the challenge's run wears its mark",
      run({ monthChallenge: true }),
      {},
      ["Daily", "Challenge"],
    ],
  ])("%s", (_, item, options, expected) => {
    expect(said(plannerFactsOf(item, options))).toEqual(expected);
  });

  it.each<[string, number | null, number, string[]]>([
    ["a Soll alone", 30, 0, ["30 Min."]],
    ["a Soll with worked minutes", 60, 45, ["45/60 Min."]],
    ["worked minutes without a Soll", null, 20, ["20 Min. gearbeitet"]],
    ["neither", null, 0, []],
  ])("minutes: %s", (_, planned, worked, expected) => {
    const facts = plannerFactsOf(
      quest({ plannedDurationMinutes: planned, workedMinutes: worked }),
    );
    expect(said(facts)).toEqual(expected);
  });

  it("says where today's challenge run stands in words", () => {
    const facts = plannerFactsOf(run(), {
      challengeLine: "Monats-Challenge · Tag 2 · noch 4",
    });
    expect(said(facts)).toEqual([
      "Daily",
      "Challenge: Monats-Challenge · Tag 2 · noch 4",
    ]);
  });

  it("gives the category its mark and the campaign its colour", () => {
    const facts = plannerFactsOf(
      quest({ categoryName: "Sport", categoryColor: "pine", campaign: CAMPAIGN }),
    );
    expect(facts.line[0]).toEqual({
      kind: "category",
      name: "Sport",
      mark: "var(--color-mark-pine)",
    });
    expect(facts.mark).toBe("var(--color-mark-plum)");
    // Its own quest still wears the stripe.
    expect(plannerFactsOf(quest({ todoId: 4, campaign: CAMPAIGN })).mark).toBe(
      "var(--color-mark-plum)",
    );
  });

  it.each<[string, DayPlannerItem, string | null]>([
    ["an open quest", quest({ why: "Ruhe" }), "Ruhe"],
    ["a done quest", quest({ why: "Ruhe", status: "completed" }), null],
    ["a skipped run", run({ why: "Kraft", status: "skipped" }), null],
  ])("Warum: %s", (_, item, why) => {
    expect(plannerFactsOf(item).why).toBe(why);
  });
});

describe("focusCardFacts (Heute's focus card)", () => {
  const goal = {
    title: "Halbmarathon",
    completed: 9,
    target: 24,
    periodEnd: "2027-01-20",
  };

  it("names an appointment Termin and a daily's goal after the chip", () => {
    expect(
      said(
        focusCardFacts(
          run({ campaign: { ...CAMPAIGN, title: "Laufen" }, goal }),
          null,
        ),
      ),
    ).toEqual(["Daily", "Chip Laufen", "Halbmarathon: 9 von 24 bis 20.01.2027"]);
    expect(said(focusCardFacts(quest({ timeOfDay: "10:00" }), null))).toEqual([
      "Termin",
    ]);
  });

  it("never names the chip's campaign twice", () => {
    expect(said(focusCardFacts(run({ campaign: CAMPAIGN, goal }), null))).toEqual(
      ["Daily", "Chip Halbmarathon", "9 von 24 bis 20.01.2027"],
    );
  });

  it("leaves out a goal without a target", () => {
    expect(
      said(focusCardFacts(quest({ goal: { ...goal, target: null } }), null)),
    ).toEqual([]);
  });
});

describe("stageFacts (Fokus-Modus)", () => {
  it("says the Soll, the minutes so far and an appointment's range", () => {
    const facts = stageFacts(
      quest({
        timeOfDay: "10:00",
        plannedDurationMinutes: 90,
        workedMinutes: 20,
        campaign: CAMPAIGN,
        todoId: 4,
      }),
    );
    expect(said(facts)).toEqual([
      "Soll 1 Std. 30 Min.",
      "heute schon 20 Min.",
      "Termin 10:00–11:30",
    ]);
    // No stripe there: even a campaign's own quest is named.
    expect(facts.campaign).toEqual(CAMPAIGN);
  });

  it("gives a run its mark and series, never Daily", () => {
    expect(
      said(
        stageFacts(
          run({
            monthChallenge: true,
            streak: { current: 4, best: 4, unit: "runs" },
          }),
        ),
      ),
    ).toEqual(["Challenge", "4 in Folge"]);
  });
});

describe("planFacts (Plan)", () => {
  const todo = (over: Partial<WeekPlanEntry> = {}) =>
    ({
      ...WEEK_ENTRY_FIELDS,
      type: "todo",
      todoId: 1,
      title: "Steuer",
      status: "pending",
      scheduledDate: "2026-11-20",
      ...over,
    }) as WeekPlanEntry;
  const habit = (over: Partial<WeekPlanEntry> = {}) =>
    ({
      ...WEEK_ENTRY_FIELDS,
      ...WEEK_HABIT_FIELDS,
      type: "habit",
      habitId: 10,
      occurrenceId: 20,
      title: "Joggen",
      status: "pending",
      ...over,
    }) as WeekPlanEntry;

  it.each<[string, WeekPlanEntry, string[]]>([
    [
      "a quest names its time and Soll",
      todo({ timeOfDay: "10:00:00", plannedDurationMinutes: 30 }),
      ["10:00", "30 Min."],
    ],
    [
      "a quest left behind says since when",
      todo({ isOverdue: true }),
      ["seit 20. Nov."],
    ],
    [
      "a run leads with Daily, its mark and its series",
      habit({ monthChallenge: true, streak: { current: 4, best: 4, unit: "runs" } }),
      ["Daily", "Challenge", "4 in Folge"],
    ],
    [
      "a skipped run says so",
      habit({ status: "skipped" }),
      ["Daily", "Übersprungen"],
    ],
    [
      "a forecast run is a run like any other",
      habit({ occurrenceId: null }),
      ["Daily"],
    ],
    [
      "a Google event names its calendar",
      {
        ...WEEK_ENTRY_FIELDS,
        type: "event",
        eventId: 3,
        title: "Arzt",
        status: "pending",
        start: "",
        end: "",
      },
      ["Google Kalender"],
    ],
  ])("%s", (_, entry, expected) => {
    expect(said(planFactsOf(entry))).toEqual(expected);
  });

  it("keeps the chip off the line, and off a campaign's own quest", () => {
    const facts = planFactsOf(todo({ campaign: CAMPAIGN }));
    expect(said(facts)).toEqual([]);
    expect(facts.campaign).toEqual(CAMPAIGN);
    expect(facts.mark).toBe("var(--color-mark-plum)");
    expect(planFactsOf(todo({ todoId: 4, campaign: CAMPAIGN })).campaign).toBe(
      null,
    );
  });
});

describe("historyFacts (Kalender)", () => {
  const item = (over: Partial<HistoryPlannedItem> = {}): HistoryPlannedItem => ({
    ...PLANNED_FIELDS,
    key: "todo-1",
    type: "todo",
    id: 1,
    habitId: null,
    title: "Steuer",
    date: "2026-11-28",
    scheduledDate: "2026-11-28",
    isOverdue: false,
    plannedDurationMinutes: null,
    ...over,
  });

  it.each<[string, HistoryPlannedItem, string[]]>([
    [
      "an appointment in whole words",
      item({ timeOfDay: "10:00", plannedDurationMinutes: 30, categoryName: "Sport" }),
      ["Kategorie Sport", "Termin um 10:00 Uhr", "30 Min. geplant"],
    ],
    [
      "a quest still open from an earlier day",
      item({ isOverdue: true, scheduledDate: "2026-11-20" }),
      ["noch offen seit 20. Nov."],
    ],
    [
      "a forecast run",
      item({ type: "habit", id: null, habitId: 10, timeOfDay: "07:00" }),
      ["Daily", "voraussichtlich"],
    ],
    [
      "a quest of a campaign",
      item({ campaign: CAMPAIGN }),
      ["Chip Halbmarathon"],
    ],
    ["a campaign's own quest", item({ id: 4, campaign: CAMPAIGN }), []],
  ])("%s", (_, entry, expected) => {
    expect(said(historyFacts(entry))).toEqual(expected);
  });

  it("carries the Warum", () => {
    expect(historyFacts(item({ why: "Ruhe" })).why).toBe("Ruhe");
  });
});

describe("recordFacts (Kalender, what was done)", () => {
  const record = (over: Partial<HistoryItem> = {}): HistoryItem => ({
    type: "todo",
    id: 1,
    habitId: null,
    title: "Steuer",
    categoryName: null,
    categoryColor: null,
    why: null,
    campaign: null,
    status: "completed",
    date: "2026-11-28",
    scheduledDate: "2026-11-28",
    resolvedAt: "2026-11-28T17:30:00Z",
    plannedDurationMinutes: null,
    timeOfDay: null,
    deleted: false,
    ...over,
  });

  it.each<[string, HistoryItem, string | null, string[]]>([
    [
      "a quest done at a time, with its Soll and category",
      record({ plannedDurationMinutes: 30, categoryName: "Sport" }),
      "18:30",
      ["Kategorie Sport", "Erledigt um 18:30", "30 Min. geplant"],
    ],
    [
      "a quest from the Questlog, without a time",
      record({ scheduledDate: null }),
      null,
      ["Aus dem Questlog"],
    ],
    [
      "a run skipped, planned for an earlier day, deleted since",
      record({
        type: "habit",
        status: "skipped",
        scheduledDate: "2026-11-20",
        deleted: true,
      }),
      null,
      ["Übersprungen", "Geplant für 20. Nov.", "Gelöscht"],
    ],
    [
      "a quest of a campaign",
      record({ campaign: CAMPAIGN }),
      null,
      ["Chip Halbmarathon"],
    ],
    ["a campaign's own quest", record({ id: 4, campaign: CAMPAIGN }), null, []],
  ])("%s", (_, item, time, expected) => {
    expect(said(recordFacts(item, time))).toEqual(expected);
  });
});

describe("questFacts (Questlog, a campaign's tree)", () => {
  const todo = (over: Partial<TodoResponse> = {}): TodoResponse => ({
    ...TODO_FIELDS,
    id: 1,
    title: "Steuer",
    parentId: null,
    completed: false,
    completedAt: null,
    scheduledDate: null,
    timeOfDay: null,
    plannedDurationMinutes: null,
    timerEligible: true,
    ...over,
  });

  it.each<[string, TodoResponse, string[]]>([
    [
      "a quest with category, Soll and campaign",
      todo({ plannedDurationMinutes: 30, campaign: CAMPAIGN }),
      ["Kategorie Sport", "30 Min.", "Chip Halbmarathon"],
    ],
    [
      "a campaign's own quest",
      todo({ id: 4, campaign: CAMPAIGN }),
      ["Kategorie Sport"],
    ],
  ])("Questlog: %s", (_, entry, expected) => {
    expect(said(questFacts(entry, SPORT))).toEqual(expected);
  });

  it("shows the Warum it inherits, its own first", () => {
    const inherited = { text: "Gesund", fromId: 4, fromTitle: "Halbmarathon" };
    expect(questFacts(todo({ inheritedWhy: inherited }), null).why).toBe(
      "Gesund",
    );
    expect(
      questFacts(todo({ why: "Eigenes", inheritedWhy: inherited }), null).why,
    ).toBe("Eigenes");
  });

  it("names day, period and daily goal in a campaign's tree, without a chip", () => {
    const facts = questFacts(
      {
        ...todo({
          plannedDurationMinutes: 30,
          scheduledDate: "2026-12-07",
          timeOfDay: "10:00",
          periodStart: "2026-12-01",
          periodEnd: "2026-12-31",
          campaign: CAMPAIGN,
          inheritedWhy: { text: "Gesund", fromId: 4, fromTitle: "Halbmarathon" },
        }),
        habitGoal: {
          habitId: 10,
          habitTitle: "Joggen",
          completed: 20,
          target: 20,
          reached: true,
        },
      },
      null,
      { tree: true },
    );
    expect(said(facts)).toEqual([
      "30 Min.",
      "07.12., 10:00 Uhr",
      "01.12.–31.12.",
      "Joggen 20/20, erreicht",
    ]);
    expect(facts.campaign).toBe(null);
    // The inherited Warum stands right above it in the tree.
    expect(facts.why).toBe(null);
  });
});

describe("dailyFacts (Dailies)", () => {
  const habit = (over: Partial<HabitResponse> = {}): HabitResponse => ({
    ...HABIT_FIELDS,
    id: 10,
    title: "Joggen",
    isActive: true,
    plannedDurationMinutes: null,
    timerOccurrenceId: null,
    timerDurationMinutes: null,
    currentSchedule: {
      id: 1,
      effectiveFrom: "2026-11-01",
      schedule: {
        type: "fixed_weekdays",
        weekdays: ["monday", "wednesday"],
        missedOccurrencePolicy: "skip",
      },
    } as HabitResponse["currentSchedule"],
    upcomingSchedule: null,
    ...over,
  });

  it("says its week, series, category, schedule, time, Soll and campaign", () => {
    const facts = dailyFacts(
      habit({
        monthChallenge: true,
        streak: { current: 12, best: 21, unit: "runs" },
        timeOfDay: "07:00:00",
        plannedDurationMinutes: 20,
        campaign: CAMPAIGN,
      }),
      { category: SPORT, status: "heute fällig" },
    );
    expect(said(facts)).toEqual([
      "Challenge",
      "heute fällig",
      "12 in Folge · Rekord 21",
      "Kategorie Sport",
      "Mo, Mi",
      "07:00 Uhr",
      "20 Min.",
      "Chip Halbmarathon",
    ]);
    // The week in ink, the series whole.
    expect(facts.line[1]).toMatchObject({ ink: true });
    expect(facts.line[2]).toMatchObject({ whole: true });
  });

  it("says from when a later schedule starts, and when none is set", () => {
    const later = habit({
      currentSchedule: null,
      upcomingSchedule: {
        id: 2,
        effectiveFrom: "2026-12-07",
        schedule: { type: "weekly_target", weeklyTarget: 3 },
      } as HabitResponse["upcomingSchedule"],
    });
    expect(said(dailyFacts(later, { category: null, status: null }))).toEqual([
      "Ab 07.12.: 3× pro Woche",
    ]);
    expect(upcomingSchedule(later)).toBe("Ab 07.12.: 3× pro Woche");
    expect(
      said(
        dailyFacts(habit({ currentSchedule: null }), {
          category: null,
          status: null,
        }),
      ),
    ).toEqual(["Noch kein Zeitplan"]);
  });

  it("shows the Warum it inherits", () => {
    const facts = dailyFacts(
      habit({
        inheritedWhy: { text: "Gesund", fromId: 4, fromTitle: "Halbmarathon" },
      }),
      { category: null, status: null },
    );
    expect(facts.why).toBe("Gesund");
  });
});
