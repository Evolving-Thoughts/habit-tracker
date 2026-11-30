import { describe, expect, it } from "vitest";
import { aHabit } from "../test/builders";
import type { HabitResponse } from "../types/habit";
import type { Difficulty } from "../types/streak";
import {
  heldQuestion,
  heldQueue,
  heldResult,
  type HeldHabit,
} from "./held-series";

const TODAY = "2026-11-26";

function held(
  from: Difficulty,
  keepDifficulty: Difficulty | null,
  over: Partial<HabitResponse["streak"]> = {},
  since = "2026-11-25",
): HeldHabit {
  return aHabit({
    id: 4,
    title: "Lesen",
    streak: {
      mode: "streak",
      difficulty: from,
      current: 23,
      best: 30,
      unit: from === "relaxed" ? "weeks" : "runs",
      held: { since, from, keepDifficulty },
      ...over,
    },
  }) as HeldHabit;
}

describe("heldQueue", () => {
  it("asks about the held series only, the oldest break first", () => {
    const first = held("adventure", "relaxed", {}, "2026-11-20");
    const second = { ...held("hardcore", "adventure"), id: 5 };
    expect(
      heldQueue([second, aHabit({ id: 6 }), first]).map((h) => h.id),
    ).toEqual([4, 5]);
  });
});

describe("heldQuestion", () => {
  it("from Hardcore: keep on Abenteuer, the Hardcore status goes", () => {
    const question = heldQuestion(held("hardcore", "adventure"), TODAY);
    expect(question.title).toBe("Deine Serie bei „Lesen“");
    expect(question.lead).toBe(
      "„Lesen“ ist gestern ausgefallen. Auf Hardcore endet damit deine Serie: 23 in Folge.",
    );
    expect(question.keep).toEqual({
      difficulty: "adventure",
      label: "Auf Abenteuer weitermachen, Serie behalten",
    });
    expect(question.note).toContain("Der Hardcore-Status geht verloren");
    expect(question.toLevel).toBe(false);
  });

  it("from Abenteuer: keep on Entspannt, which counts whole weeks", () => {
    const question = heldQuestion(
      held("adventure", "relaxed", {}, "2026-11-23"),
      TODAY,
    );
    expect(question.lead).toBe(
      "„Lesen“ ist am Mo., 23. Nov. ausgefallen, und kein Joker fängt das auf. Deine Serie würde enden: 23 in Folge.",
    );
    expect(question.keep?.label).toBe(
      "Auf Entspannt weitermachen, Serie behalten",
    );
    expect(question.note).toContain("Einmal pro Woche darfst du aussetzen.");
  });

  it("from Entspannt: end, or switch to the level", () => {
    const question = heldQuestion(
      held("relaxed", null, { current: 6 }, "2026-11-22"),
      TODAY,
    );
    expect(question.lead).toBe(
      "„Lesen“ ist in der Woche 16.–22. Nov. öfter als einmal ausgefallen. Damit würde deine Serie enden: 6 Wochen in Folge.",
    );
    expect(question.keep).toBeNull();
    expect(question.toLevel).toBe(true);
    expect(question.note).toContain(
      "Entspannt ist die leichteste Schwierigkeit.",
    );
  });

  it("offers the level too when no easier difficulty keeps it", () => {
    const question = heldQuestion(held("adventure", null), TODAY);
    expect(question.toLevel).toBe(true);
    expect(question.note).toContain(
      "Auch eine leichtere Schwierigkeit hält diese Serie nicht.",
    );
  });

  it("never blames: no word of failure in any of them", () => {
    for (const question of [
      heldQuestion(held("hardcore", "adventure"), TODAY),
      heldQuestion(held("adventure", "relaxed"), TODAY),
      heldQuestion(held("relaxed", null), TODAY),
    ])
      expect(`${question.lead} ${question.note}`).not.toMatch(
        /versäumt|versagt|leider|nicht geschafft|Schuld/i,
      );
  });
});

describe("heldResult", () => {
  const answer = (streak: Partial<HabitResponse["streak"]>) =>
    aHabit({
      title: "Lesen",
      streak: { current: 23, best: 30, unit: "runs", ...streak },
    });
  it("says what the answer did", () => {
    expect(heldResult("keep", answer({ difficulty: "adventure" }))).toBe(
      "„Lesen“ zählt jetzt auf Abenteuer weiter: 23 in Folge.",
    );
    expect(heldResult("end", answer({ current: 0 }))).toBe(
      "„Lesen“ fängt eine neue Serie an. Deine beste bleibt bei 30.",
    );
    expect(heldResult("level", answer({ mode: "level", level: 64 }))).toBe(
      "„Lesen“ zeigt jetzt das Level: 64.",
    );
  });
});
