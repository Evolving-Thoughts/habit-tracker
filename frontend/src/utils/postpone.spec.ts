import { describe, expect, it } from "vitest";
import { aPlannerHabit, aPlannerTodo } from "../test/builders";
import type { DayPlannerTodoItem } from "../types/day-planner";
import { plannerEntry } from "./day-entry";
import { batchLine, movingLine, postponePlan, stayingLines } from "./postpone";

const todo = (todoId: number, overrides: Partial<DayPlannerTodoItem> = {}) =>
  plannerEntry(aPlannerTodo({ todoId, title: `Quest ${todoId}`, ...overrides }));
const run = (occurrenceId: number, moveUntil: string | null) =>
  plannerEntry(
    aPlannerHabit({ occurrenceId, title: `Daily ${occurrenceId}`, moveUntil }),
  );
const none = () => false;

describe("Auf morgen: what moves and what stays", () => {
  it("moves quests, appointments and runs whose window reaches tomorrow", () => {
    const plan = postponePlan(
      [todo(1), todo(2, { timeOfDay: "14:00" }), run(3, "2026-10-04"), run(4, "2026-10-02"), run(5, null)],
      "2026-10-03",
      none,
    );
    expect(plan.moving.map(({ title }) => title)).toEqual(["Quest 1", "Quest 2", "Daily 3"]);
    expect(plan.staying.map(({ item, reason }) => [item.title, reason])).toEqual([
      ["Daily 4", "window"],
      ["Daily 5", "window"],
    ]);
  });

  it("keeps what is done or whose stopwatch runs", () => {
    const plan = postponePlan(
      [todo(1, { status: "completed" }), todo(2)],
      "2026-10-03",
      (item) => item.kind === "quest" && item.todoId === 2,
    );
    expect(plan.moving).toEqual([]);
    expect(stayingLines(plan.staying)).toEqual([
      "„Quest 2“ bleibt: Die Stoppuhr läuft noch.",
    ]);
  });

  it("says it in sentences", () => {
    expect(
      stayingLines([
        { item: run(1, null), reason: "window" },
        { item: run(2, null), reason: "window" },
        { item: run(3, null), reason: "window" },
      ]),
    ).toEqual(["„Daily 1“, „Daily 2“ und „Daily 3“ bleiben: Ihr Zeitraum endet heute."]);
    expect(movingLine([todo(1)])).toBe(
      "1 offener Eintrag wandert auf morgen und reiht sich dort hinten ein.",
    );
    expect(movingLine([todo(1), todo(2, { timeOfDay: "09:00" })])).toBe(
      "2 offene Einträge wandern auf morgen und reihen sich dort hinten ein. Termine behalten ihre Uhrzeit.",
    );
  });
});

describe("batchLine", () => {
  it("says how many moved, and how far a stopped batch got", () => {
    expect(batchLine({ total: 3, done: 3, stopped: false }, "morgen")).toBe(
      "3 Einträge stehen jetzt bei morgen.",
    );
    expect(batchLine({ total: 1, done: 1, stopped: false }, "morgen")).toBe(
      "1 Eintrag steht jetzt bei morgen.",
    );
    expect(batchLine({ total: 3, done: 1, stopped: true }, "heute")).toBe(
      "1 von 3 Einträgen steht jetzt bei heute.",
    );
    expect(batchLine({ total: 3, done: 2, stopped: true }, "heute")).toBe(
      "2 von 3 Einträgen stehen jetzt bei heute.",
    );
  });
});
