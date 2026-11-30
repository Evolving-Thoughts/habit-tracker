import { describe, expect, it } from "vitest";
import {
  goOnLabel,
  postponedChip,
  questionCount,
  questionTitle,
  shortDayLabel,
  waitingSince,
} from "./postpone-question";

const TODAY = "2026-11-25";
const asked = { count: 2, since: "2026-11-23", question: 3 };

describe("questionCount (when a move asks first)", () => {
  it.each([
    ["a move to tomorrow", asked, "2026-11-26", true, 3],
    ["a move to next week", asked, "2026-12-01", true, 3],
    ["a move to today (not putting it off)", asked, TODAY, true, null],
    ["the setting switched off", asked, "2026-11-26", false, null],
    [
      "the server says no question is due",
      { ...asked, question: null },
      "2026-11-26",
      true,
      null,
    ],
    ["a quest never put off", null, "2026-11-26", true, null],
  ])("%s", (_, postponed, date, ask, expected) => {
    expect(questionCount(postponed, date, TODAY, ask)).toBe(expected);
  });
});

describe("what the card and the question say", () => {
  it("shows the chip only from the 3rd time", () => {
    expect(postponedChip({ ...asked, count: 2 })).toBeNull();
    expect(postponedChip(null)).toBeNull();
    expect(postponedChip({ ...asked, count: 3 })).toEqual({
      text: "zum 3. Mal verschoben",
      since: "seit Mo., 23. Nov.",
    });
  });

  it("names the day short and the question with the count", () => {
    expect(shortDayLabel("2026-11-29")).toBe("So., 29. Nov.");
    expect(questionTitle("Steuer sortieren", 3)).toBe(
      "„Steuer sortieren“ zum 3. Mal verschieben?",
    );
  });

  it.each([
    ["2026-11-24", "seit gestern"],
    ["2026-11-23", "seit Montag"],
    ["2026-11-19", "seit Donnerstag"],
    ["2026-11-18", "seit dem 18. Nov."],
  ])("waits since %s: %s", (since, words) => {
    expect(waitingSince(since, TODAY)).toBe(words);
  });

  it("goes on to tomorrow, or names the day it was going to", () => {
    expect(goOnLabel("2026-11-26", TODAY)).toBe("Trotzdem auf morgen");
    expect(goOnLabel("2026-11-30", TODAY)).toBe("Trotzdem auf Mo., 30. Nov.");
  });
});
