import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HINT_IDS, type HintId } from "../types/hints";
import type { HabitResponse } from "../types/habit";
import type { DayEntry } from "./day-entry";
import {
  chooseHint,
  dailyHintPlaces,
  dayIsFull,
  eveningWithOpenQuests,
  freshStartDay,
  HINT_RANK,
  HINTS,
  longStretchAt,
  LONG_STRETCH_MINUTES,
  oftenMissed,
  PLACED_HINTS,
  seriesJustBroke,
} from "./hints";

const all = () => true;
const set = (...ids: HintId[]) => new Set(ids);

describe("chooseHint: at most one hint per screen", () => {
  it("shows nothing before a moment came", () => {
    expect(
      chooseHint({
        triggered: set(),
        available: all,
        current: null,
        spent: false,
      }),
    ).toBeNull();
  });

  it("lets the fixed rank decide between hints of one screen", () => {
    expect(
      chooseHint({
        triggered: set("fresh-start", "planning-buffer", "micro-break"),
        available: all,
        current: null,
        spent: false,
      }),
    ).toBe("micro-break");
    expect(
      chooseHint({
        triggered: set("start-simple", "cue-anchor"),
        available: all,
        current: null,
        spent: false,
      }),
    ).toBe("cue-anchor");
  });

  it("keeps a shown hint in place when a higher one comes later", () => {
    expect(
      chooseHint({
        triggered: set("start-simple", "cue-anchor"),
        available: all,
        current: "start-simple",
        spent: false,
      }),
    ).toBe("start-simple");
  });

  it("skips a hint tapped away and shows none while hints are off", () => {
    const notCue = (id: HintId) => id !== "cue-anchor";
    expect(
      chooseHint({
        triggered: set("start-simple", "cue-anchor"),
        available: notCue,
        current: null,
        spent: false,
      }),
    ).toBe("start-simple");
    expect(
      chooseHint({
        triggered: set("start-simple", "cue-anchor"),
        available: () => false,
        current: "cue-anchor",
        spent: false,
      }),
    ).toBeNull();
  });

  it("stays quiet on a screen where one was tapped away", () => {
    expect(
      chooseHint({
        triggered: set("start-simple", "cue-anchor"),
        available: all,
        current: null,
        spent: true,
      }),
    ).toBeNull();
  });

  it("ranks every hint once, cue-anchor and fixed-time apart from the rest", () => {
    expect([...HINT_RANK].sort()).toEqual([...HINT_IDS].sort());
    expect(HINT_RANK.slice(0, 2)).toEqual(["cue-anchor", "fixed-time"]);
  });
});

describe("the catalog", () => {
  const source = readFileSync("../docs/research/hinweise.md", "utf8");

  it("takes each sentence and reason word for word from the research", () => {
    for (const hint of Object.values(HINTS)) {
      expect(source).toContain(`**Hinweis:** ${hint.text}`);
      expect(source).toContain(`**Warum?:** ${hint.why} Quelle:`);
      for (const { url } of hint.sources) expect(source).toContain(url);
    }
  });

  it("keeps sentences short and lists every hint at its place, in rank", () => {
    for (const hint of Object.values(HINTS))
      expect(hint.text.length).toBeLessThanOrEqual(110);
    expect(PLACED_HINTS.map((hint) => hint.id)).toEqual(HINT_RANK);
    expect(HINTS["effort-goal"].place).toBe(
      "Einstellungen › Arbeitszeit und Arbeitsziel, beim Festlegen",
    );
  });
});

const quest = (over: Partial<DayEntry> = {}): DayEntry =>
  ({
    kind: "quest",
    todoId: 1,
    status: "pending",
    date: "2026-12-04",
    title: "Quest",
    timeOfDay: null,
    plannedDurationMinutes: null,
    campaign: null,
    isOverdue: false,
    categoryName: null,
    categoryColor: null,
    why: null,
    workedMinutes: 0,
    timerEligible: true,
    ...over,
  }) as DayEntry;

describe("the moments on Heute", () => {
  it("calls a day full when its open Soll reaches the time until 22:00", () => {
    const entries = [
      quest({ plannedDurationMinutes: 120 }),
      quest({ plannedDurationMinutes: 90, workedMinutes: 30 }),
    ];
    // 180 minutes left to do; 18:59 leaves 181, 19:00 leaves 180.
    expect(dayIsFull(entries, 18 * 60 + 59)).toBe(false);
    expect(dayIsFull(entries, 19 * 60)).toBe(true);
  });

  it("calls a day full with eight open quests, never in the evening", () => {
    const eight = Array.from({ length: 8 }, () => quest());
    expect(dayIsFull(eight.slice(1), 9 * 60)).toBe(false);
    expect(dayIsFull(eight, 9 * 60)).toBe(true);
    expect(dayIsFull(eight, 20 * 60)).toBe(false);
    expect(dayIsFull([quest({ status: "completed" } as never)], 21 * 60)).toBe(
      false,
    );
  });

  it("finds the evening with open quests from 20:00 on", () => {
    const open = [quest()];
    expect(eveningWithOpenQuests(open, 19 * 60 + 59)).toBe(false);
    expect(eveningWithOpenQuests(open, 20 * 60)).toBe(true);
    expect(
      eveningWithOpenQuests([quest({ status: "completed" } as never)], 21 * 60),
    ).toBe(false);
  });

  it("offers a fresh start on the first, with something to take up again", () => {
    const paused = [{ isActive: false }];
    expect(freshStartDay("2026-12-01", [], paused)).toBe(true);
    expect(freshStartDay("2026-12-02", [], paused)).toBe(false);
    expect(freshStartDay("2026-12-01", [], [{ isActive: true }])).toBe(false);
    expect(freshStartDay("2026-12-01", [quest({ isOverdue: true })], [])).toBe(
      true,
    );
  });

  it("knows when a running stretch gets long, and not while paused", () => {
    const since = "2026-12-04T09:00:00.000Z";
    expect(longStretchAt({ state: "running", runningSince: since })).toBe(
      Date.parse(since) + LONG_STRETCH_MINUTES * 60_000,
    );
    expect(longStretchAt({ state: "paused", runningSince: null })).toBeNull();
    expect(longStretchAt(null)).toBeNull();
  });
});

const TODAY = "2026-12-04";
type Day = NonNullable<HabitResponse["streak"]["recentDays"]>[number];
const daily = (
  id: number,
  days: Day[],
  streak: Partial<HabitResponse["streak"]> = {},
  over: Partial<HabitResponse> = {},
): HabitResponse =>
  ({
    id,
    isActive: true,
    progressMode: "streak",
    streak: { current: 0, best: 5, unit: "runs", recentDays: days, ...streak },
    ...over,
  }) as HabitResponse;
const day = (date: string, state: Day["state"]): Day => ({ date, state });

describe("the moments in the Dailies", () => {
  it("sees a series that just broke, not one long gone or never held", () => {
    const broke = daily(1, [
      day("2026-12-01", "done"),
      day("2026-12-02", "done"),
      day("2026-12-03", "missed"),
      day("2026-12-04", "open"),
    ]);
    expect(seriesJustBroke(broke, TODAY)).toBe(true);
    expect(
      seriesJustBroke(daily(2, broke.streak.recentDays!, { best: 0 }), TODAY),
    ).toBe(false);
    expect(
      seriesJustBroke(
        daily(3, [day("2026-12-03", "missed"), day("2026-12-04", "done")], {
          current: 1,
        }),
        TODAY,
      ),
    ).toBe(false);
    expect(
      seriesJustBroke(daily(4, [day("2026-11-20", "missed")]), TODAY),
    ).toBe(false);
    expect(
      seriesJustBroke(
        daily(5, broke.streak.recentDays!, {}, { progressMode: "level" }),
        TODAY,
      ),
    ).toBe(false);
  });

  it("sees a Daily missed three times in the last seven days", () => {
    const misses = (dates: string[]) =>
      daily(
        6,
        dates.map((date) => day(date, "missed")),
        { current: 0 },
      );
    expect(
      oftenMissed(misses(["2026-11-28", "2026-12-01", "2026-12-03"]), TODAY),
    ).toBe(true);
    expect(
      oftenMissed(misses(["2026-11-26", "2026-12-01", "2026-12-03"]), TODAY),
    ).toBe(false);
  });

  it("puts each Dailies hint on the first card it is about", () => {
    const broke = daily(1, [
      day("2026-12-02", "done"),
      day("2026-12-03", "missed"),
    ]);
    const often = daily(2, [
      day("2026-11-29", "missed"),
      day("2026-12-01", "missed"),
      day("2026-12-03", "missed"),
    ]);
    expect(dailyHintPlaces([broke, often], TODAY)).toEqual({
      "missed-day": 1,
      "obstacle-plan": 2,
    });
    expect(dailyHintPlaces([], TODAY)).toEqual({});
  });
});
