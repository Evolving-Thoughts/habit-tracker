import { describe, expect, it } from "vitest";
import {
  calendarDayName,
  calendarTitle,
  calendarWeeks,
  clampDate,
  dateRefusal,
  dayAndMonth,
  formatDate,
  isWholeDate,
  isWholeTime,
  nearestStep,
  parseDate,
  parseTime,
  shiftDateByMonths,
  shiftMonth,
  timeSteps,
  weekEdges,
  weekdayHeads,
} from "./field-format";

describe("parseTime", () => {
  it.each([
    ["13:30", "13:30"],
    ["1330", "13:30"],
    ["930", "09:30"],
    ["0930", "09:30"],
    ["9", "09:00"],
    ["09", "09:00"],
    ["0", "00:00"],
    ["9.30", "09:30"],
    ["9,30", "09:30"],
    ["9:05", "09:05"],
    ["9 Uhr", "09:00"],
    ["  7:45  ", "07:45"],
    ["23:59", "23:59"],
    ["00:00", "00:00"],
  ])("reads %j as %s", (text, value) => {
    expect(parseTime(text)).toBe(value);
  });

  it("leaves an empty field empty", () => {
    expect(parseTime("")).toBe("");
    expect(parseTime("   ")).toBe("");
  });

  it.each(["24:00", "25", "12:60", "9:5", "12345", "abc", "9:", ":30", "-1"])(
    "refuses %j",
    (text) => {
      expect(parseTime(text)).toBeNull();
    },
  );

  it("takes a time while typing only once it is whole", () => {
    expect(isWholeTime("13:30")).toBe(true);
    expect(isWholeTime("1330")).toBe(true);
    expect(isWholeTime("9.30")).toBe(true);
    expect(isWholeTime("9")).toBe(false);
    expect(isWholeTime("13:3")).toBe(false);
    expect(isWholeTime("133")).toBe(false);
  });
});

describe("time steps", () => {
  it("lists a day in quarter hours", () => {
    const steps = timeSteps();
    expect(steps).toHaveLength(96);
    expect(steps[0]).toBe("00:00");
    expect(steps[1]).toBe("00:15");
    expect(steps.at(-1)).toBe("23:45");
  });

  it("finds the nearest step, never past the last", () => {
    expect(timeSteps()[nearestStep("13:30")]).toBe("13:30");
    expect(timeSteps()[nearestStep("13:37")]).toBe("13:30");
    expect(timeSteps()[nearestStep("13:38")]).toBe("13:45");
    expect(timeSteps()[nearestStep("23:53")]).toBe("23:45");
  });
});

describe("parseDate", () => {
  const today = "2026-11-30";

  it.each([
    ["01.12.2026", "2026-12-01"],
    ["1.12.2026", "2026-12-01"],
    ["1.12.26", "2026-12-01"],
    ["1.12.", "2026-12-01"],
    ["1.12", "2026-12-01"],
    ["01122026", "2026-12-01"],
    ["011226", "2026-12-01"],
    ["29.02.2028", "2028-02-29"],
    ["31.12.99", "2099-12-31"],
    ["2026-12-01", "2026-12-01"],
    ["heute", "2026-11-30"],
    ["Heute", "2026-11-30"],
    ["morgen", "2026-12-01"],
    ["übermorgen", "2026-12-02"],
    ["gestern", "2026-11-29"],
  ])("reads %j as %s", (text, value) => {
    expect(parseDate(text, today)).toBe(value);
  });

  it("leaves an empty field empty", () => {
    expect(parseDate("", today)).toBe("");
    expect(parseDate("  ", today)).toBe("");
  });

  it.each([
    "31.02.2026",
    "29.02.2026",
    "31.04.",
    "0.12.2026",
    "1.13.2026",
    "1.12.202",
    "1.1226",
    "2026-02-30",
    "1/12/2026",
    "Dezember",
    "1.12.0999",
  ])("refuses %j", (text) => {
    expect(parseDate(text, today)).toBeNull();
  });

  it("takes a date while typing only once its year is whole", () => {
    expect(isWholeDate("01.12.2026")).toBe(true);
    expect(isWholeDate("2026-12-01")).toBe(true);
    expect(isWholeDate("morgen")).toBe(true);
    expect(isWholeDate("01122026")).toBe(true);
    expect(isWholeDate("1.12.20")).toBe(false);
    expect(isWholeDate("1.12.")).toBe(false);
    expect(isWholeDate("mor")).toBe(false);
  });

  it("shows a date as TT.MM.JJJJ", () => {
    expect(formatDate("2026-12-01")).toBe("01.12.2026");
  });

  it("says why a date is refused", () => {
    expect(dateRefusal(null)).toBe("Bitte gib ein Datum wie 01.12.2026 ein.");
    expect(dateRefusal("")).toBeNull();
    expect(dateRefusal("2026-11-20", "2026-11-23")).toBe(
      "Bitte gib einen Tag ab dem 23.11.2026 ein.",
    );
    expect(dateRefusal("2026-12-20", undefined, "2026-12-07")).toBe(
      "Bitte gib einen Tag bis zum 07.12.2026 ein.",
    );
    expect(dateRefusal("2026-11-25", "2026-11-23", "2026-12-07")).toBeNull();
    expect(clampDate("2026-11-20", "2026-11-23")).toBe("2026-11-23");
    expect(clampDate("2026-12-20", undefined, "2026-12-07")).toBe("2026-12-07");
  });
});

describe("the month calendar", () => {
  it("lays a month out in weeks, Monday first", () => {
    const weeks = calendarWeeks("2026-12");
    // 1 December 2026 is a Tuesday.
    expect(weeks[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(weeks).toHaveLength(5);
    expect(weeks.at(-1)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      null,
      null,
      null,
    ]);
    // February 2027 starts on a Monday and fills four whole weeks.
    expect(calendarWeeks("2027-02")).toHaveLength(4);
  });

  it("names weekdays, months and days in German", () => {
    expect(weekdayHeads().map((day) => day.short)).toEqual([
      "Mo",
      "Di",
      "Mi",
      "Do",
      "Fr",
      "Sa",
      "So",
    ]);
    expect(weekdayHeads()[0]!.long).toBe("Montag");
    expect(calendarTitle("2026-12")).toBe("Dezember 2026");
    expect(calendarDayName("2026-12-01")).toBe("Dienstag, 1. Dezember 2026");
    expect(dayAndMonth("2026-12-01")).toBe("1. Dezember");
  });

  it("steps by months and weeks", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftDateByMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(shiftDateByMonths("2026-12-15", -1)).toBe("2026-11-15");
    expect(weekEdges("2026-12-03")).toEqual({
      first: "2026-11-30",
      last: "2026-12-06",
    });
  });
});
