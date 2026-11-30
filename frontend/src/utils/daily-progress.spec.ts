import { describe, expect, it } from "vitest";
import { aHabit, aPlannedItem } from "../test/builders";
import type { HabitResponse } from "../types/habit";
import type { HistoryResponse } from "../types/history";
import {
  relaxedWeekLine,
  progressHistoryLine,
  levelBar,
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

function relaxed(
  week: State[],
  over: Partial<HabitResponse> = {},
): HabitResponse {
  return aHabit({
    id: 3,
    currentSchedule: DAILY,
    streak: {
      mode: "streak",
      difficulty: "relaxed",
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

describe("relaxedWeekLine", () => {
  it("counts the due days of the week and the one miss still free", () => {
    expect(
      relaxedWeekLine(
        relaxed(["done", "done", "done", "open"]),
        calendar(REST),
        TODAY,
      ),
    ).toBe("Diese Woche 3 von 7 geschafft, 1 Aussetzer noch frei");
  });

  it("says when the week's one miss is spent; a hand skip counts as one", () => {
    expect(
      relaxedWeekLine(
        relaxed(["done", "skipped", "done", "done"]),
        calendar(REST),
        TODAY,
      ),
    ).toBe("Diese Woche 3 von 7 geschafft, kein Aussetzer mehr frei");
  });

  it("leaves an Auszeit's free days out of the count", () => {
    expect(
      relaxedWeekLine(
        relaxed(["free", "free", "done", "done"]),
        calendar(REST),
        TODAY,
      ),
    ).toBe("Diese Woche 2 von 5 geschafft, 1 Aussetzer noch frei");
  });

  it("counts a weekly goal against its goal while the days left reach it", () => {
    const goal = (completed: number, week: State[]) =>
      relaxedWeekLine(
        relaxed(week, {
          currentSchedule: schedule({ type: "weekly_target", weeklyTarget: 3 }),
        }),
        calendar(
          [],
          [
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
          ],
        ),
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

  it("says nothing for other difficulties, modes, a paused Daily or a missing week", () => {
    const adventure = relaxed(["done"], {
      streak: {
        mode: "streak",
        difficulty: "adventure",
        current: 3,
        best: 3,
        unit: "runs",
        recentDays: strip(["done"]),
      },
    });
    expect(relaxedWeekLine(adventure, calendar(REST), TODAY)).toBeNull();
    expect(
      relaxedWeekLine(
        relaxed(["done"], { isActive: false }),
        calendar(REST),
        TODAY,
      ),
    ).toBeNull();
    expect(relaxedWeekLine(relaxed(["done"]), null, TODAY)).toBeNull();
  });
});

describe("progressHistoryLine", () => {
  const entry = (
    changedAt: string,
    difficulty: "hardcore" | "adventure" | "relaxed",
    reason:
      "chosen" | "kept_by_easier" | "new_hardcore_series" | "ended" = "chosen",
    mode: "streak" | "level" | "none" = "streak",
  ) => ({ changedAt, difficulty, reason, mode });

  it("names the difficulty now, since when, and the one before", () => {
    expect(
      progressHistoryLine([
        entry("2026-10-01T08:00:00Z", "hardcore"),
        entry("2026-11-03T08:00:00Z", "adventure", "kept_by_easier"),
      ]),
    ).toBe("Seit 3. Nov. Abenteuer, vorher Hardcore");
  });

  it("reads the day in Berlin and says a new series", () => {
    expect(
      progressHistoryLine([
        entry("2026-10-01T08:00:00Z", "adventure"),
        entry("2026-11-19T23:30:00Z", "hardcore", "new_hardcore_series"),
      ]),
    ).toBe("Seit 20. Nov. neue Serie auf Hardcore, vorher Abenteuer");
  });

  it("names the level and the mode without numbers", () => {
    expect(
      progressHistoryLine([
        entry("2026-10-01T08:00:00Z", "relaxed"),
        entry("2026-11-03T08:00:00Z", "relaxed", "ended", "level"),
      ]),
    ).toBe("Seit 3. Nov. Level, vorher Entspannt");
  });

  it("says nothing while nothing changed", () => {
    expect(
      progressHistoryLine([entry("2026-10-01T08:00:00Z", "adventure")]),
    ).toBeNull();
    expect(progressHistoryLine(undefined)).toBeNull();
  });
});

describe("levelBar and stripDays", () => {
  it("gives the level only in its mode", () => {
    expect(
      levelBar(
        aHabit({
          streak: {
            mode: "level",
            current: 0,
            best: 0,
            unit: "runs",
            level: 72,
          },
        }),
      ),
    ).toBe(72);
    expect(levelBar(aHabit())).toBeNull();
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
