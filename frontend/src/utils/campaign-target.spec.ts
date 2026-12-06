import { describe, expect, it } from "vitest";
import {
  campaignDateLabel,
  campaignTargetFacts,
  campaignTodayLabel,
  type CampaignTargetSource,
} from "./campaign-target";

const TODAY = "2026-12-04";

const source = (
  fields: Partial<CampaignTargetSource> = {},
): CampaignTargetSource => ({
  targetDate: "2027-07-03",
  targetKind: "event",
  createdOn: "2026-11-01",
  completed: false,
  weeklyTargetMinutes: null,
  progress: { percentage: 0, todoCount: 0, doneCount: 0 },
  ...fields,
});

const facts = (fields: Partial<CampaignTargetSource> = {}, today = TODAY) =>
  campaignTargetFacts(source(fields), today);

describe("campaignTargetFacts", () => {
  it("has nothing to say without a target date", () => {
    expect(facts({ targetDate: null, targetKind: null })).toBeNull();
  });

  describe("the date line", () => {
    it.each(["event", "deadline"] as const)(
      "counts the days while more than one is left (%s)",
      (targetKind) => {
        expect(facts({ targetKind })).toMatchObject({
          when: "ahead",
          daysLeft: 211,
          line: "Noch 211 Tage bis 3. Juli",
        });
        expect(facts({ targetKind, targetDate: "2026-12-06" })?.line).toBe(
          "Noch 2 Tage bis 6. Dezember",
        );
      },
    );

    it.each([
      ["event", "tomorrow", "2026-12-05", "Morgen ist es so weit"],
      ["deadline", "tomorrow", "2026-12-05", "Frist morgen"],
      ["event", "today", "2026-12-04", "Heute ist der Tag"],
      ["deadline", "today", "2026-12-04", "Frist heute"],
      ["event", "past", "2026-12-03", "Zieldatum war am 3. Dezember"],
      ["deadline", "past", "2026-07-03", "Zieldatum war am 3. Juli"],
    ] as const)("%s %s: %s", (targetKind, when, targetDate, line) => {
      expect(facts({ targetKind, targetDate })).toMatchObject({ when, line });
    });
  });

  describe("Stand", () => {
    it("sets the share done against the share of time gone", () => {
      // 1 Nov to 31 Dec is 60 days; 4 Dec is day 33.
      expect(
        facts({
          targetDate: "2026-12-31",
          progress: { percentage: 38, todoCount: 8, doneCount: 3 },
        })?.stand,
      ).toBe("38 % erledigt, 55 % der Zeit vorbei");
    });

    it("rounds and starts at nothing on the first day", () => {
      expect(
        facts({
          createdOn: TODAY,
          targetDate: "2026-12-14",
          progress: { percentage: 33.333, todoCount: 3, doneCount: 1 },
        })?.stand,
      ).toBe("33 % erledigt, 0 % der Zeit vorbei");
    });

    it("counts all the time as gone on the day itself", () => {
      expect(
        facts({
          createdOn: TODAY,
          targetDate: TODAY,
          progress: { percentage: 100, todoCount: 2, doneCount: 2 },
        })?.stand,
      ).toBe("100 % erledigt, 100 % der Zeit vorbei");
    });

    it("stays away without quests, once past and once completed", () => {
      expect(facts()?.stand).toBeNull();
      const withQuests = { progress: { percentage: 50, todoCount: 2, doneCount: 1 } };
      expect(facts({ ...withQuests, targetDate: "2026-12-01" })?.stand).toBeNull();
      expect(facts({ ...withQuests, completed: true })?.stand).toBeNull();
    });
  });

  describe("Tempo", () => {
    it("adds up the weekly goal up to the date", () => {
      // 210 days are 30 weeks, at 3 hours each.
      expect(
        facts({ targetDate: "2027-07-02", weeklyTargetMinutes: 180 })?.tempo,
      ).toBe("Bis zum Ziel etwa 90 Std. bei 3 Std. pro Woche");
      expect(
        facts({ targetDate: "2026-12-18", weeklyTargetMinutes: 90 })?.tempo,
      ).toBe("Bis zum Ziel etwa 3 Std. bei 1 Std. 30 Min. pro Woche");
    });

    it("says minutes when less than an hour is left to do", () => {
      expect(
        facts({ targetDate: "2026-12-05", weeklyTargetMinutes: 120 })?.tempo,
      ).toBe("Bis zum Ziel etwa 15 Min. bei 2 Std. pro Woche");
    });

    it("prefers the weekly goal over the open quests", () => {
      expect(
        facts({
          weeklyTargetMinutes: 60,
          progress: { percentage: 0, todoCount: 5, doneCount: 0 },
        })?.tempo,
      ).toMatch(/^Bis zum Ziel/);
    });

    it.each([
      // 14 quests in 14 weeks.
      [14, "2027-03-12", "Noch 14 Quests, etwa eine pro Woche"],
      // 12 quests in 4 weeks.
      [12, "2027-01-01", "Noch 12 Quests, etwa 3 pro Woche"],
      // 5 quests in 10 weeks.
      [5, "2027-02-12", "Noch 5 Quests, etwa eine alle 2 Wochen"],
      // 3 quests in 12 weeks.
      [3, "2027-02-26", "Noch 3 Quests, etwa eine alle 4 Wochen"],
      // 6 quests in 2 days.
      [6, "2026-12-06", "Noch 6 Quests, etwa 3 pro Tag"],
      [1, "2027-03-12", "Noch eine Quest"],
    ])("paces %i open quests until %s", (open, targetDate, tempo) => {
      expect(
        facts({
          targetDate,
          progress: { percentage: 25, todoCount: open + 2, doneCount: 2 },
        })?.tempo,
      ).toBe(tempo);
    });

    it("drops the line without open quests", () => {
      expect(facts()?.tempo).toBeNull();
      expect(
        facts({ progress: { percentage: 100, todoCount: 4, doneCount: 4 } })
          ?.tempo,
      ).toBeNull();
    });

    it("stays away on the day itself, once past and once completed", () => {
      const fields = { weeklyTargetMinutes: 60 };
      expect(facts({ ...fields, targetDate: TODAY })?.tempo).toBeNull();
      expect(facts({ ...fields, targetDate: "2026-11-30" })?.tempo).toBeNull();
      expect(facts({ ...fields, completed: true })?.tempo).toBeNull();
    });
  });
});

describe("labels of a target date", () => {
  it("names it in the Kalender by its kind", () => {
    expect(campaignDateLabel({ title: "Triathlon", kind: "event" })).toBe(
      "Ereignis: Triathlon",
    );
    expect(campaignDateLabel({ title: "Bericht", kind: "deadline" })).toBe(
      "Frist: Bericht",
    );
  });

  it("names it on Heute", () => {
    expect(campaignTodayLabel({ title: "Triathlon", kind: "event" })).toBe(
      "Heute: Triathlon",
    );
    expect(campaignTodayLabel({ title: "Bericht", kind: "deadline" })).toBe(
      "Frist heute: Bericht",
    );
  });
});
