import { describe, expect, it } from "vitest";
import {
  minuteAt,
  snappedEnd,
  snappedStart,
  timeboxDoneLine,
  timeboxHint,
  timeboxMinutes,
} from "./timebox";

describe("timeboxMinutes", () => {
  it("takes the Soll, half an hour without one", () => {
    expect(timeboxMinutes(45)).toBe(45);
    expect(timeboxMinutes(null)).toBe(30);
    expect(timeboxMinutes(0)).toBe(30);
  });
});

describe("minuteAt", () => {
  it("reads the minute under the pointer from the lane's box", () => {
    // 6:00 to 24:00 over 1080 pixels: one pixel a minute.
    const lane = { top: 100, height: 1080 };
    expect(minuteAt(100, lane, { from: 6, to: 24 })).toBe(360);
    expect(minuteAt(100 + 270, lane, { from: 6, to: 24 })).toBe(630);
  });
});

describe("snappedStart", () => {
  it("snaps to the quarter hour at the pointer", () => {
    expect(snappedStart(637, 30)).toBe(630);
    expect(snappedStart(638, 30)).toBe(645);
  });

  it("keeps the block within the day", () => {
    expect(snappedStart(1430, 60)).toBe(1380);
    expect(snappedStart(1430, 50)).toBe(1380);
    expect(snappedStart(-20, 30)).toBe(0);
  });
});

describe("snappedEnd", () => {
  it("keeps at least a quarter hour and stops at midnight", () => {
    expect(snappedEnd(600, 630)).toBe(645);
    expect(snappedEnd(714, 630)).toBe(720);
    expect(snappedEnd(1500, 630)).toBe(1440);
  });
});

describe("lines", () => {
  it("say where the quest lands and that Escape cancels", () => {
    expect(timeboxHint("Bugfixen", 630)).toBe(
      "Loslassen legt „Bugfixen“ auf 10:30. Escape bricht ab.",
    );
    expect(timeboxHint("Bugfixen", 630, 660)).toBe(
      "Loslassen legt „Bugfixen“ auf 10:30, schon vorbei. Escape bricht ab.",
    );
    expect(timeboxHint("Bugfixen", 690, 660)).toBe(
      "Loslassen legt „Bugfixen“ auf 11:30. Escape bricht ab.",
    );
    expect(timeboxDoneLine("Bugfixen", 630)).toBe(
      "„Bugfixen“ um 10:30 eingeplant",
    );
  });
});
