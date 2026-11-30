import { describe, expect, it } from "vitest";
import { aHabit } from "../test/builders";
import {
  absenceDailies,
  absenceInput,
  absenceRows,
  earliestStart,
} from "./absence";

const TODAY = "2026-11-26";
const lesen = aHabit({ id: 1, title: "Lesen" });
const meditieren = aHabit({
  id: 2,
  title: "Meditieren",
  progressMode: "streak",
  difficulty: "hardcore",
});
const pausiert = aHabit({ id: 3, title: "Pausiert", isActive: false });

describe("absenceDailies", () => {
  it("lists the active Dailies; Hardcore ones only from tomorrow", () => {
    expect(absenceDailies([lesen, meditieren, pausiert], TODAY, TODAY)).toEqual(
      [
        { id: 1, title: "Lesen", hardcore: false, blocked: false },
        { id: 2, title: "Meditieren", hardcore: true, blocked: true },
      ],
    );
    expect(absenceDailies([meditieren], "2026-11-27", TODAY)[0]!.blocked).toBe(
      false,
    );
  });
});

describe("absenceInput", () => {
  const dailies = absenceDailies([lesen, meditieren], TODAY, TODAY);
  it("sends the ticked Dailies, never a blocked one", () => {
    expect(
      absenceInput(
        { from: TODAY, to: "2026-11-28", habitIds: [1, 2] },
        dailies,
        TODAY,
      ),
    ).toEqual({ from: TODAY, to: "2026-11-28", habitIds: [1] });
  });

  it.each([
    [
      { from: TODAY, to: "2026-11-25", habitIds: [1] },
      "Der letzte Tag liegt vor dem ersten.",
    ],
    [
      { from: "2026-11-18", to: TODAY, habitIds: [1] },
      "Eine Auszeit beginnt höchstens 7 Tage zurück.",
    ],
    [{ from: TODAY, to: TODAY, habitIds: [2] }, "Wähle mindestens ein Daily."],
    [
      { from: "", to: TODAY, habitIds: [1] },
      "Bitte wähle den ersten und den letzten Tag.",
    ],
  ])("refuses %o in plain words", (form, message) => {
    expect(() => absenceInput(form, dailies, TODAY)).toThrow(message);
  });

  it("starts at most 7 days back", () => {
    expect(earliestStart(TODAY)).toBe("2026-11-19");
  });
});

describe("absenceRows", () => {
  const rows = absenceRows(
    [
      { id: 1, from: "2026-11-24", to: "2026-11-28", habitIds: [1, 2] },
      { id: 2, from: TODAY, to: TODAY, habitIds: [1] },
      { id: 3, from: "2026-11-30", to: "2026-12-02", habitIds: [2] },
      { id: 4, from: "2026-11-10", to: "2026-11-12", habitIds: [1] },
      { id: 5, from: "2026-11-15", to: "2026-11-20", habitIds: [1] },
    ],
    [lesen, meditieren, pausiert],
    TODAY,
  );
  const byId = (id: number) => rows.find((row) => row.absence.id === id);

  it("shows the coming, running and recent ones, the latest start first", () => {
    expect(rows.map((row) => row.absence.id)).toEqual([3, 2, 1, 5]);
  });

  it("says when and for which Dailies", () => {
    expect(byId(1)).toMatchObject({
      days: "24.–28. Nov.",
      state: "läuft bis Sa., 28. Nov.",
      dailies: "Alle Dailies",
    });
    expect(byId(3)).toMatchObject({
      days: "30. Nov. – 2. Dez.",
      state: "ab Mo., 30. Nov.",
      dailies: "Meditieren",
    });
    expect(byId(5)!.state).toBe("vorbei");
  });

  it("ends early only what runs since before today; deletes within 7 days", () => {
    expect(byId(1)).toMatchObject({ canEndEarly: true, canDelete: true });
    expect(byId(2)).toMatchObject({ canEndEarly: false, canDelete: true });
    expect(byId(3)).toMatchObject({ canEndEarly: false, canDelete: true });
    // Started 11 days ago: it stays.
    expect(byId(5)).toMatchObject({ canEndEarly: false, canDelete: false });
  });
});
