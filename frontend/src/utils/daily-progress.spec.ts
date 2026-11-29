import { describe, expect, it } from "vitest";
import { aHabit, aPlannedItem } from "../test/builders";
import type { HabitResponse } from "../types/habit";
import type { HistoryResponse } from "../types/history";
import {
  lockerWeekLine,
  progressHistoryLine,
  strengthOf,
  stripDays,
} from "./daily-progress";
import { addDays } from "./date";

/* Thursday; the week runs Monday 23 to Sunday 29 November. */
const TODAY = "2026-11-26";
const MONDAY = "2026-11-23";
type State = "done" | "missed" | "open" | "skipped" | "free";

const schedule = (
  rule: NonNullable<HabitResponse["currentSchedule"]>["schedule"],
) =>
  ({
    id: 1,
    effectiveFrom: "2026-11-01",
    schedule: rule,
  }) as HabitResponse["currentSchedule"];
const DAILY = schedule({
  type: "interval",
  intervalDays: 1,
  missedOccurrencePolicy: "skip",
});

/** 14 days up to today, free unless given; from Monday on as listed. */
function strip(week: State[]): { date: string; state: State }[] {
  return Array.from({ length: 14 }, (_, index) => {
    const date = addDays(TODAY, index - 13);
    const offset = Math.round(
      (Date.parse(date) - Date.parse(MONDAY)) / 86_400_000,
    );
    return { date, state: offset >= 0 ? (week[offset] ?? "free") : "done" };
  });
}

function locker(
  week: State[],
  over: Partial<HabitResponse> = {},
): HabitResponse {
  return aHabit({
    id: 3,
    currentSchedule: DAILY,
    streak: {
      mode: "streak",
      level: "easy",
      current: 6,
      best: 6,
      unit: "weeks",
      recentDays: strip(week),
    },
    ...over,
  });
}

/** The calendar's week: each later day forecasts a run of Daily 3. */
function calendar(
  aheadDays: string[],
  targets: HistoryResponse["weeklyTargets"] = [],
): HistoryResponse {
  return {
    today: TODAY,
    timeZone: "Europe/Berlin",
    startDate: MONDAY,
    endDate: "2026-11-29",
    weeklyTargets: targets,
    days: Array.from({ length: 7 }, (_, index) => {
      const date = addDays(MONDAY, index);
      return {
        date,
        items: [],
        planned: aheadDays.includes(date)
          ? [aPlannedItem({ type: "habit", id: null, habitId: 3, date })]
          : [],
        work: { minutes: 0, byCampaign: [] } as never,
      };
    }),
  };
}
const REST = ["2026-11-27", "2026-11-28", "2026-11-29"];

describe("lockerWeekLine", () => {
  it("counts the due days of the week and the one miss still free", () => {
    expect(
      lockerWeekLine(locker(["done", "done", "done", "open"]), calendar(REST), TODAY),
    ).toBe("Diese Woche 3 von 7 geschafft, 1 Aussetzer noch frei");
  });

  it("says when the week's one miss is spent; a hand skip counts as one", () => {
    expect(
      lockerWeekLine(locker(["done", "skipped", "done", "done"]), calendar(REST), TODAY),
    ).toBe("Diese Woche 3 von 7 geschafft, kein Aussetzer mehr frei");
  });

  it("leaves an Auszeit's free days out of the count", () => {
    expect(
      lockerWeekLine(locker(["free", "free", "done", "done"]), calendar(REST), TODAY),
    ).toBe("Diese Woche 2 von 5 geschafft, 1 Aussetzer noch frei");
  });

  it("counts a weekly goal against its goal while the days left reach it", () => {
    const goal = (completed: number, week: State[]) =>
      lockerWeekLine(
        locker(week, {
          currentSchedule: schedule({ type: "weekly_target", weeklyTarget: 3 }),
        }),
        calendar([], [
          {
            key: "weekly:3",
            habitId: 3,
            title: "Krafttraining",
            target: 3,
            completed,
            remaining: 3 - completed,
            fromDate: MONDAY,
            untilDate: "2026-11-29",
          },
        ]),
        TODAY,
      );
    expect(goal(1, ["done"])).toBe(
      "Diese Woche 1 von 3 geschafft, 1 Aussetzer noch frei",
    );
    // Thursday done: Friday to Sunday give 3 more, the goal needs 3 in all.
    expect(goal(0, ["free", "free", "free", "done"])).toBe(
      "Diese Woche 0 von 3 geschafft, 1 Aussetzer noch frei",
    );
  });

  it("says nothing for other levels, modes, a paused Daily or a missing week", () => {
    const normal = locker(["done"], {
      streak: { mode: "streak", level: "normal", current: 3, best: 3, unit: "runs", recentDays: strip(["done"]) },
    });
    expect(lockerWeekLine(normal, calendar(REST), TODAY)).toBeNull();
    expect(lockerWeekLine(locker(["done"], { isActive: false }), calendar(REST), TODAY)).toBeNull();
    expect(lockerWeekLine(locker(["done"]), null, TODAY)).toBeNull();
  });
});

describe("progressHistoryLine", () => {
  const entry = (
    changedAt: string,
    level: "strict" | "normal" | "easy",
    reason: "chosen" | "kept_by_easier" | "new_strict_series" | "ended" = "chosen",
    mode: "streak" | "strength" | "none" = "streak",
  ) => ({ changedAt, level, reason, mode });

  it("names the level now, since when, and the one before", () => {
    expect(
      progressHistoryLine([
        entry("2026-10-01T08:00:00Z", "strict"),
        entry("2026-11-03T08:00:00Z", "normal", "kept_by_easier"),
      ]),
    ).toBe("Seit 3. Nov. Normal, vorher Streng");
  });

  it("reads the day in Berlin and says a new series", () => {
    expect(
      progressHistoryLine([
        entry("2026-10-01T08:00:00Z", "normal"),
        entry("2026-11-19T23:30:00Z", "strict", "new_strict_series"),
      ]),
    ).toBe("Seit 20. Nov. neue Serie auf Streng, vorher Normal");
  });

  it("names the strength and the mode without numbers", () => {
    expect(
      progressHistoryLine([
        entry("2026-10-01T08:00:00Z", "easy"),
        entry("2026-11-03T08:00:00Z", "easy", "ended", "strength"),
      ]),
    ).toBe("Seit 3. Nov. Stärke, vorher Locker");
  });

  it("says nothing while nothing changed", () => {
    expect(progressHistoryLine([entry("2026-10-01T08:00:00Z", "normal")])).toBeNull();
    expect(progressHistoryLine(undefined)).toBeNull();
  });
});

describe("strengthOf and stripDays", () => {
  it("gives the strength only in its mode", () => {
    expect(
      strengthOf(aHabit({ streak: { mode: "strength", current: 0, best: 0, unit: "runs", strength: 72 } })),
    ).toBe(72);
    expect(strengthOf(aHabit())).toBeNull();
  });

  it("marks a free day inside the Daily's Auszeit, and nothing else", () => {
    const days = [
      { date: "2026-11-24", state: "free" as const },
      { date: "2026-11-25", state: "done" as const },
      { date: "2026-11-26", state: "free" as const },
    ];
    const absences = [
      { id: 1, from: "2026-11-24", to: "2026-11-25", habitIds: [3] },
      { id: 2, from: "2026-11-26", to: "2026-11-26", habitIds: [4] },
    ];
    expect(stripDays(3, days, absences).map((day) => day.state)).toEqual([
      "away",
      "done",
      "free",
    ]);
  });
});
