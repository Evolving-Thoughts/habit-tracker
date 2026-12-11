import { describe, expect, it } from "vitest";
import {
  cleared,
  copiedToWorkdays,
  goalOfText,
  goalsOf,
  goalText,
  hoursLabel,
  hoursOf,
  minutesOfTime,
  plannedMinutes,
  rowsOf,
  shownTime,
  snapped,
  timeOfMinutes,
  withGoal,
  withSpan,
  type DayRow,
} from "./day-plan";

const monday = { weekday: "monday", from: "09:00", to: "17:00" } as const;
const row = (over: Partial<DayRow> = {}): DayRow => ({
  weekday: "monday",
  span: { from: 540, to: 1020 },
  goal: 480,
  customGoal: false,
  ...over,
});

describe("rows of the week", () => {
  it("shows no goal where none is stored, as Heute does", () => {
    const rows = rowsOf([monday], null);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toEqual(row({ goal: null }));
    expect(rowsOf([monday], [])[0]).toEqual(row({ goal: null }));
    expect(withSpan(rows[0]!, { from: 540, to: 960 }).goal).toBe(420);
    expect(rows[1]).toEqual({
      weekday: "tuesday",
      span: null,
      goal: null,
      customGoal: false,
    });
  });

  it("reads the flag, and guesses it for goals stored before it", () => {
    expect(
      rowsOf([monday], [{ weekday: "monday", minutes: 480, custom: true }])[0]
        .customGoal,
    ).toBe(true);
    expect(rowsOf([monday], [{ weekday: "monday", minutes: 480 }])[0].customGoal).toBe(false);
    expect(rowsOf([monday], [{ weekday: "monday", minutes: 300 }])[0]).toEqual(
      row({ goal: 300, customGoal: true }),
    );
  });

  it("keeps a goal on a day without hours as typed", () => {
    expect(rowsOf([], [{ weekday: "monday", minutes: 120 }])[0]).toEqual({
      weekday: "monday",
      span: null,
      goal: 120,
      customGoal: true,
    });
  });
});

describe("the goal follows the span until typed", () => {
  it("follows a moved span", () => {
    expect(withSpan(row(), { from: 480, to: 1020 }).goal).toBe(540);
  });

  it("keeps a typed goal when the span moves", () => {
    const typed = withGoal(row(), 360);
    expect(typed).toMatchObject({ goal: 360, customGoal: true });
    expect(withSpan(typed, { from: 600, to: 1200 })).toMatchObject({
      goal: 360,
      customGoal: true,
    });
  });

  it("follows again once the field is emptied", () => {
    const typed = withSpan(withGoal(row(), 360), { from: 600, to: 1200 });
    expect(withGoal(typed, null)).toMatchObject({
      goal: 600,
      customGoal: false,
    });
  });

  it("frees a day with ×, goal and all", () => {
    expect(cleared(withGoal(row(), 360))).toEqual({
      weekday: "monday",
      span: null,
      goal: null,
      customGoal: false,
    });
  });

  it("gives an empty day a span and its goal when dragged", () => {
    const empty = cleared(row());
    expect(withSpan(empty, { from: 600, to: 660 })).toMatchObject({
      goal: 60,
      customGoal: false,
    });
  });
});

describe("Montag für alle Werktage übernehmen", () => {
  it("copies Monday to Tuesday–Friday and leaves the weekend", () => {
    const rows = rowsOf(
      [monday, { weekday: "saturday", from: "10:00", to: "12:00" }],
      [{ weekday: "monday", minutes: 420, custom: true }],
    );
    const copied = copiedToWorkdays(rows);
    for (const day of copied.slice(0, 5))
      expect(day).toMatchObject({
        span: { from: 540, to: 1020 },
        goal: 420,
        customGoal: true,
      });
    expect(copied[5]).toEqual(rows[5]);
    expect(copied[6]).toEqual(rows[6]);
  });
});

describe("what is stored", () => {
  it("writes hours and goals with the flag, the end of the day as 23:59", () => {
    const rows = [
      row(),
      row({
        weekday: "tuesday",
        span: { from: 1200, to: 1440 },
        goal: 120,
        customGoal: true,
      }),
    ];
    expect(hoursOf(rows)).toEqual([
      monday,
      { weekday: "tuesday", from: "20:00", to: "23:59" },
    ]);
    expect(goalsOf(rows)).toEqual([
      { weekday: "monday", minutes: 480, custom: false },
      { weekday: "tuesday", minutes: 120, custom: true },
    ]);
    expect(plannedMinutes(rows)).toBe(600);
  });

  it("reads back what it writes", () => {
    const rows = rowsOf(
      [monday, { weekday: "friday", from: "13:15", to: "23:59" }],
      [
        { weekday: "monday", minutes: 450, custom: true },
        { weekday: "friday", minutes: 645, custom: false },
      ],
    );
    expect(rowsOf(hoursOf(rows), goalsOf(rows))).toEqual(rows);
  });
});

describe("times and goals as text", () => {
  it.each([
    [0, "00:00"],
    [545, "09:05"],
    [1440, "23:59"],
  ])("%i minutes are stored as %s", (minutes, text) => {
    expect(timeOfMinutes(minutes)).toBe(text);
  });

  it("shows the end of the day as 24:00 and reads 23:59 as it", () => {
    expect(shownTime(1440)).toBe("24:00");
    expect(minutesOfTime("23:59")).toBe(1440);
  });

  it("snaps a drag to the quarter hour", () => {
    expect(snapped(547)).toBe(540);
    expect(snapped(553)).toBe(555);
    expect(snapped(1500)).toBe(1440);
  });

  it.each([
    ["8", 480],
    ["7,5", 450],
    ["7.25", 435],
    ["7:05", 425],
    ["", null],
  ])("reads the goal %j", (text, minutes) => {
    expect(goalOfText(text)).toBe(minutes);
  });

  it.each(["0", "25", "abc", "7:75"])("refuses the goal %j", (text) => {
    expect(() => goalOfText(text)).toThrow();
  });

  it("writes goals as hours", () => {
    expect(goalText(480)).toBe("8");
    expect(goalText(450)).toBe("7,5");
    expect(goalText(425)).toBe("7:05");
    expect(hoursLabel(1920)).toBe("32 Std.");
    expect(hoursLabel(450)).toBe("7,5 Std.");
  });
});
