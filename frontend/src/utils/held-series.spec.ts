import { describe, expect, it } from "vitest";
import { aHabit } from "../test/builders";
import type { HabitResponse } from "../types/habit";
import type { StreakLevel } from "../types/streak";
import { heldQuestion, heldQueue, heldResult, type HeldHabit } from "./held-series";

const TODAY = "2026-11-26";

function held(
  from: StreakLevel,
  keepLevel: StreakLevel | null,
  over: Partial<HabitResponse["streak"]> = {},
  since = "2026-11-25",
): HeldHabit {
  return aHabit({
    id: 4,
    title: "Lesen",
    streak: {
      mode: "streak",
      level: from,
      current: 23,
      best: 30,
      unit: from === "easy" ? "weeks" : "runs",
      held: { since, from, keepLevel },
      ...over,
    },
  }) as HeldHabit;
}

describe("heldQueue", () => {
  it("asks about the held series only, the oldest break first", () => {
    const first = held("normal", "easy", {}, "2026-11-20");
    const second = { ...held("strict", "normal"), id: 5 };
    expect(heldQueue([second, aHabit({ id: 6 }), first]).map((h) => h.id)).toEqual([4, 5]);
  });
});

describe("heldQuestion", () => {
  it("from Streng: keep on Normal, the Streng status goes", () => {
    const question = heldQuestion(held("strict", "normal"), TODAY);
    expect(question.title).toBe("Deine Serie bei „Lesen“");
    expect(question.lead).toBe(
      "„Lesen“ ist gestern ausgefallen. Auf Streng endet damit deine Serie: 23 in Folge.",
    );
    expect(question.keep).toEqual({
      level: "normal",
      label: "Auf Normal weitermachen, Serie behalten",
    });
    expect(question.note).toContain("Der Streng-Status geht verloren");
    expect(question.strength).toBe(false);
  });

  it("from Normal: keep on Locker, which counts whole weeks", () => {
    const question = heldQuestion(held("normal", "easy", {}, "2026-11-23"), TODAY);
    expect(question.lead).toBe(
      "„Lesen“ ist zweimal in Folge ausgefallen, zuletzt am Mo., 23. Nov. Zwei Ausfälle in Folge fängt kein Joker auf, deine Serie würde enden: 23 in Folge.",
    );
    expect(question.keep?.label).toBe("Auf Locker weitermachen, Serie behalten");
    expect(question.note).toContain("Einmal pro Woche darfst du aussetzen.");
  });

  it("from Locker: end, or switch to the strength", () => {
    const question = heldQuestion(
      held("easy", null, { current: 6 }, "2026-11-22"),
      TODAY,
    );
    expect(question.lead).toBe(
      "„Lesen“ ist in der Woche 16.–22. Nov. öfter als einmal ausgefallen. Damit würde deine Serie enden: 6 Wochen in Folge.",
    );
    expect(question.keep).toBeNull();
    expect(question.strength).toBe(true);
    expect(question.note).toContain("Locker ist die leichteste Stufe.");
  });

  it("offers the strength too when no easier level keeps it", () => {
    const question = heldQuestion(held("normal", null), TODAY);
    expect(question.strength).toBe(true);
    expect(question.note).toContain("Auch eine leichtere Stufe hält diese Serie nicht.");
  });

  it("never blames: no word of failure in any of them", () => {
    for (const question of [
      heldQuestion(held("strict", "normal"), TODAY),
      heldQuestion(held("normal", "easy"), TODAY),
      heldQuestion(held("easy", null), TODAY),
    ])
      expect(`${question.lead} ${question.note}`).not.toMatch(/versäumt|versagt|leider|nicht geschafft|Schuld/i);
  });
});

describe("heldResult", () => {
  const answer = (streak: Partial<HabitResponse["streak"]>) =>
    aHabit({ title: "Lesen", streak: { current: 23, best: 30, unit: "runs", ...streak } });
  it("says what the answer did", () => {
    expect(heldResult("keep", answer({ level: "normal" }))).toBe(
      "„Lesen“ zählt jetzt auf Normal weiter: 23 in Folge.",
    );
    expect(heldResult("end", answer({ current: 0 }))).toBe(
      "„Lesen“ fängt eine neue Serie an. Deine beste bleibt bei 30.",
    );
    expect(heldResult("strength", answer({ mode: "strength", strength: 64 }))).toBe(
      "„Lesen“ zeigt jetzt die Stärke: 64.",
    );
  });
});
