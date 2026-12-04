import { describe, expect, it } from "vitest";
import { aHabit, aTodo } from "../test/builders";
import { emptyWhen } from "./routine-cue";
import {
  habitChanges,
  todoChanges,
  type HabitFields,
  type TodoFields,
} from "./editor-changes";

const todo = aTodo({
  title: "Steuer",
  scheduledDate: "2026-10-02",
  plannedDurationMinutes: 30,
});
/** The form as `todo` fills it. */
const asLoaded: TodoFields = {
  title: "Steuer",
  date: "2026-10-02",
  time: "",
  duration: 30,
  parentId: null,
  categoryId: null,
  why: "",
  periodStart: "",
  periodEnd: "",
  goalHabitId: null,
  goalTarget: "",
  weeklyTarget: "",
  color: null,
  icon: null,
  targetDate: "",
  targetKind: "event",
};
const base = {
  title: "Steuer",
  scheduledDate: "2026-10-02",
  timeOfDay: null,
  plannedDurationMinutes: 30,
};

describe("todoChanges", () => {
  it("sends only title, day, time and duration for an untouched quest", () => {
    expect(todoChanges(asLoaded, todo)).toEqual(base);
  });

  it("adds the reason, category and place only when they changed", () => {
    expect(
      todoChanges(
        { ...asLoaded, why: "  weil ", categoryId: 4, parentId: 9 },
        todo,
      ),
    ).toEqual({ ...base, why: "weil", categoryId: 4, parentId: 9 });
    expect(todoChanges(asLoaded, { ...todo, why: "alt" })).toEqual({
      ...base,
      why: null,
    });
  });

  it("sends campaign colour, icon and weekly goal at the top only", () => {
    const fields = { ...asLoaded, color: "teal", weeklyTarget: "2" };
    expect(todoChanges(fields, todo)).toEqual({
      ...base,
      color: "teal",
      weeklyTargetMinutes: 120,
    });
    expect(todoChanges({ ...fields, parentId: 9 }, todo)).toEqual({
      ...base,
      parentId: 9,
    });
  });

  it("sends a target date with its kind, and clears both together", () => {
    const fields = { ...asLoaded, targetDate: "2027-07-03" };
    expect(todoChanges(fields, todo)).toEqual({
      ...base,
      targetDate: "2027-07-03",
      targetKind: "event",
    });
    const dated = { ...todo, targetDate: "2027-07-03", targetKind: "event" as const };
    expect(
      todoChanges({ ...fields, targetKind: "deadline" }, dated),
    ).toEqual({ ...base, targetKind: "deadline" });
    expect(todoChanges({ ...asLoaded, targetKind: "deadline" }, dated)).toEqual(
      { ...base, targetDate: null, targetKind: null },
    );
    // Below another quest it carries none, as colour and goal.
    expect(todoChanges({ ...fields, parentId: 9 }, todo)).toEqual({
      ...base,
      parentId: 9,
    });
  });

  it("validates the goal and the shared quest rules", () => {
    expect(() =>
      todoChanges({ ...asLoaded, goalHabitId: 3, goalTarget: "0" }, todo),
    ).toThrow("Die Sollmenge muss eine ganze Zahl ab 1 sein.");
    expect(() =>
      todoChanges({ ...asLoaded, date: "", time: "09:00" }, todo),
    ).toThrow("Ein fester Termin braucht einen Tag.");
    expect(
      todoChanges({ ...asLoaded, goalHabitId: 3, goalTarget: "5" }, todo),
    ).toEqual({ ...base, goalHabitId: 3, goalTarget: 5 });
  });
});

const habit = aHabit();
const habitAsLoaded: HabitFields = {
  title: "Joggen",
  isActive: true,
  campaignId: null,
  duration: "",
  when: emptyWhen(),
  categoryId: null,
  why: "",
};

describe("habitChanges", () => {
  it("sends nothing for an untouched daily", () => {
    expect(habitChanges(habitAsLoaded, habit)).toEqual({});
  });

  it("sends each changed field on its own", () => {
    expect(
      habitChanges(
        {
          ...habitAsLoaded,
          title: " Laufen ",
          isActive: false,
          campaignId: 2,
          duration: "20",
          when: { ...emptyWhen(), choice: "time", timeOfDay: "07:30" },
        },
        habit,
      ),
    ).toEqual({
      title: "Laufen",
      isActive: false,
      campaignId: 2,
      plannedDurationMinutes: 20,
      timeOfDay: "07:30",
    });
    expect(
      habitChanges(habitAsLoaded, { ...habit, timeOfDay: "07:30" }),
    ).toEqual({ timeOfDay: null });
  });

  it("sends a new Wann? with null for the value it replaces", () => {
    expect(
      habitChanges(
        { ...habitAsLoaded, when: { ...emptyWhen(), choice: "habit", cueHabitId: 3 } },
        { ...habit, timeOfDay: "07:30" },
      ),
    ).toEqual({ timeOfDay: null, cueHabitId: 3 });
    expect(
      habitChanges(
        { ...habitAsLoaded, when: { ...emptyWhen(), choice: "text", cueText: "nach X" } },
        { ...habit, cueHabitId: 3 },
      ),
    ).toEqual({ cueHabitId: null, cueText: "nach X" });
    expect(
      habitChanges(habitAsLoaded, { ...habit, cueText: "nach X" }),
    ).toEqual({ cueText: null });
  });

  it("refuses an empty title", () => {
    expect(() => habitChanges({ ...habitAsLoaded, title: " " }, habit)).toThrow(
      "Der Titel muss 1 bis 200 Zeichen enthalten.",
    );
  });
});

describe("Fokus-Sperre in the editor", () => {
  it("sends the quest's choice only when it changed", () => {
    expect(todoChanges({ ...asLoaded, focusBlock: "default" }, todo)).toEqual(
      base,
    );
    expect(todoChanges({ ...asLoaded, focusBlock: "always" }, todo)).toEqual({
      ...base,
      focusBlock: "always",
    });
    expect(
      todoChanges(
        { ...asLoaded, focusBlock: "default" },
        { ...todo, focusBlock: "never" },
      ),
    ).toEqual({ ...base, focusBlock: "default" });
  });

  it("sends the daily's choice only when it changed", () => {
    expect(
      habitChanges({ ...habitAsLoaded, focusBlock: "default" }, habit),
    ).toEqual({});
    expect(
      habitChanges({ ...habitAsLoaded, focusBlock: "never" }, habit),
    ).toEqual({ focusBlock: "never" });
  });
});
