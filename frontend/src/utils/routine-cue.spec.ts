import { describe, expect, it } from "vitest";
import {
  aHabit,
  aPlannerHabit,
  aPlannerTodo,
  aWeekHabitEntry,
} from "../test/builders";
import { plannerEntry, wireEntry } from "./day-entry";
import {
  CUE_TEXT_MAX,
  chainIndents,
  chainLinks,
  chooseWhen,
  cueChoices,
  cueHint,
  cueOfHabit,
  cueWords,
  emptyWhen,
  keptCueLines,
  nextInRoutine,
  seriesLinks,
  whenDraftOf,
  whenValues,
  type ChainRow,
} from "./routine-cue";

describe("the Wann? field", () => {
  it("opens on the segment of the value a Daily holds, none without one", () => {
    expect(whenDraftOf(aHabit({ timeOfDay: "07:00" }))).toMatchObject({
      choice: "time",
      timeOfDay: "07:00",
    });
    expect(whenDraftOf(aHabit({ cueHabitId: 3 }))).toMatchObject({
      choice: "habit",
      cueHabitId: 3,
    });
    expect(
      whenDraftOf(aHabit({ cueText: "nach dem Frühstück" })),
    ).toMatchObject({ choice: "text", cueText: "nach dem Frühstück" });
    expect(whenDraftOf(aHabit())).toEqual(emptyWhen());
  });

  it("keeps the other values on a switch, sends only the chosen one, and empties all on the chosen segment again", () => {
    const timed = whenDraftOf(aHabit({ timeOfDay: "07:00" }));
    const words = chooseWhen(timed, "text");
    expect(words).toEqual({ ...timed, choice: "text" });
    const written = { ...words, cueText: "nach dem Frühstück" };
    expect(whenValues(written)).toEqual({
      timeOfDay: null,
      cueHabitId: null,
      cueText: "nach dem Frühstück",
    });
    // Switching back finds the time again, and only it is sent.
    const back = chooseWhen(written, "time");
    expect(back).toMatchObject({
      timeOfDay: "07:00",
      cueText: "nach dem Frühstück",
    });
    expect(whenValues(back)).toEqual({
      timeOfDay: "07:00",
      cueHabitId: null,
      cueText: null,
    });
    expect(chooseWhen(back, "time")).toEqual(emptyWhen());
  });

  it("sends one value at most and null for the others", () => {
    expect(
      whenValues({ ...emptyWhen(), choice: "habit", cueHabitId: 4 }),
    ).toEqual({ timeOfDay: null, cueHabitId: 4, cueText: null });
    expect(
      whenValues({ ...emptyWhen(), choice: "text", cueText: "  nach X  " }),
    ).toEqual({ timeOfDay: null, cueHabitId: null, cueText: "nach X" });
    // A chosen segment without a value is no "Wann?".
    expect(
      whenValues({ ...emptyWhen(), choice: "text", cueText: " " }),
    ).toEqual({ timeOfDay: null, cueHabitId: null, cueText: null });
    expect(() =>
      whenValues({ ...emptyWhen(), choice: "text", cueText: "x".repeat(81) }),
    ).toThrow("höchstens 80 Zeichen");
  });
});

describe("cueChoices", () => {
  const habits = [
    aHabit({ id: 1, title: "Zähneputzen" }),
    aHabit({ id: 2, title: "Dehnen", cueHabitId: 1 }),
    aHabit({ id: 3, title: "Tagesplan", cueHabitId: 2 }),
    aHabit({ id: 4, title: "Lesen" }),
    aHabit({ id: 5, title: "Pausiert", isActive: false }),
  ];

  it("leaves out the Daily itself and every Daily hanging behind it", () => {
    expect(cueChoices(habits, 1).map((habit) => habit.title)).toEqual([
      "Lesen",
    ]);
    expect(cueChoices(habits, 2).map((habit) => habit.title)).toEqual([
      "Zähneputzen",
      "Lesen",
    ]);
  });

  it("offers every active Daily to a new one, and a paused one only while chosen", () => {
    expect(cueChoices(habits, null)).toHaveLength(4);
    expect(cueChoices(habits, null, 5).map((habit) => habit.id)).toContain(5);
  });
});

describe("words", () => {
  it("says a habit cue with 'nach' and own words as they are", () => {
    expect(cueWords({ kind: "habit", habitId: 1, title: "Zähneputzen" })).toBe(
      "nach Zähneputzen",
    );
    expect(cueWords({ kind: "text", text: "wenn ich heimkomme" })).toBe(
      "wenn ich heimkomme",
    );
    expect(
      cueOfHabit(aHabit({ cueHabit: { id: 1, title: "Zähneputzen" } })),
    ).toEqual({ kind: "habit", habitId: 1, title: "Zähneputzen" });
    expect(cueOfHabit(aHabit({ cueText: "nach X" }))).toEqual({
      kind: "text",
      text: "nach X",
    });
    expect(cueOfHabit(aHabit())).toBeNull();
  });

  it("hints where the Daily will stand", () => {
    expect(cueHint("Dehnen", "Zähneputzen")).toBe(
      "In Heute steht „Dehnen“ direkt dahinter. An Tagen ohne „Zähneputzen“ steht es am Ende.",
    );
    expect(cueHint(" ", "Zähneputzen")).toMatch(/^In Heute steht es direkt/);
  });

  it("names at most three followers on deleting, then how many more", () => {
    const followers = ["Dehnen", "Tagesplan", "Wasser", "Lesen", "Yoga"].map(
      (title, id) => ({ id, title }),
    );
    expect(keptCueLines("Zähneputzen", followers.slice(0, 1))).toEqual([
      "„Dehnen“ behält „nach Zähneputzen“ als eigene Worte.",
    ]);
    expect(keptCueLines("Zähneputzen", followers)).toEqual([
      "„Dehnen“ behält „nach Zähneputzen“ als eigene Worte.",
      "„Tagesplan“ behält „nach Zähneputzen“ als eigene Worte.",
      "„Wasser“ behält „nach Zähneputzen“ als eigene Worte.",
      "und 2 weitere.",
    ]);
    expect(keptCueLines("Zähneputzen", [])).toEqual([]);
  });

  it("names the words the server keeps: cut to 80 characters with an ellipsis", () => {
    // backend/src/habits/cue.ts keptCueText: the same cut.
    const long = `${"Morgenroutine mit ".repeat(4)}Kaffee und Zeitung`;
    const [line] = keptCueLines(` ${long} `, [{ id: 1, title: "Dehnen" }]);
    const kept = `nach ${long}`.slice(0, CUE_TEXT_MAX - 1).trimEnd() + "…";
    expect(kept).toHaveLength(CUE_TEXT_MAX);
    expect(line).toBe(`„Dehnen“ behält „${kept}“ als eigene Worte.`);
    expect(keptCueLines(" Zähneputzen ", [{ id: 1, title: "Dehnen" }])).toEqual([
      "„Dehnen“ behält „nach Zähneputzen“ als eigene Worte.",
    ]);
  });
});

describe("chainLinks", () => {
  const run = (habitId: number, cueHabitId?: number): ChainRow => ({
    habitId,
    cue:
      cueHabitId === undefined
        ? null
        : { kind: "habit", habitId: cueHabitId, title: "x" },
  });

  it("links a run right after its cue's run, along a chain", () => {
    expect(chainLinks([run(1), run(2, 1), run(3, 2)])).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("links a second follower of the same cue after the first", () => {
    expect(chainLinks([run(1), run(2, 1), run(3, 2), run(4, 1)])).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it("does not link a follower whose cue is not right before it", () => {
    expect(chainLinks([run(1), null, run(2, 1)])).toEqual([
      false,
      false,
      false,
    ]);
    expect(chainLinks([run(2, 1), run(1)])).toEqual([false, false]);
    expect(
      chainLinks([
        run(1),
        { habitId: 2, cue: { kind: "text", text: "nach dem Frühstück" } },
      ]),
    ).toEqual([false, false]);
  });
});

describe("seriesLinks", () => {
  const step = (todoId: number, parentId: number | null = null) => ({
    todoId,
    parentId,
  });

  it("links the steps right after their quest, and deeper steps under them", () => {
    expect(seriesLinks([step(1), step(2, 1), step(3, 1), step(4, 2)])).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it("links nothing apart from its quest, before it, or without it", () => {
    expect(seriesLinks([step(1), null, step(2, 1)])).toEqual([false, false, false]);
    expect(seriesLinks([step(2, 1), step(1)])).toEqual([false, false]);
    expect(seriesLinks([step(2, 1), step(3, 1)])).toEqual([false, false]);
  });
});

describe("chainIndents: the chain line of a day's rows", () => {
  const brushing = { kind: "habit" as const, habitId: 1, title: "Zähneputzen" };
  const teeth = plannerEntry(
    aPlannerHabit({ occurrenceId: 11, habitId: 1, title: "Zähneputzen" }),
  );
  const stretch = plannerEntry(
    aPlannerHabit({ occurrenceId: 12, habitId: 2, cue: brushing }),
  );
  const plan = plannerEntry(
    aPlannerHabit({
      occurrenceId: 13,
      habitId: 3,
      cue: { kind: "habit", habitId: 2, title: "Dehnen" },
    }),
  );
  const chapter = plannerEntry(aPlannerTodo({ todoId: 1 }));
  const untimed = () => false;

  it("hangs a run right after its cue's run, along its chain, under the ring", () => {
    const indents = chainIndents([teeth, stretch, plan, chapter], untimed);
    expect(indents.get(stretch)).toBe("ring");
    expect(indents.get(plan)).toBe("ring");
    expect(indents.has(teeth)).toBe(false);
    expect(indents.has(chapter)).toBe(false);
  });

  it("indents after the time column under a timed cue, and not apart from it", () => {
    expect(
      chainIndents([chapter, teeth, stretch], (row) => row === teeth).get(
        stretch,
      ),
    ).toBe("time");
    expect(chainIndents([teeth, chapter, stretch], untimed).size).toBe(0);
  });

  it("hangs the steps of a Questreihe under their quest, after its time column too", () => {
    const move = plannerEntry(aPlannerTodo({ todoId: 5, title: "Umzug" }));
    const boxes = plannerEntry(aPlannerTodo({ todoId: 6, parentId: 5 }));
    const clean = plannerEntry(aPlannerTodo({ todoId: 7, parentId: 5 }));
    const indents = chainIndents([move, boxes, clean, chapter], untimed);
    expect(indents.get(boxes)).toBe("ring");
    expect(indents.get(clean)).toBe("ring");
    expect(indents.has(move)).toBe(false);
    expect(indents.has(chapter)).toBe(false);
    expect(chainIndents([move, boxes], (row) => row === move).get(boxes)).toBe(
      "time",
    );
    expect(chainIndents([move, chapter, boxes], untimed).size).toBe(0);
  });

  it("reads a forecast run like a stored one, as on a later day", () => {
    const forecast = (habitId: number, cue: typeof brushing | null) =>
      wireEntry(
        aWeekHabitEntry({ habitId, occurrenceId: null, cue }),
        "2026-10-03",
      );
    const first = forecast(1, null);
    const second = forecast(2, brushing);
    expect(chainIndents([first, second], untimed).get(second)).toBe("ring");
  });
});

describe("nextInRoutine", () => {
  const cue = { kind: "habit" as const, habitId: 10, title: "Zähneputzen" };

  it("finds the first open follower due today in the order of the day", () => {
    const [cueRun, quest, first, second] = [
      aPlannerHabit({ habitId: 10 }),
      aPlannerTodo(),
      aPlannerHabit({ occurrenceId: 2, habitId: 2, cue }),
      aPlannerHabit({ occurrenceId: 3, habitId: 3, cue }),
    ].map(plannerEntry);
    expect(nextInRoutine([cueRun, quest, first, second], 10)).toBe(first);
  });

  it("passes over done, carried-over and other runs", () => {
    expect(
      nextInRoutine(
        [
          aPlannerHabit({ habitId: 2, cue, status: "completed" }),
          aPlannerHabit({ habitId: 3, cue, isOverdue: true }),
          aPlannerHabit({ habitId: 4, cue: { kind: "text", text: "nach X" } }),
        ].map(plannerEntry),
        10,
      ),
    ).toBeNull();
  });
});
