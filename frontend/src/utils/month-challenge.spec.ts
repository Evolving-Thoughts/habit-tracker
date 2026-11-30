import { describe, expect, it } from "vitest";
import { aMonthChallenge as challenge } from "../test/builders";
import {
  canKeepAgain,
  adoptionMessage,
  adoptionResult,
  adoptionTitle,
  barShare,
  barText,
  canPrepareNext,
  daysLeftInMonth,
  emptyLine,
  monthName,
  offerNextFirst,
  monthTitle,
  nextMonthKey,
  progressLine,
  questionOf,
  resultLabel,
  runLine,
  statusLine,
} from "./month-challenge";

describe("month challenge words", () => {
  it("says where a running challenge stands", () => {
    expect(progressLine(challenge())).toBe(
      "Tag 12 · 11 von 12 geschafft · noch 18",
    );
    // Before anything was decided there is nothing to count against.
    expect(
      progressLine(challenge({ day: 1, done: 0, missed: 0, remaining: 19 })),
    ).toBe("Tag 1 · noch 19");
    expect(
      progressLine(challenge({ day: 30, done: 29, missed: 1, remaining: 0 })),
    ).toBe("Tag 30 · 29 von 30 geschafft");
  });

  it("names the challenge in its run's meta line on Heute", () => {
    expect(
      runLine(challenge({ day: 2, done: 0, missed: 0, remaining: 4 })),
    ).toBe("Monats-Challenge · Tag 2 · noch 4");
    expect(runLine(challenge())).toBe(
      "Monats-Challenge · Tag 12 · 11 von 12 geschafft · noch 18",
    );
    expect(
      runLine(challenge({ day: null, done: 0, missed: 0, remaining: 0 })),
    ).toBe("Monats-Challenge");
  });

  it("names the result honestly once closed", () => {
    const done = challenge({
      status: "succeeded",
      day: null,
      done: 30,
      missed: 0,
      remaining: 0,
      percent: 100,
    });
    expect(statusLine(done)).toBe("Geschafft · 30 von 30");
    expect(resultLabel(done)).toBe("Geschafft");
    const short = challenge({
      status: "finished",
      day: null,
      done: 27,
      missed: 3,
      remaining: 0,
      percent: 90,
    });
    expect(statusLine(short)).toBe("90 % geschafft (27 von 30)");
    expect(resultLabel(short)).toBe("90 %");
    expect(
      statusLine(
        challenge({
          status: "ended",
          day: null,
          endedAt: "2026-11-14T19:00:00.000Z",
          done: 1,
          missed: 1,
          remaining: 0,
          total: 2,
        }),
      ),
    ).toBe("Beendet am 14. Nov. · 1 von 2 geschafft");
    expect(
      statusLine(
        challenge({ status: "upcoming", startDate: "2026-12-01", total: 31 }),
      ),
    ).toBe("Ab 1. Dez. · 31 Läufe fällig");
  });

  it("asks to keep a Daily made for the challenge with its honest result", () => {
    const question = { id: 4, title: "Sport", month: "2026-12" };
    expect(adoptionTitle("Sport")).toBe("„Sport“ in den Alltag übernehmen?");
    expect(
      adoptionResult({ ...question, done: 27, due: 30, percent: 90 }),
    ).toBe("Dezember: 90 % geschafft (27 von 30)");
    expect(
      adoptionResult({ ...question, done: 31, due: 31, percent: 100 }),
    ).toBe("Dezember geschafft: alle 31");
    expect(adoptionResult({ ...question, done: 0, due: 0, percent: 0 })).toBe(
      "Dezember: nichts war fällig",
    );
    expect(
      questionOf(
        challenge({
          id: 4,
          status: "finished",
          done: 27,
          total: 30,
          percent: 90,
        }),
      ),
    ).toEqual({
      id: 4,
      title: "Sport",
      month: "2026-11",
      done: 27,
      due: 30,
      percent: 90,
    });
    expect(adoptionMessage("kept", "Sport")).toBe(
      "„Sport“ bleibt ein Daily und steht jetzt bei den anderen.",
    );
    expect(adoptionMessage("retired", "Sport")).toBe(
      "„Sport“ ist pausiert und ausgeblendet. Bei der Challenge kannst du es doch noch behalten.",
    );
  });

  it("fills the bar by the done share and reads it out", () => {
    expect(barShare(challenge())).toBeCloseTo(36.67, 1);
    expect(barShare(challenge({ total: 0, done: 0 }))).toBe(0);
    expect(barText(challenge())).toBe("11 von 30 Läufen geschafft");
  });

  it("knows its months and when the next one can be set", () => {
    expect(monthName("2026-11")).toBe("November");
    expect(monthTitle("2026-03")).toBe("März 2026");
    expect(nextMonthKey("2026-11")).toBe("2026-12");
    expect(nextMonthKey("2026-12")).toBe("2027-01");
    expect(canPrepareNext("2026-11-15")).toBe(false);
    expect(canPrepareNext("2026-11-16")).toBe(true);
    expect(daysLeftInMonth("2026-11-23")).toBe(8);
    expect(daysLeftInMonth("2028-02-01")).toBe(29);
  });

  it("offers next month first from the 16th, if it is still free", () => {
    expect(offerNextFirst("2026-11-15", false)).toBe(false);
    expect(offerNextFirst("2026-11-16", false)).toBe(true);
    expect(offerNextFirst("2026-11-30", false)).toBe(true);
    expect(offerNextFirst("2026-11-20", true)).toBe(false);
  });

  it("words the empty card by the days left, today included", () => {
    const lead = "Ein Daily, einen ganzen Monat lang in seinem Rhythmus.";
    expect(emptyLine("2026-11-15", false)).toBe(
      `${lead} Wähle eins für November.`,
    );
    expect(emptyLine("2026-11-16", true)).toBe(
      `${lead} Der November hat nur noch 15 Tage – wähle eins für Dezember.`,
    );
    expect(emptyLine("2026-11-25", true)).toBe(
      `${lead} Der November hat nur noch 6 Tage – wähle eins für Dezember.`,
    );
    // The last day of the month is one day; December leads to January.
    expect(emptyLine("2026-12-31", true)).toBe(
      `${lead} Der Dezember hat nur noch 1 Tag – wähle eins für Januar.`,
    );
    expect(emptyLine("2028-02-16", true)).toBe(
      `${lead} Der Februar hat nur noch 14 Tage – wähle eins für März.`,
    );
  });
});

describe('canKeepAgain: "Doch als Daily behalten"', () => {
  it("offers it for a closed challenge whose Daily was retired and still exists", () => {
    expect(
      canKeepAgain(
        challenge({ status: "ended", adoption: "retired", habitId: 7 }),
      ),
    ).toBe(true);
    expect(
      canKeepAgain(
        challenge({ status: "finished", adoption: "retired", habitId: 7 }),
      ),
    ).toBe(true);
  });

  it("not while it runs, once kept, or when the Daily is gone", () => {
    expect(
      canKeepAgain(
        challenge({ status: "running", adoption: "retired", habitId: 7 }),
      ),
    ).toBe(false);
    expect(
      canKeepAgain(
        challenge({ status: "ended", adoption: "kept", habitId: 7 }),
      ),
    ).toBe(false);
    expect(
      canKeepAgain(
        challenge({ status: "ended", adoption: "retired", habitId: null }),
      ),
    ).toBe(false);
  });
});
