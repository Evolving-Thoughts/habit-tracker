import { describe, expect, it } from "vitest";
import {
  aHabit,
  aHistoryItem,
  aPlannedItem,
  aPlannerHabit,
  aPlannerTodo,
  aTodo,
  aWeekEventEntry,
  aWeekHabitEntry,
  aWeekTodoEntry,
} from "../test/builders";
import type { DayPlannerItem, DayPlannerTodoItem } from "../types/day-planner";
import type { HabitResponse } from "../types/habit";
import type { HistoryItem, HistoryPlannedItem } from "../types/history";
import type { TodoResponse } from "../types/todo";
import type { WeekPlanEntry, WeekPlanTodoEntry } from "../types/week-plan";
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
import { wireEntry, plannerEntry } from "./day-entry";

/* The cards read day entries; the tests start from the server's shapes. */
const plannerFactsOf = (
  item: DayPlannerItem,
  options?: Parameters<typeof plannerFacts>[1],
) => plannerFacts(plannerEntry(item), options);
const focusCardFactsOf = (item: DayPlannerItem, challengeLine: string | null) =>
  focusCardFacts(plannerEntry(item), challengeLine);
const stageFactsOf = (item: DayPlannerItem) => stageFacts(plannerEntry(item));
const planFactsOf = (entry: WeekPlanEntry) =>
  planFacts(wireEntry(entry, "2026-11-17"));

const CAMPAIGN = { id: 4, title: "Halbmarathon", color: "plum", icon: null };
const SPORT = { name: "Sport", mark: "var(--color-mark-pine)" };

/** The meta line as words, the way a reader meets it. */
function said({ line }: CardFacts): string[] {
  return line.map((fact) => {
    switch (fact.kind) {
      case "daily":
        return "Daily";
      case "cue":
        return `Wann: ${fact.text}`;
      case "challenge":
        return fact.line ? `Challenge: ${fact.line}` : "Challenge";
      case "category":
        return `Kategorie ${fact.name}`;
      case "campaign":
        return `Chip ${fact.campaign.title}`;
      case "postponed":
        return `Verschoben: ${fact.text}`;
      case "progress":
        return fact.text;
      case "joker":
        return fact.text;
      case "drop":
        return `Pfeil nach unten: ${fact.label}`;
      case "text":
        return fact.text;
    }
  });
}

/** A quest on Heute without a Soll, so the line says only what a case adds. */
const quest = (over: Partial<DayPlannerTodoItem> = {}) =>
  aPlannerTodo({ plannedDurationMinutes: null, ...over });
const run = aPlannerHabit;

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
      "a quest put off 3 times says so, and since when",
      quest({
        categoryName: "Sport",
        postponed: { count: 3, since: "2026-11-23", question: null },
      }),
      {},
      [
        "Kategorie Sport",
        "Verschoben: zum 3. Mal verschoben",
        "seit Mo., 23. Nov.",
      ],
    ],
    [
      "a quest put off twice says nothing yet",
      quest({ postponed: { count: 2, since: "2026-11-23", question: 3 } }),
      {},
      [],
    ],
    [
      "a done quest no longer says it was put off",
      quest({
        status: "completed",
        postponed: { count: 3, since: "2026-11-23", question: null },
      }),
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
    ["a timed run says no Termin", run({ timeOfDay: "07:00" }), {}, ["Daily"]],
    [
      "a skipped run says so before its series",
      run({
        status: "skipped",
        streak: { current: 3, best: 3, unit: "weeks" },
      }),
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
      quest({
        categoryName: "Sport",
        categoryColor: "pine",
        campaign: CAMPAIGN,
      }),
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
        focusCardFactsOf(
          run({ campaign: { ...CAMPAIGN, title: "Laufen" }, goal }),
          null,
        ),
      ),
    ).toEqual([
      "Daily",
      "Chip Laufen",
      "Halbmarathon: 9 von 24 bis 20.01.2027",
    ]);
    expect(said(focusCardFactsOf(quest({ timeOfDay: "10:00" }), null))).toEqual([
      "Termin",
    ]);
  });

  it("never names the chip's campaign twice", () => {
    expect(
      said(focusCardFactsOf(run({ campaign: CAMPAIGN, goal }), null)),
    ).toEqual(["Daily", "Chip Halbmarathon", "9 von 24 bis 20.01.2027"]);
  });

  it("leaves out a goal without a target", () => {
    expect(
      said(focusCardFactsOf(quest({ goal: { ...goal, target: null } }), null)),
    ).toEqual([]);
  });
});

describe("stageFacts (Fokus-Modus)", () => {
  it("says the Soll, the minutes so far and an appointment's range", () => {
    const facts = stageFactsOf(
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
        stageFactsOf(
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
  const todo = (over: Partial<WeekPlanTodoEntry> = {}) =>
    aWeekTodoEntry({ scheduledDate: "2026-11-20", ...over });
  const habit = aWeekHabitEntry;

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
      "a quest put off 3 times says since when only once",
      todo({
        isOverdue: true,
        postponed: { count: 3, since: "2026-11-23", question: null },
      }),
      ["Verschoben: zum 3. Mal verschoben", "seit Mo., 23. Nov."],
    ],
    [
      "a run leads with Daily, its mark and its series",
      habit({
        monthChallenge: true,
        streak: { current: 4, best: 4, unit: "runs" },
      }),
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
      aWeekEventEntry(),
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
  const item = aPlannedItem;

  it.each<[string, HistoryPlannedItem, string[]]>([
    [
      "an appointment in whole words",
      item({
        timeOfDay: "10:00",
        plannedDurationMinutes: 30,
        categoryName: "Sport",
      }),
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
    [
      "a quest put off 3 times",
      item({ postponed: { count: 3, since: "2026-11-23", question: null } }),
      ["Verschoben: zum 3. Mal verschoben", "seit Mo., 23. Nov."],
    ],
  ])("%s", (_, entry, expected) => {
    expect(said(historyFacts(entry))).toEqual(expected);
  });

  it("carries the Warum", () => {
    expect(historyFacts(item({ why: "Ruhe" })).why).toBe("Ruhe");
  });
});

describe("recordFacts (Kalender, what was done)", () => {
  const record = (over: Partial<HistoryItem> = {}) =>
    aHistoryItem({ date: "2026-11-28", scheduledDate: "2026-11-28", ...over });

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
  const todo = aTodo;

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
          inheritedWhy: {
            text: "Gesund",
            fromId: 4,
            fromTitle: "Halbmarathon",
          },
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
  const habit = (over: Partial<HabitResponse> = {}) =>
    aHabit({
      currentSchedule: {
        id: 1,
        effectiveFrom: "2026-11-01",
        schedule: {
          type: "fixed_weekdays",
          weekdays: ["monday", "wednesday"],
          missedOccurrencePolicy: "skip",
        },
      } as HabitResponse["currentSchedule"],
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
    // The week in ink, the series with its difficulty's mark.
    expect(facts.line[1]).toMatchObject({ ink: true });
    expect(facts.line[2]).toMatchObject({
      kind: "progress",
      mark: "adventure",
    });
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

describe("a Daily's progress on its cards", () => {
  type Progress = HabitResponse["streak"];
  const series = (over: Partial<Progress>): Progress => ({
    mode: "streak",
    difficulty: "adventure",
    current: 23,
    best: 30,
    unit: "runs",
    jokers: 0,
    held: null,
    level: null,
    raiseFrom: null,
    ...over,
  });
  /** Only the progress parts of Heute's, the Plan's and the Fokus-Modus' line. */
  const progressOf = (facts: CardFacts) =>
    facts.line
      .filter((fact) => fact.kind === "progress" || fact.kind === "joker")
      .map((fact) =>
        fact.kind === "progress" ? `[${fact.mark}] ${fact.text}` : fact.text,
      );
  const everyCard = (streak: Progress) => [
    progressOf(plannerFactsOf(run({ streak }))),
    progressOf(stageFactsOf(run({ streak }))),
    progressOf(planFactsOf(aWeekHabitEntry({ streak }))),
  ];

  it.each<[string, Partial<Progress>, string[]]>([
    [
      "Abenteuer: the series with its jokers",
      { jokers: 1 },
      ["[adventure] 23 in Folge", "1 Joker"],
    ],
    ["Abenteuer without a joker", {}, ["[adventure] 23 in Folge"]],
    [
      "Hardcore says so",
      { difficulty: "hardcore" },
      ["[hardcore] 23 in Folge · Hardcore"],
    ],
    [
      "Entspannt counts whole weeks",
      { difficulty: "relaxed", current: 6, unit: "weeks" },
      ["[relaxed] 6 Wochen in Folge"],
    ],
    [
      "the level",
      { mode: "level", current: 0, level: 72 },
      ["[level] Level 72"],
    ],
    [
      "the mode none shows no number",
      { mode: "none", current: 0, level: null },
      [],
    ],
    ["no running series says no zero", { current: 0 }, []],
  ])("%s on Heute, in the Fokus-Modus and the Plan", (_, over, expected) => {
    for (const shown of everyCard(series(over)))
      expect(shown).toEqual(expected);
  });

  it("an older answer without a mode is the series on Abenteuer", () => {
    expect(
      progressOf(
        plannerFactsOf(run({ streak: { current: 4, best: 4, unit: "runs" } })),
      ),
    ).toEqual(["[adventure] 4 in Folge"]);
  });

  it("the Dailies list adds the record, Hardcore's name and the level", () => {
    const daily = (streak: Progress) =>
      progressOf(
        dailyFacts(aHabit({ streak }), { category: null, status: null }),
      );
    expect(daily(series({ jokers: 2 }))).toEqual([
      "[adventure] 23 in Folge · Rekord 30",
      "2 Joker",
    ]);
    expect(daily(series({ difficulty: "hardcore" }))).toEqual([
      "[hardcore] 23 in Folge · Rekord 30 · Hardcore",
    ]);
    expect(
      daily(
        series({ difficulty: "relaxed", current: 6, best: 9, unit: "weeks" }),
      ),
    ).toEqual(["[relaxed] 6 Wochen in Folge · Rekord 9 Wochen"]);
    expect(daily(series({ mode: "level", level: 41 }))).toEqual([
      "[level] Level 41",
    ]);
    expect(daily(series({ mode: "none" }))).toEqual([]);
  });

  it("the Dailies list draws the Level's fall as a down arrow with its words", () => {
    const streak = series({
      mode: "level",
      level: 62,
      levelSteps: [
        { at: "2026-11-24", outcome: "missed", before: 76, after: 72 },
        { at: "2026-11-25", outcome: "missed", before: 72, after: 62 },
      ],
      missesInARow: 2,
    });
    const facts = dailyFacts(aHabit({ streak }), {
      category: null,
      status: null,
      today: "2026-11-25",
    });
    expect(facts.line).toContainEqual({
      kind: "drop",
      text: "14 seit gestern",
      label: "14 Punkte weniger seit gestern",
    });
    expect(said(facts)).toContain(
      "Pfeil nach unten: 14 Punkte weniger seit gestern",
    );
  });
});

describe("a Daily's cue on its cards", () => {
  const brushing = { kind: "habit" as const, habitId: 1, title: "Zähneputzen" };
  const words = { kind: "text" as const, text: "nach dem Frühstück" };

  it("stands right after Daily on Heute, its other days and the focus card", () => {
    expect(
      said(plannerFactsOf(run({ cue: brushing, plannedDurationMinutes: 10 }))),
    ).toEqual(["Daily", "Wann: nach Zähneputzen", "10 Min."]);
    expect(said(focusCardFactsOf(run({ cue: words }), null))).toEqual([
      "Daily",
      "Wann: nach dem Frühstück",
    ]);
    expect(said(plannerFactsOf(run()))).toEqual(["Daily"]);
  });

  it("stands right after Daily in the Plan, stored and forecast", () => {
    expect(said(planFactsOf(aWeekHabitEntry({ cue: brushing })))).toEqual([
      "Daily",
      "Wann: nach Zähneputzen",
    ]);
    expect(
      said(planFactsOf(aWeekHabitEntry({ occurrenceId: null, cue: words }))),
    ).toEqual(["Daily", "Wann: nach dem Frühstück"]);
  });

  it("leads where no Daily mark comes first: Kalender records, Fokus-Modus", () => {
    expect(
      said(
        historyFacts(
          aPlannedItem({ type: "habit", id: 3, habitId: 10, cue: brushing }),
        ),
      ),
    ).toEqual(["Daily", "Wann: nach Zähneputzen"]);
    expect(
      said(
        recordFacts(
          aHistoryItem({
            type: "habit",
            date: "2026-11-28",
            scheduledDate: "2026-11-28",
            cue: words,
            categoryName: "Sport",
          }),
          null,
        ),
      ),
    ).toEqual(["Wann: nach dem Frühstück", "Kategorie Sport"]);
    expect(
      said(stageFactsOf(run({ cue: brushing, plannedDurationMinutes: 10 }))),
    ).toEqual(["Wann: nach Zähneputzen", "Soll 10 Min."]);
  });

  it("leads the line on the Dailies page", () => {
    const facts = dailyFacts(
      aHabit({ cueHabitId: 1, cueHabit: { id: 1, title: "Zähneputzen" } }),
      { category: null, status: null },
    );
    expect(said(facts)).toEqual(["Wann: nach Zähneputzen", "Noch kein Zeitplan"]);
    expect(
      said(
        dailyFacts(aHabit({ cueText: "wenn ich heimkomme" }), {
          category: null,
          status: null,
        }),
      ),
    ).toEqual(["Wann: wenn ich heimkomme", "Noch kein Zeitplan"]);
  });
});
