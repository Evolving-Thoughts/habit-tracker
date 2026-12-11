import { describe, expect, it } from "vitest";
import { aDayPlanner, aPlannerHabit, aPlannerTodo } from "../test/builders";
import type { TimerResponse } from "../types/timer";
import { todayRead } from "./day-entry";
import { WIDGET_ROW_LIMIT, widgetCopy } from "./widget-copy";

const NO_TIMER: TimerResponse = { serverNow: "2026-10-02T06:00:00Z", timer: null };
const EIGHT = 8 * 60;

describe("widgetCopy", () => {
  it("hands over the open day in Heute's order, then what is done", () => {
    const read = todayRead(
      aDayPlanner({
        items: [
          aPlannerTodo({ todoId: 1, title: "Steuer", status: "completed" }),
          aPlannerHabit({ occurrenceId: 20, title: "Laufen", timeOfDay: "07:30" }),
          aPlannerTodo({ todoId: 2, title: "Einkaufen" }),
          aPlannerHabit({ occurrenceId: 21, title: "Lesen", status: "skipped" }),
        ],
        externalEvents: [
          {
            id: 5,
            title: "Zahnarzt",
            start: "2026-10-02T08:00:00Z",
            end: "2026-10-02T09:00:00Z",
            dayPosition: null,
            done: false,
          },
        ],
      }),
    );
    const copy = widgetCopy("anna", read, NO_TIMER, 1000, EIGHT);
    expect(copy).toMatchObject({ account: "anna", date: "2026-10-02", takenAt: 1000 });
    expect(copy.rows).toEqual([
      { key: "quest:2", title: "Einkaufen", time: null, done: false },
      { key: "run:20", title: "Laufen", time: "07:30", done: false },
      { key: "quest:1", title: "Steuer", time: null, done: true },
    ]);
    expect(copy.stopwatch).toBeNull();
  });

  it("puts the quest the stopwatch is on first, a carried-over one too", () => {
    const read = todayRead(
      aDayPlanner({
        items: [
          aPlannerTodo({ todoId: 1, title: "Heute" }),
          aPlannerTodo({ todoId: 9, title: "Von gestern", isOverdue: true }),
          aPlannerTodo({ todoId: 8, title: "Liegt noch", isOverdue: true }),
        ],
      }),
    );
    const timer: TimerResponse = {
      serverNow: "2026-10-02T06:00:00Z",
      timer: {
        id: "t-1",
        kind: "todo",
        targetId: 9,
        title: "Von gestern",
        state: "paused",
        elapsedMilliseconds: 90_000,
        targetMinutes: null,
        targetReachedAt: null,
        runningSince: null,
        runningLogId: null,
      },
    };
    const copy = widgetCopy("anna", read, timer, 1000, EIGHT);
    expect(copy.rows.map((row) => row.key)).toEqual(["quest:9", "quest:1"]);
    expect(copy.stopwatch).toEqual({
      id: "t-1",
      title: "Von gestern",
      state: "paused",
      elapsedMs: 90_000,
      at: 1000,
    });
  });

  it("keeps a long day to what fits a home screen", () => {
    const items = Array.from({ length: WIDGET_ROW_LIMIT + 5 }, (_, index) =>
      aPlannerTodo({ todoId: index + 1, title: `Quest ${index + 1}` }),
    );
    const copy = widgetCopy("anna", todayRead(aDayPlanner({ items })), NO_TIMER, 0, EIGHT);
    expect(copy.rows).toHaveLength(WIDGET_ROW_LIMIT);
  });
});
