import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { defineComponent, h, KeepAlive, ref } from "vue";
import { planQuest } from "../api/questlog.api";
import type { ActionRow, QuestRow, RunRow } from "../utils/row-actions";
import { useRowHost, type RowCall } from "./useRowHost";
import { timerKey, type TimerController } from "./useTimer";

vi.mock("../api/questlog.api", () => ({ planQuest: vi.fn() }));

enableAutoUnmount(afterEach);

// 18 Nov 2026 is a Wednesday; next week's Monday is the 23rd.
const TODAY = "2026-11-18";
const TOMORROW = "2026-11-19";
const NEXT_WEEK = "2026-11-23";

const quest = (changes: Partial<QuestRow> = {}): QuestRow => ({
  type: "quest",
  todoId: 3,
  title: "Lesen",
  open: true,
  date: TODAY,
  timeOfDay: null,
  plannedDurationMinutes: 25,
  timerEligible: true,
  campaign: false,
  ...changes,
});
const run = (changes: Partial<RunRow> = {}): RunRow => ({
  type: "run",
  occurrenceId: 7,
  habitId: 2,
  title: "Joggen",
  open: true,
  date: TODAY,
  moveUntil: "2026-11-25",
  timerEligible: true,
  monthChallenge: false,
  ...changes,
});
const QUEST = { kind: "todo", targetId: 3, title: "Lesen" } as const;
const RUN = { kind: "occurrence", targetId: 7, title: "Joggen" } as const;

/** A plain list's entry: the row call is the entry itself. */
const call = (row: ActionRow, changes: Partial<RowCall> = {}): RowCall => ({
  key: "row-1",
  row,
  ...changes,
});

type HostOptions = Parameters<typeof useRowHost<RowCall>>[0];

/**
 * A view with a plain list of entries and every means faked: what runs is
 * the host's choice alone. `kept` mounts it behind a KeepAlive with
 * another view to switch to.
 */
function view(
  changes: Partial<HostOptions> = {},
  { writing = [] as string[], entries = [call(quest())] } = {},
) {
  const ticks = {
    complete: vi.fn(async () => true),
    reopen: vi.fn(async () => true),
    skip: vi.fn(async () => true),
    move: vi.fn(async () => true),
  };
  const session = {
    write: vi.fn(async (action: () => Promise<unknown>) => {
      await action();
      return true;
    }),
    isWriting: vi.fn((key: string) => writing.includes(key)),
  };
  const dialogs = {
    edit: vi.fn(),
    pickDay: vi.fn(),
    reparent: vi.fn(),
    remove: vi.fn(),
    close: vi.fn(),
    busy: ref(false),
  };
  const timer = {
    timer: ref(null),
    busy: ref(false),
    start: vi.fn(),
    action: vi.fn(),
  } as unknown as TimerController & { start: Mock };
  const said = vi.fn();
  const list = ref(entries);
  let host!: ReturnType<typeof useRowHost<RowCall>>;
  const List = defineComponent({
    name: "List",
    setup() {
      const root = ref<HTMLElement | null>(null);
      host = useRowHost<RowCall>({
        root,
        today: () => TODAY,
        session,
        ticks,
        dialogs,
        rows: () => list.value,
        call: (entry) => entry,
        said,
        ...changes,
      });
      return () =>
        h(
          "div",
          { ref: root },
          list.value.map((entry) =>
            h("div", { key: entry.key, "data-focus-key": entry.key }, [
              h("button", { "data-edit-button": "" }, entry.row.title),
            ]),
          ),
        );
    },
  });
  const Other = defineComponent({ name: "Other", render: () => h("p") });
  const shows = ref(true);
  const wrapper = mount(
    defineComponent({
      setup: () => () => h(KeepAlive, null, [shows.value ? h(List) : h(Other)]),
    }),
    { attachTo: document.body, global: { provide: { [timerKey as symbol]: timer } } },
  );
  return { host: () => host, ticks, session, dialogs, timer, said, list, shows, wrapper };
}

function press(key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event;
}
function hover(key: string): void {
  document
    .querySelector(`[data-focus-key="${key}"]`)!
    .dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
}

beforeEach(() => {
  vi.mocked(planQuest).mockReset().mockResolvedValue({} as never);
});

describe("useRowHost: each step takes its path", () => {
  it.each<[string, ActionRow, unknown]>([
    ["a quest", quest(), [QUEST, { key: "row-1", campaign: undefined }]],
    [
      "a quest that is itself a campaign, which asks first",
      quest({ campaign: true }),
      [QUEST, { key: "row-1", campaign: "lookup" }],
    ],
    ["a run", run(), [RUN, { key: "row-1", campaign: undefined }]],
  ])("completes %s through useTicks", async (_name, row, args) => {
    const { host, ticks } = view();
    host().complete(call(row));
    await flushPromises();
    expect(ticks.complete).toHaveBeenCalledWith(
      ...(args as [unknown, unknown]).map((arg, index) =>
        index ? expect.objectContaining(arg as object) : arg,
      ),
    );
  });

  it("ticks with the ring: done when open, open again when done", async () => {
    const { host, ticks } = view();
    await host().tick(call(quest()));
    expect(ticks.complete).toHaveBeenCalledTimes(1);
    await host().tick(call(quest({ open: false })));
    expect(ticks.reopen).toHaveBeenCalledWith(QUEST, { key: "row-1" });
  });

  it("tells the view a tick went through, and when it was taken back", async () => {
    const { host, ticks } = view();
    const ticked = vi.fn();
    await host().tick(call(quest(), { ticked }));
    expect(ticked).toHaveBeenLastCalledWith(true);
    const [, options] = ticks.complete.mock.calls[0] as unknown as [
      unknown,
      { onUndone: () => void },
    ];
    options.onUndone();
    expect(ticked).toHaveBeenLastCalledWith(false);
    await host().tick(call(quest({ open: false }), { ticked }));
    expect(ticked).toHaveBeenCalledTimes(3);
    expect(ticked).toHaveBeenLastCalledWith(false);
  });

  it("skips a run and says so", async () => {
    const { host, ticks, said } = view();
    host().of(call(run()))!.skip!();
    await flushPromises();
    expect(ticks.skip).toHaveBeenCalledWith(RUN, "row-1");
    expect(said).toHaveBeenCalledWith("„Joggen“ übersprungen.");
  });

  /* The status line says where the row stands now, in Heute's words. */
  it.each<[string, ActionRow, string, string, string]>([
    ["a quest", quest({ date: "2026-11-16" }), TODAY, "reschedule", "„Lesen“ steht jetzt bei heute."],
    ["a quest", quest(), TOMORROW, "reschedule", "„Lesen“ steht jetzt bei morgen."],
    ["a run", run(), NEXT_WEEK, "reschedule", "„Joggen“ steht jetzt am Montag, 23. Nov."],
    ["a quest without a day", quest({ date: null }), TOMORROW, "plan", "„Lesen“ steht jetzt bei morgen."],
  ])("moves %s to %s by %s", async (_name, row, date, path, line) => {
    const { host, ticks, said } = view();
    expect(host().of(call(row))!.move!(date)).toBe(true);
    await flushPromises();
    if (path === "plan") {
      expect(planQuest).toHaveBeenCalledWith(
        { id: 3, title: "Lesen", plannedDurationMinutes: 25 },
        date,
      );
      expect(ticks.move).not.toHaveBeenCalled();
    } else {
      expect(ticks.move).toHaveBeenCalledWith(
        row.type === "run" ? RUN : QUEST,
        date,
        { key: "row-1" },
      );
    }
    expect(said).toHaveBeenCalledWith(line);
  });

  it("says nothing when a move fails", async () => {
    const { host, ticks, said } = view();
    ticks.move.mockResolvedValue(false);
    host().of(call(quest()))!.move!(TOMORROW);
    await flushPromises();
    expect(said).not.toHaveBeenCalled();
  });

  it("goes the view's own way onto a day it has one for", async () => {
    const own = vi.fn(async () => {});
    const moveWithin = vi.fn((_row: QuestRow | RunRow, date: string) =>
      date === TOMORROW ? own : null,
    );
    const { host, ticks, said } = view({ moveWithin });
    host().of(call(quest()))!.move!(TOMORROW);
    await flushPromises();
    expect(moveWithin).toHaveBeenCalledWith(quest(), TOMORROW);
    expect(own).toHaveBeenCalled();
    expect(ticks.move).not.toHaveBeenCalled();
    expect(said).not.toHaveBeenCalled();
    host().of(call(quest()))!.move!(NEXT_WEEK);
    await flushPromises();
    expect(ticks.move).toHaveBeenCalledWith(QUEST, NEXT_WEEK, { key: "row-1" });
  });

  it.each<[string, ActionRow, string, unknown]>([
    [
      "a quest of today",
      quest(),
      "pickDay",
      [{ type: "todo", todoId: 3, title: "Lesen", timeOfDay: null }, { offerToday: false }],
    ],
    [
      "a run carried over, which may come back to today",
      run({ date: "2026-11-16" }),
      "pickDay",
      [
        { type: "habit", occurrenceId: 7, title: "Joggen", moveUntil: "2026-11-25" },
        { offerToday: true },
      ],
    ],
    [
      "a quest without a day, in its editor at the day field",
      quest({ date: null }),
      "edit",
      [{ kind: "todo", id: 3, focus: 'input[name="scheduledDate"]' }],
    ],
  ])("picks another day for %s", (_name, row, dialog, args) => {
    const { host, dialogs } = view();
    host().of(call(row))!.pickDay!();
    expect(dialogs[dialog as "pickDay" | "edit"]).toHaveBeenCalledWith(
      "row-1",
      ...(args as unknown[]),
    );
  });

  it.each<[string, ActionRow, unknown, unknown]>([
    ["a quest", quest(), { kind: "todo", id: 3 }, { kind: "todo", id: 3, title: "Lesen" }],
    [
      "a campaign",
      quest({ campaign: true }),
      { kind: "todo", id: 3, campaign: true },
      { kind: "todo", id: 3, title: "Lesen", campaign: true },
    ],
    [
      "a run, whose daily it is",
      run(),
      { kind: "habit", id: 2, occurrenceId: 7 },
      { kind: "habit", id: 2, title: "Joggen" },
    ],
    [
      "a forecast run",
      { type: "forecast", habitId: 2, title: "Joggen", open: true },
      { kind: "habit", id: 2, occurrenceId: null },
      { kind: "habit", id: 2, title: "Joggen" },
    ],
  ])("opens the editor and Löschen of %s", (_name, row, editTarget, deleteTarget) => {
    const { host, dialogs } = view();
    const steps = host().of(call(row))!;
    steps.edit!();
    steps.remove!();
    expect(dialogs.edit).toHaveBeenCalledWith("row-1", editTarget);
    expect(dialogs.remove).toHaveBeenCalledWith("row-1", deleteTarget);
  });
});

describe("useRowHost: the menu", () => {
  it("moves a quest into a campaign, and offers nothing for an event or a row without steps", () => {
    const { host, dialogs } = view({ call: (entry) => (entry.key === "none" ? null : entry) });
    host().of(call(quest()))!.reparent!();
    expect(dialogs.reparent).toHaveBeenCalledWith("row-1", {
      todoId: 3,
      title: "Lesen",
    });
    expect(
      host().menu(call({ type: "event", title: "Zahnarzt", open: true })),
    ).toEqual([]);
    expect(host().menu(call(quest(), { key: "none" }))).toEqual([]);
    expect(host().of(call(quest(), { key: "none" }))).toBeNull();
  });

  it("puts the stopwatch in the menu of a card without ▶ only", () => {
    const { host, timer } = view();
    const labels = (changes: Partial<RowCall>) =>
      host().menu(call(quest(), changes)).map((entry) => entry.label);
    expect(labels({})).not.toContain("Stoppuhr starten");
    const entry = host()
      .menu(call(quest(), { menuTimer: true }))
      .find((item) => item.id === "timer")!;
    entry.run();
    expect(timer.start).toHaveBeenCalledWith(QUEST);
  });

  it("hands over the view's own steps, and the board's column steps in place of the plain ones", () => {
    const step = () => undefined;
    const focusMode = vi.fn();
    const move = vi.fn();
    const steps = view().host().of(
      call(quest(), { step, focusMode, boardSteps: { move } }),
    )!;
    expect(steps.step).toBe(step);
    expect(steps.focusMode).toBe(focusMode);
    expect(steps.move).toBe(move);
  });

  it("plans a row of a campaign's tree in its editor: no quick moves, no other day", () => {
    const labels = view()
      .host()
      .menu(call(quest({ tree: true })))
      .map((entry) => entry.label);
    expect(labels).not.toContain("Morgen");
    expect(labels).not.toContain("Anderer Tag …");
    expect(labels).toContain("Bearbeiten");
  });
});

describe("useRowHost: the keys and the lifecycle", () => {
  it("acts on the row under the pointer, found by its key, beside the view's own keys", async () => {
    const newQuest = vi.fn();
    const { ticks } = view(
      { keys: { handlers: { "quest.new": newQuest } } },
      { entries: [call(quest(), { key: "todo-3" }), call(run(), { key: "run-7" })] },
    );
    hover("run-7");
    expect(press("x").defaultPrevented).toBe(true);
    await flushPromises();
    expect(ticks.complete).toHaveBeenCalledWith(RUN, expect.anything());
    press("n");
    expect(newQuest).toHaveBeenCalled();
  });

  it("takes no keys where the view has none", () => {
    const { ticks } = view({ keys: false }, { entries: [call(quest(), { key: "todo-3" })] });
    hover("todo-3");
    expect(press("x").defaultPrevented).toBe(false);
    expect(ticks.complete).not.toHaveBeenCalled();
  });

  it("closes its dialog and rests its keys while put away", async () => {
    const { dialogs, shows, ticks } = view({}, { entries: [call(quest(), { key: "todo-3" })] });
    shows.value = false;
    await flushPromises();
    expect(dialogs.close).toHaveBeenCalled();
    expect(press("x").defaultPrevented).toBe(false);
    shows.value = true;
    await flushPromises();
    hover("todo-3");
    press("x");
    await flushPromises();
    expect(ticks.complete).toHaveBeenCalledTimes(1);
  });
});

describe("useRowHost: a busy row waits", () => {
  it.each<[string, Parameters<typeof view>]>([
    ["for the view's own reason", [{ busy: () => true }]],
    ["while a dialog saves", [{}]],
    ["while its own write runs", [{}, { writing: ["row-1"] }]],
    ["while the view's one write key runs", [{ writeKey: "plan" }, { writing: ["plan"] }]],
  ])("%s", async (name, args) => {
    const fakes = view(...args);
    if (name === "while a dialog saves") fakes.dialogs.busy.value = true;
    const { host, ticks } = fakes;
    const steps = host().of(call(quest()))!;
    expect(steps.busy).toBe(true);
    expect(await host().tick(call(quest()))).toBe(false);
    expect(steps.move!(TOMORROW)).toBe(false);
    steps.complete!();
    host().of(call(run()))!.skip!();
    await flushPromises();
    expect(ticks.complete).not.toHaveBeenCalled();
    expect(ticks.move).not.toHaveBeenCalled();
    expect(ticks.skip).not.toHaveBeenCalled();
    // Space as well: every key passes.
    hover("row-1");
    expect(press(" ").defaultPrevented).toBe(false);
    expect(fakes.timer.start).not.toHaveBeenCalled();
  });

  it("writes under the view's one key where it has one", async () => {
    const { host, ticks } = view({ writeKey: "plan" });
    host().of(call(quest()))!.move!(TOMORROW);
    await flushPromises();
    expect(ticks.move).toHaveBeenCalledWith(QUEST, TOMORROW, { key: "plan" });
  });

  it("starts the stopwatch with Space once the row is free", () => {
    const { timer } = view();
    hover("row-1");
    expect(press(" ").defaultPrevented).toBe(true);
    expect(timer.start).toHaveBeenCalledWith(QUEST);
  });
});
