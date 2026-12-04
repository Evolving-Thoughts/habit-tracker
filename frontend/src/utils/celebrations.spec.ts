import { describe, expect, it } from "vitest";
import {
  goalForNewDay,
  goalHoursToMinutes,
  goalMinutesToHours,
  goalsWith,
  momentText,
  reviewFigures,
} from "./celebrations";

describe("momentText", () => {
  it("names the goal reached and, honestly, what stayed open", () => {
    expect(
      momentText({ kind: "work-goal", minutes: 240, openToday: 0 }),
    ).toEqual({
      title: "Arbeitsziel erreicht",
      lines: ["4 Std. geschafft, wie vorgenommen."],
    });
    expect(
      momentText({ kind: "work-goal", minutes: 270, openToday: 2 }).lines,
    ).toEqual([
      "4 Std. 30 Min. geschafft, wie vorgenommen.",
      "Der Rest war wohl zu viel für einen Tag.",
    ]);
  });

  it("makes day and goal one sentence", () => {
    expect(momentText({ kind: "day-and-goal", minutes: 240 })).toEqual({
      title: "Tag geschafft",
      lines: ["Alles erledigt und 4 Std. gearbeitet, wie vorgenommen."],
    });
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
  it("takes half hours from 0,5 to 24", () => {
    expect(goalHoursToMinutes("4")).toBe(240);
    expect(goalHoursToMinutes("4,5")).toBe(270);
    expect(goalHoursToMinutes("0.5")).toBe(30);
    for (const wrong of ["", "0", "4,25", "25", "vier"])
      expect(() => goalHoursToMinutes(wrong)).toThrow(/halben Stunden/);
  });

  it("shows minutes as hours with a comma", () => {
    expect(goalMinutesToHours(270)).toBe("4,5");
    expect(goalMinutesToHours(240)).toBe("4");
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
