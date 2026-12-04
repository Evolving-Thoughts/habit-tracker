import { describe, expect, it } from "vitest";
import {
  goalForNewDay,
  goalParts,
  goalPartsToMinutes,
  goalsWith,
  momentText,
  reviewFigures,
} from "./celebrations";

describe("momentText", () => {
  it("makes the goal's time the big figure and says, honestly, what stayed open", () => {
    expect(
      momentText({ kind: "work-goal", minutes: 240, openToday: 0 }),
    ).toEqual({
      title: "Arbeitsziel erreicht",
      lines: ["Geschafft, wie vorgenommen."],
      figure: [{ value: "4", unit: "Std." }],
    });
    const late = momentText({ kind: "work-goal", minutes: 270, openToday: 2 });
    expect(late.figure).toEqual([
      { value: "4", unit: "Std." },
      { value: "30", unit: "Min." },
    ]);
    expect(late.lines).toEqual([
      "Geschafft, wie vorgenommen.",
      "Der Rest war wohl zu viel für einen Tag.",
    ]);
  });

  it("makes day and goal one moment with the goal's figure", () => {
    expect(momentText({ kind: "day-and-goal", minutes: 240 })).toEqual({
      title: "Tag geschafft",
      lines: ["Alles erledigt und das Arbeitsziel dazu, wie vorgenommen."],
      figure: [{ value: "4", unit: "Std." }],
    });
    expect(momentText({ kind: "day" }).figure).toBeNull();
  });
});

describe("reviewFigures", () => {
  it("shows one date for a campaign of one day", () => {
    const figures = reviewFigures({
      campaign: { id: 1, title: "A", why: null, color: null, icon: null },
      totalMinutes: 90,
      startDate: "2026-12-04",
      endDate: "2026-12-04",
      questsDone: 1,
    });
    expect(figures.map((figure) => figure.value)).toEqual([
      "1 Std. 30 Min.",
      "04.12.2026",
      "1 Quest",
    ]);
  });
});

describe("goal hours", () => {
  it("takes any whole minute from 1 minute to 24 hours", () => {
    expect(goalPartsToMinutes({ hours: "4", minutes: "" })).toBe(240);
    expect(goalPartsToMinutes({ hours: "3", minutes: "45" })).toBe(225);
    expect(goalPartsToMinutes({ hours: "", minutes: "50" })).toBe(50);
    for (const wrong of [
      { hours: "", minutes: "" },
      { hours: "0", minutes: "0" },
      { hours: "2", minutes: "60" },
      { hours: "24", minutes: "1" },
      { hours: "1,5", minutes: "" },
      { hours: "vier", minutes: "" },
    ])
      expect(() => goalPartsToMinutes(wrong)).toThrow(/0 bis 59 Minuten/);
  });

  it("splits a goal into its hours and minutes", () => {
    expect(goalParts(225)).toEqual({ hours: "3", minutes: "45" });
    expect(goalParts(240)).toEqual({ hours: "4", minutes: "0" });
  });

  it("starts a new weekday with the goal before it", () => {
    const goals = [
      { weekday: "monday" as const, minutes: 300 },
      { weekday: "wednesday" as const, minutes: 120 },
    ];
    expect(goalForNewDay(goals, "thursday")).toBe(120);
    expect(goalForNewDay(goals, "tuesday")).toBe(300);
    expect(goalForNewDay([], "friday")).toBe(240);
  });

  it("keeps one goal per weekday, Monday first", () => {
    const goals = goalsWith(
      [{ weekday: "friday", minutes: 60 }],
      "monday",
      240,
    );
    expect(goals).toEqual([
      { weekday: "monday", minutes: 240 },
      { weekday: "friday", minutes: 60 },
    ]);
    expect(goalsWith(goals, "friday", null)).toEqual([
      { weekday: "monday", minutes: 240 },
    ]);
  });
});
