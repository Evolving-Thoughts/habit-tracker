import { describe, expect, it } from "vitest";
import type { LevelStep, StreakProgress } from "../types/streak";
import {
  levelDrop,
  levelDropLabel,
  levelDropText,
  levelGainNote,
  levelRowNote,
  levelRows,
  levelTodayHint,
} from "./level";

const step = (
  at: string,
  outcome: LevelStep["outcome"],
  before: number,
  after: number,
): LevelStep => ({ at, outcome, before, after });

// Thursday 2026-12-03.
const TODAY = "2026-12-03";

const level = (changes: Partial<StreakProgress> = {}): StreakProgress => ({
  current: 0,
  best: 0,
  unit: "runs",
  mode: "level",
  level: 62,
  levelSteps: [
    step("2026-11-30", "done", 74, 75),
    step("2026-12-01", "done", 75, 76),
    step("2026-12-02", "missed", 76, 72),
    step("2026-12-03", "missed", 72, 62),
  ],
  missesInARow: 2,
  levelIfDone: null,
  ...changes,
});

describe("level", () => {
  it("measures the fall from before the row's first miss", () => {
    const drop = levelDrop(level());
    expect(drop).toEqual({ from: 76, points: 14, since: "2026-12-02" });
    expect(levelDropText(drop!, TODAY)).toBe("14 seit gestern");
    expect(levelDropText({ ...drop!, since: "2026-11-30" }, TODAY)).toBe(
      "14 seit Montag",
    );
    expect(levelDropText({ ...drop!, since: "2026-11-20" }, TODAY)).toBe(
      "14 seit 20. Nov.",
    );
    expect(levelDropLabel(drop!, TODAY)).toBe("14 Punkte weniger seit gestern");
    expect(levelDropLabel({ ...drop!, points: 1 }, TODAY)).toBe(
      "1 Punkt weniger seit gestern",
    );
  });

  it("has no fall after a done unit or outside the Level", () => {
    expect(levelDrop(level({ missesInARow: 0 }))).toBeNull();
    expect(levelDrop(level({ mode: "streak" }))).toBeNull();
  });

  it("explains a row from the second miss on, without numbers", () => {
    expect(levelRowNote(level({ missesInARow: 1 }))).toBeNull();
    expect(levelRowNote(level())).toBe(
      "Zweimal in Folge kostet extra. Einmal auslassen ist okay, dranbleiben zählt.",
    );
    expect(levelRowNote(level({ missesInARow: 3 }))).toMatch(/^Mehrmals/);
  });

  it("encourages on Heute after a miss", () => {
    expect(levelTodayHint(level({ missesInARow: 0 }))).toBeNull();
    expect(levelTodayHint(level({ missesInARow: 1 }))).toBe(
      "Einmal verpasst ist kein Problem. Heute erledigt, und es geht wieder aufwärts.",
    );
  });

  it("says the gain of a completion, if any", () => {
    expect(levelGainNote(level({ levelIfDone: 66 }))).toBe("Level 62 → 66");
    expect(levelGainNote(level({ levelIfDone: 62 }))).toBeNull();
    expect(levelGainNote(level())).toBeNull();
  });

  it("lists the last steps newest first, naming a row", () => {
    expect(levelRows(level().levelSteps!, 3)).toEqual([
      {
        day: "2026-12-03",
        text: "Verpasst, zweimal in Folge",
        from: 72,
        to: 62,
      },
      { day: "2026-12-02", text: "Verpasst", from: 76, to: 72 },
      { day: "2026-12-01", text: "Erledigt", from: 75, to: 76 },
    ]);
  });
});
