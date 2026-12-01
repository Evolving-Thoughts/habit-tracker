import { describe, expect, it } from "vitest";
import {
  aDayPlanner,
  aMonthChallenge,
  aPlannerHabit,
  aPlannerTodo,
} from "../test/builders";
import type {
  DayPlannerHabitItem,
  DayPlannerResponse,
  DayPlannerTodoItem,
} from "../types/day-planner";
import type { MonthChallenge } from "../types/month-challenge";
import {
  CHALLENGE_EVENING_MINUTES,
  DEFAULT_APPOINTMENT_MINUTES,
  arrangeToday,
  chainIndents,
  challengeEveningAt,
  currentItem,
  formatDayHeading,
  formatDuration,
  formatWindow,
  nextChangeAt,
  soonAppointment,
  withDayOrder,
} from "./today-agenda";
import {
  entryKey,
  isItem,
  plannerEntry,
  todayRead,
  withEventDone,
  type ItemEntry,
  type QuestEntry,
  type RunEntry,
  type TodayRead,
} from "./day-entry";

/* Today's entries, built from Heute's read; a quest without a Soll. */
const todo = (overrides: Partial<DayPlannerTodoItem> = {}) =>
  plannerEntry(
    aPlannerTodo({ plannedDurationMinutes: null, ...overrides }),
  ) as QuestEntry;
const habit = (overrides: Partial<DayPlannerHabitItem> = {}) =>
  plannerEntry(aPlannerHabit(overrides)) as RunEntry;
/** Today's read with these entries, then its events (`todayRead`). */
const planner = (
  items: ItemEntry[],
  events: (Omit<
    DayPlannerResponse["externalEvents"][number],
    "dayPosition" | "done"
  > & { done?: boolean })[] = [],
): TodayRead => {
  const read = todayRead(
    aDayPlanner({
      externalEvents: events.map((event) => ({
        dayPosition: null,
        done: false,
        ...event,
      })),
    }),
  );
  return { ...read, entries: [...items, ...read.entries] };
};
const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const monthChallenge = (change: Partial<MonthChallenge> = {}) =>
  aMonthChallenge({
    month: "2026-10",
    startDate: "2026-10-01",
    endDate: "2026-10-31",
    day: 2,
    days: 31,
    done: 1,
    missed: 0,
    remaining: 30,
    total: 31,
    percent: 3,
    todayRun: "open",
    todayOccurrenceId: 70,
    ...change,
  });

describe("arrangeToday", () => {
  it("keeps the manually ordered head in focus before or after its appointment", () => {
    const early = todo({ timeOfDay: "10:00", dayPosition: 0 });
    const late = habit({ timeOfDay: "14:30", dayPosition: 1 });
    const day = planner([early, late, todo({ todoId: 3, dayPosition: 2 })]);
    expect(arrangeToday(day, at(9)).focus).toBe(early);
    expect(arrangeToday(day, at(14, 32)).focus).toBe(early);
  });
  it("puts the head of the order into focus, whatever the clock says", () => {
    const first = todo({ todoId: 1, title: "Erstes" });
    const second = habit({ occurrenceId: 2, title: "Zweites" });
    const later = todo({ todoId: 3, title: "Termin", timeOfDay: "15:00" });
    const agenda = arrangeToday(planner([later, first, second]), at(9));
    expect(agenda.focus).toBe(first);
    expect(agenda.queue).toEqual([first, second]);
    // The appointment waits in the list by its time; it is still ahead.
    expect(agenda.appointments.map((entry) => entry.time)).toEqual(["15:00"]);
    expect(agenda.appointments[0]!.past).toBe(false);
    expect(agenda.nextAppointment?.time).toBe("15:00");
  });

  it("lets a running appointment come before the order", () => {
    const first = todo({ todoId: 1, title: "Erstes" });
    const meeting = todo({
      todoId: 2,
      title: "Besprechung",
      timeOfDay: "09:00",
      plannedDurationMinutes: 60,
    });
    const during = arrangeToday(planner([meeting, first]), at(9, 30));
    expect(during.focus).toBe(meeting);
    expect(during.queue).toEqual([first]);
    expect(during.appointments).toEqual([]);
    // Once it is over, the order is back in focus and it stays, as past.
    const after = arrangeToday(planner([meeting, first]), at(10));
    expect(after.focus).toBe(first);
    expect(
      after.appointments.map((entry) => [entry.time, entry.past]),
    ).toEqual([["09:00", true]]);
    expect(after.nextAppointment).toBeNull();
  });

  it("counts an appointment without a duration as half an hour", () => {
    const meeting = todo({ timeOfDay: "09:00" });
    const first = todo({ todoId: 2 });
    expect(arrangeToday(planner([meeting, first]), at(9, 29)).focus).toBe(
      meeting,
    );
    expect(arrangeToday(planner([meeting, first]), at(9, 30)).focus).toBe(
      first,
    );
  });

  it("never lets a coming or a missed appointment stand in for an empty order", () => {
    const missed = todo({ todoId: 1, timeOfDay: "08:00" });
    const next = habit({ occurrenceId: 2, timeOfDay: "18:00" });
    const agenda = arrangeToday(planner([missed, next]), at(12));
    expect(agenda.focus).toBeNull();
    expect(agenda.focusWindow).toBeNull();
    // Both wait in the list: the missed one is over, the next one ahead.
    expect(
      agenda.appointments.map((entry) => [entry.time, entry.past]),
    ).toEqual([
      ["08:00", true],
      ["18:00", false],
    ]);
    expect(agenda.nextAppointment?.time).toBe("18:00");
  });

  it("gives the focus the window of a running appointment", () => {
    const meeting = habit({ timeOfDay: "07:00", plannedDurationMinutes: 20 });
    const agenda = arrangeToday(planner([meeting]), at(7, 5));
    expect(agenda.focus).toBe(meeting);
    expect(agenda.focusWindow).toEqual({ start: at(7), end: at(7, 20) });
  });

  it("lists calendar events with timed items, over once they end", () => {
    const meeting = todo({ timeOfDay: "14:00" });
    const agenda = arrangeToday(
      planner(
        [habit({ title: "Lesen" }), meeting],
        [
          {
            id: 7,
            title: "Zahnarzt",
            start: "2026-10-02T09:00:00Z",
            end: "2026-10-02T10:00:00Z",
          },
        ],
      ),
      at(8),
    );
    // Berlin is UTC+2 on 2 October.
    expect(agenda.appointments.map(({ entry, time }) => [entry.kind, time])).toEqual([
      ["event", "11:00"],
      ["quest", "14:00"],
    ]);
    const later = arrangeToday(
      planner(
        [],
        [
          {
            id: 7,
            title: "Zahnarzt",
            start: "2026-10-02T09:00:00Z",
            end: "2026-10-02T10:00:00Z",
          },
        ],
      ),
      at(12),
    );
    expect(later.appointments[0]!.past).toBe(true);
  });

  it("separates carried-over and resolved items and counts only today", () => {
    const overdue = todo({ todoId: 3, isOverdue: true });
    const done = habit({ occurrenceId: 2, status: "completed" });
    const open = habit({ occurrenceId: 3, timeOfDay: "18:00" });
    const agenda = arrangeToday(planner([overdue, done, open]), at(8));
    expect(agenda.carriedOver).toEqual([overdue]);
    expect(agenda.resolved).toEqual([done]);
    // The daily at 18:00 waits for its turn in the list.
    expect(agenda.focus).toBeNull();
    expect(agenda.queue).toEqual([]);
    expect(agenda.tally).toEqual({
      completed: 1,
      open: 1,
      carriedOver: 1,
      skipped: 0,
    });
  });

  it("puts the item the stopwatch is on into focus, wherever it is stored", () => {
    const first = todo({ todoId: 1, dayPosition: 0 });
    const second = todo({ todoId: 2, dayPosition: 1 });
    const run = habit({ occurrenceId: 2, dayPosition: 2 });
    const day = planner([first, second, run]);
    const onTodo = arrangeToday(day, at(8), "todo-2");
    expect(onTodo.focus).toBe(second);
    // The Turn Rule: the stopwatch holds the focus; what is due stays known.
    expect(onTodo.timed).toBe(second);
    expect(onTodo.due).toBe(first);
    expect(onTodo.list.map(({ entry }) => entry)).toEqual([
      first,
      run,
    ]);
    // A daily's run and a quest with the same number stay apart.
    expect(arrangeToday(day, at(8), "habit-2").focus).toBe(run);
    // The stored order is untouched: without the stopwatch the head is back.
    expect(arrangeToday(day, at(8)).focus).toBe(first);
  });

  it("brings a timed item up out of Nachholen, but never a resolved one", () => {
    const head = todo({ todoId: 1 });
    const overdue = todo({ todoId: 3, isOverdue: true });
    const done = todo({ todoId: 4, status: "completed" });
    const day = planner([overdue, head, done]);
    const agenda = arrangeToday(day, at(8), "todo-3");
    expect(agenda.focus).toBe(overdue);
    expect(agenda.carriedOver).toEqual([]);
    expect(agenda.list).toEqual([{ entry: head, time: null, past: false }]);
    expect(arrangeToday(day, at(8), "todo-4").focus).toBe(head);
    expect(arrangeToday(day, at(8), "todo-99").focus).toBe(head);
  });

  it("has no focus when everything is resolved", () => {
    const agenda = arrangeToday(
      planner([habit({ status: "skipped" })]),
      at(8),
    );
    expect(agenda.focus).toBeNull();
    expect(agenda.queue).toEqual([]);
  });
});

describe("arrangeToday: a Google event ticked off", () => {
  const lunch = {
    id: 5,
    title: "Mittagessen",
    start: "2026-10-02T10:00:00.000Z",
    end: "2026-10-02T11:00:00.000Z",
  };

  it("leaves the list for the resolved, counts in no tally and is no longer next", () => {
    const day = withEventDone(planner([todo()], [lunch]), 5, true);
    const agenda = arrangeToday(day, 9 * 60);
    expect(agenda.list.some(({ entry }) => entry.kind === "event")).toBe(false);
    expect(agenda.resolvedEvents.map(({ title }) => title)).toEqual([
      "Mittagessen",
    ]);
    expect(agenda.nextAppointment).toBeNull();
    expect(agenda.tally).toEqual(arrangeToday(planner([todo()]), 9 * 60).tally);
  });

  it("opened again, it is back at its place in the list", () => {
    const ticked = withEventDone(planner([todo()], [lunch]), 5, true);
    const agenda = arrangeToday(withEventDone(ticked, 5, false), 9 * 60);
    expect(agenda.list.some(({ entry }) => entry.kind === "event")).toBe(true);
    expect(agenda.resolvedEvents).toEqual([]);
  });
});

describe("arrangeToday: the Monats-Challenge's run in the evening", () => {
  const first = todo({ todoId: 1, title: "Erstes", dayPosition: 0 });
  const second = todo({ todoId: 2, title: "Zweites", dayPosition: 1 });
  const run = habit({
    occurrenceId: 70,
    habitId: 7,
    title: "Sport",
    dayPosition: 2,
    monthChallenge: true,
  });
  const third = todo({ todoId: 3, title: "Drittes", dayPosition: 3 });
  const withChallenge = (
    items: ItemEntry[],
    change: Partial<MonthChallenge> = {},
  ): TodayRead => ({
    ...planner(items),
    monthChallenge: monthChallenge(change),
  });
  const rows = (agenda: ReturnType<typeof arrangeToday>) =>
    agenda.list.map(({ entry }) => entry.title);

  it("keeps its stored place before the reminder time", () => {
    const agenda = arrangeToday(
      withChallenge([first, second, run, third]),
      at(18, 59),
    );
    expect(agenda.focus).toBe(first);
    expect(rows(agenda)).toEqual(["Zweites", "Sport", "Drittes"]);
    expect(agenda.eveningChallenge).toBeNull();
  });

  it("stands right below the focus card from the reminder time on", () => {
    const agenda = arrangeToday(
      withChallenge([first, second, run, third]),
      at(19),
    );
    expect(agenda.focus).toBe(first);
    expect(rows(agenda)).toEqual(["Sport", "Zweites", "Drittes"]);
    expect(agenda.eveningChallenge).toBe(run);
    // The stored order stays as it is; only the list shows it up.
    expect(agenda.sequence).toEqual([first, second, run, third]);
  });

  it("follows the challenge's own reminder time", () => {
    const day = withChallenge([first, second, run, third], {
      reminderTime: "17:30",
    });
    expect(challengeEveningAt(day.monthChallenge!)).toBe(at(17, 30));
    expect(arrangeToday(day, at(17, 29)).eveningChallenge).toBeNull();
    expect(rows(arrangeToday(day, at(17, 30)))[0]).toBe("Sport");
  });

  it("takes 19:00 when the challenge has no reminder time", () => {
    const day = withChallenge([first, second, run, third], {
      reminderTime: null,
    });
    expect(CHALLENGE_EVENING_MINUTES).toBe(at(19));
    expect(challengeEveningAt(day.monthChallenge!)).toBe(at(19));
    expect(arrangeToday(day, at(18, 59)).eveningChallenge).toBeNull();
    expect(arrangeToday(day, at(19)).eveningChallenge).toBe(run);
  });

  it("goes back to the done items once done or skipped", () => {
    for (const status of ["completed", "skipped"] as const) {
      const done = { ...run, status };
      const agenda = arrangeToday(
        withChallenge([first, second, done, third], {
          todayRun: status === "completed" ? "done" : "none",
          todayOccurrenceId: null,
        }),
        at(21),
      );
      expect(rows(agenda)).toEqual(["Zweites", "Drittes"]);
      expect(agenda.resolved).toEqual([done]);
      expect(agenda.eveningChallenge).toBeNull();
    }
  });

  it("simply is the focus card when it heads the order", () => {
    const head = { ...run, dayPosition: 0 };
    const agenda = arrangeToday(
      withChallenge([head, { ...first, dayPosition: 1 }, second]),
      at(20),
    );
    expect(agenda.focus).toBe(head);
    expect(rows(agenda)).toEqual(["Erstes", "Zweites"]);
    expect(agenda.eveningChallenge).toBeNull();
  });

  it("adds nothing on a day without a run of the challenge", () => {
    const agenda = arrangeToday(
      withChallenge([first, second, third], {
        todayRun: "none",
        todayOccurrenceId: null,
      }),
      at(20),
    );
    expect(rows(agenda)).toEqual(["Zweites", "Drittes"]);
    expect(agenda.eveningChallenge).toBeNull();
  });

  it("brings a run carried over from an earlier day up out of Nachholen", () => {
    const earlier = { ...run, isOverdue: true, date: "2026-10-01" };
    const day = withChallenge([earlier, first, second, third]);
    const morning = arrangeToday(day, at(10));
    expect(morning.carriedOver).toEqual([earlier]);
    expect(rows(morning)).toEqual(["Zweites", "Drittes"]);
    expect(morning.eveningChallenge).toBeNull();
    const evening = arrangeToday(day, at(20));
    expect(evening.carriedOver).toEqual([]);
    expect(rows(evening)).toEqual(["Sport", "Zweites", "Drittes"]);
    expect(evening.eveningChallenge).toBe(earlier);
    // It has no place in today's order, and it is never the focus.
    expect(evening.focus).toBe(first);
    expect(evening.sequence).toEqual([first, second, third]);
  });

  it("moves up a timed run with its time", () => {
    const timed = { ...run, timeOfDay: "21:00" };
    const agenda = arrangeToday(
      withChallenge([first, second, third, timed]),
      at(19, 30),
    );
    expect(agenda.list[0]).toMatchObject({ time: "21:00", entry: timed });
    expect(agenda.eveningChallenge).toBe(timed);
  });

  it("wakes the clock at the reminder time while the run is open", () => {
    const open = withChallenge([first, run], { reminderTime: "18:15" });
    expect(nextChangeAt(open, at(9))).toBe(at(18, 15));
    expect(nextChangeAt(open, at(18, 15))).toBeNull();
    const done = withChallenge([first, { ...run, status: "completed" }], {
      todayRun: "done",
      todayOccurrenceId: null,
    });
    expect(nextChangeAt(done, at(9))).toBeNull();
  });
});

describe("chainIndents: the chain line in Heute", () => {
  const brushing = { kind: "habit" as const, habitId: 1, title: "Zähneputzen" };
  const teeth = habit({ occurrenceId: 11, habitId: 1, title: "Zähneputzen" });
  const stretch = habit({ occurrenceId: 12, habitId: 2, cue: brushing });
  const plan = habit({
    occurrenceId: 13,
    habitId: 3,
    cue: { kind: "habit", habitId: 2, title: "Dehnen" },
  });
  const chapter = todo({ todoId: 1 });

  it("hangs a run right after its cue's run, along its chain, under the ring", () => {
    const indents = chainIndents(
      arrangeToday(planner([teeth, stretch, plan, chapter]), at(8)),
    );
    expect(indents.get(stretch)).toBe("ring");
    expect(indents.get(plan)).toBe("ring");
    expect(indents.has(teeth)).toBe(false);
    expect(indents.has(chapter)).toBe(false);
  });

  it("indents after the time column under a timed cue, and not apart from it", () => {
    const timedTeeth = { ...teeth, timeOfDay: "20:00" };
    const indents = chainIndents(
      arrangeToday(planner([chapter, timedTeeth, stretch]), at(8)),
    );
    expect(indents.get(stretch)).toBe("time");
    expect(
      chainIndents(arrangeToday(planner([teeth, chapter, stretch]), at(8))).size,
    ).toBe(0);
  });
});

describe("currentItem: what is up now, for Heute and the Fokus-Modus", () => {
  const first = todo({ todoId: 1, title: "Erstes" });
  const second = todo({ todoId: 2, title: "Zweites" });
  const call = todo({
    todoId: 3,
    title: "Anruf",
    timeOfDay: "10:00",
    plannedDurationMinutes: 45,
  });

  it("is the head of the order before an appointment starts", () => {
    expect(currentItem([call, first, second], [first, second], at(9, 59))).toBe(
      first,
    );
  });

  it("passes over a run whose cue Daily is still open today", () => {
    const meditate = habit({ habitId: 1, title: "Meditieren", timeOfDay: "07:00" });
    const read = habit({
      habitId: 2,
      title: "Lesen",
      cue: { kind: "habit", habitId: 1, title: "Meditieren" },
    });
    const pending = [meditate, read, first];
    expect(currentItem(pending, [read, first], at(17))).toBe(first);
    expect(currentItem([read, first], [read, first], at(17))).toBe(read);
  });

  it("is the appointment from its start until its end", () => {
    const pending = [call, first, second];
    expect(currentItem(pending, [first, second], at(10))).toBe(call);
    expect(currentItem(pending, [first, second], at(10, 44))).toBe(call);
    expect(currentItem(pending, [first, second], at(10, 45))).toBe(first);
  });

  it("gives an appointment without a duration its default turn", () => {
    const short = todo({ todoId: 4, timeOfDay: "10:00" });
    expect(DEFAULT_APPOINTMENT_MINUTES).toBe(30);
    expect(currentItem([short, first], [first], at(10, 29))).toBe(short);
    expect(currentItem([short, first], [first], at(10, 30))).toBe(first);
  });

  it("takes the appointment that began last when several overlap", () => {
    const later = habit({
      occurrenceId: 5,
      timeOfDay: "10:15",
      plannedDurationMinutes: 10,
    });
    const pending = [call, later, first];
    expect(currentItem(pending, [first], at(10, 20))).toBe(later);
    // Once the short one is over, the longer one is up again.
    expect(currentItem(pending, [first], at(10, 25))).toBe(call);
  });

  it("is nothing when the order is empty and no appointment is up", () => {
    expect(currentItem([call], [], at(9))).toBeNull();
    expect(currentItem([call], [], at(11))).toBeNull();
    expect(currentItem([], [], at(11))).toBeNull();
  });
});

describe("nextChangeAt: when the focus card can change", () => {
  it("names the next start, the minute after it and the end", () => {
    const call = todo({ timeOfDay: "10:00", plannedDurationMinutes: 45 });
    const day = planner([call, todo({ todoId: 2 })]);
    expect(nextChangeAt(day, at(9))).toBe(at(10));
    expect(nextChangeAt(day, at(10))).toBe(at(10, 1));
    expect(nextChangeAt(day, at(10, 1))).toBe(at(10, 45));
    expect(nextChangeAt(day, at(10, 45))).toBeNull();
  });

  it("waits for calendar events passing \"now\", ignores what is done", () => {
    const done = todo({ timeOfDay: "09:00", status: "completed" });
    const day = planner(
      [done],
      [
        {
          id: 1,
          title: "Zahnarzt",
          start: "2026-10-02T12:00:00Z",
          end: "2026-10-02T13:00:00Z",
        },
      ],
    );
    // 14:00 in Berlin; the line passes it a minute later.
    expect(nextChangeAt(day, at(8))).toBe(at(14, 1));
  });

  it("also wakes the lead time before each start when asked to", () => {
    const call = todo({ timeOfDay: "10:00", plannedDurationMinutes: 45 });
    const day = planner(
      [call],
      [
        {
          id: 1,
          title: "Zahnarzt",
          start: "2026-10-02T12:00:00Z",
          end: "2026-10-02T13:00:00Z",
        },
      ],
    );
    expect(nextChangeAt(day, at(9), 15)).toBe(at(9, 45));
    expect(nextChangeAt(day, at(9, 45), 15)).toBe(at(10));
    expect(nextChangeAt(day, at(10, 45), 15)).toBe(at(13, 45));
  });

  it("writes a window as a time range", () => {
    expect(formatWindow({ start: at(9), end: at(10, 30) })).toBe(
      "09:00–10:30",
    );
    expect(formatWindow({ start: at(23, 30), end: at(24, 15) })).toBe(
      "23:30–00:15",
    );
  });
});

describe("soonAppointment: an appointment named ahead", () => {
  const dentist = todo({ todoId: 5, title: "Zahnarzt", timeOfDay: "15:30" });
  const day = planner([todo(), dentist]);

  it("names nothing until fifteen minutes before the start", () => {
    expect(soonAppointment(arrangeToday(day, at(15, 14)), at(15, 14))).toBe(
      null,
    );
    const soon = soonAppointment(arrangeToday(day, at(15, 15)), at(15, 15));
    expect(soon).toMatchObject({ entry: dentist, time: "15:30" });
  });

  it("leaves it to the turn rule once it begins", () => {
    const agenda = arrangeToday(day, at(15, 30));
    expect(agenda.focus).toBe(dentist);
    expect(soonAppointment(agenda, at(15, 30))).toBeNull();
  });
});

describe("withDayOrder: a new order of the day, shown at once", () => {
  it("reorders the open items, stores their places and keeps the rest in place", () => {
    const meeting = todo({ todoId: 1, timeOfDay: "09:00" });
    const first = todo({ todoId: 2 });
    const done = habit({ occurrenceId: 3, status: "completed" });
    const second = habit({ occurrenceId: 4 });
    const before = planner([meeting, first, done, second]);
    const after = withDayOrder(before, [meeting, second, first]);
    expect(
      after.entries
        .filter(isItem)
        .map((entry) => [entryKey(entry), entry.dayPosition]),
    ).toEqual([
      ["todo-1", 0],
      ["habit-4", 1],
      ["habit-3", null],
      ["todo-2", 2],
    ]);
    expect(before.entries[1]).toBe(first);
  });
});

describe("formatting", () => {
  it("writes the day with its weekday", () => {
    expect(formatDayHeading("2026-11-12")).toBe("Donnerstag, 12. Nov.");
  });

  it("writes durations in hours and minutes", () => {
    expect(formatDuration(25)).toBe("25 Min.");
    expect(formatDuration(60)).toBe("1 Std.");
    expect(formatDuration(70)).toBe("1 Std. 10 Min.");
  });
});
