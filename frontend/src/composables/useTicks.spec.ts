import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, KeepAlive, ref, type Ref } from "vue";
import {
  rescheduleOccurrence,
  rescheduleTodo,
  updateOccurrenceStatus,
  updateTodoCompletion,
} from "../api/day-planner.api";
import { getTodoHierarchy } from "../api/todo-hierarchy.api";
import TicksProvider from "../components/TicksProvider.vue";
import { withActionSound } from "./action-sounds";
import type { ItemTarget } from "../types/item-target";
import { usePostponeQuestion } from "./usePostponeQuestion";
import { useTicks, type HeldOther, type TickWrite } from "./useTicks";

vi.mock("../api/day-planner.api", () => ({
  rescheduleOccurrence: vi.fn(),
  rescheduleTodo: vi.fn(),
  updateOccurrenceStatus: vi.fn(),
  updateTodoCompletion: vi.fn(),
}));
vi.mock("../api/todo-hierarchy.api", () => ({ getTodoHierarchy: vi.fn() }));
vi.mock("../api/postpone.api", () => ({
  getPostponeSettings: vi.fn(async () => ({
    askOnPostpone: true,
    firstQuestionShown: true,
  })),
}));
vi.mock("./action-sounds", () => ({
  withActionSound: vi.fn((action: () => Promise<unknown>) => action()),
}));

enableAutoUnmount(afterEach);

const quest: ItemTarget = { kind: "todo", targetId: 7, title: "Steuer" };
const run: ItemTarget = { kind: "occurrence", targetId: 3, title: "Laufen" };

/** A caller's write that records its options and can be made to fail. */
function fakeWriter() {
  const calls: { key?: string; fallbackError: string }[] = [];
  let failing = false;
  const write: TickWrite = async (action, options) => {
    calls.push(options);
    if (failing) return false;
    await action();
    return true;
  };
  return { write, calls, fail: () => (failing = true) };
}

type Api = ReturnType<typeof useTicks>;

/** The provider with one caller below it; `shown` takes the caller away. */
function setup(onOtherUndo?: (held: HeldOther) => void) {
  const writer = fakeWriter();
  let api!: Api;
  const Caller = defineComponent({
    name: "Caller",
    setup() {
      api = useTicks(writer.write, { onOtherUndo });
      return () => h("p", "caller");
    },
  });
  const shown = ref(true);
  const wrapper = mount(
    defineComponent({
      setup: () => () =>
        h(TicksProvider, null, () => (shown.value ? h(Caller) : null)),
    }),
    { attachTo: document.body },
  );
  return { api: () => api, wrapper, shown, ...writer };
}

const toast = (wrapper: ReturnType<typeof mount>) =>
  wrapper.find(".undo-toast__body");
const dialog = () => document.querySelector("[data-campaign-confirm]");

describe("useTicks under TicksProvider", () => {
  beforeEach(() => vi.clearAllMocks());

  it("completes a quest and a run through their own endpoints", async () => {
    const { api } = setup();
    expect(await api().complete(quest, { key: "q" })).toBe(true);
    expect(updateTodoCompletion).toHaveBeenCalledWith(7, true);
    expect(await api().complete(run)).toBe(true);
    expect(updateOccurrenceStatus).toHaveBeenCalledWith(3, "completed");
  });

  it("asks before a campaign, writes after a yes, then offers the undo", async () => {
    const { api, wrapper, calls } = setup();
    const onConfirmed = vi.fn();
    const onUndone = vi.fn();
    const pending = api().complete(quest, {
      key: "row-7",
      campaign: 2,
      onConfirmed,
      onUndone,
    });
    await flushPromises();
    expect(dialog()).not.toBeNull();
    expect(updateTodoCompletion).not.toHaveBeenCalled();

    (dialog() as HTMLButtonElement).click();
    expect(await pending).toBe(true);
    await flushPromises();
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(updateTodoCompletion).toHaveBeenCalledWith(7, true);
    expect(toast(wrapper).text()).toContain("„Steuer“ abgeschlossen");

    await toast(wrapper).get("button").trigger("click");
    await flushPromises();
    expect(updateTodoCompletion).toHaveBeenLastCalledWith(7, false);
    expect(calls.at(-1)).toEqual({
      key: "row-7",
      fallbackError: "Das Rückgängigmachen hat nicht geklappt.",
    });
    expect(onUndone).toHaveBeenCalledTimes(1);
    expect(toast(wrapper).exists()).toBe(false);
  });

  it("stops on no, and offers no undo when the write failed", async () => {
    const { api, wrapper, fail } = setup();
    const pending = api().complete(quest, { campaign: 2 });
    await flushPromises();
    await wrapper.findComponent({ name: "CampaignCompletionDialog" }).vm.$emit(
      "cancel",
    );
    expect(await pending).toBe(false);
    expect(updateTodoCompletion).not.toHaveBeenCalled();

    fail();
    expect(await api().complete(run)).toBe(false);
    await flushPromises();
    expect(toast(wrapper).exists()).toBe(false);
  });

  it("looks a top-level todo's open quests up; a failed read asks nothing", async () => {
    vi.mocked(getTodoHierarchy).mockResolvedValueOnce([
      { id: 7, parentId: null, progress: { todoCount: 3, doneCount: 1 } },
    ] as never);
    const { api, wrapper } = setup();
    const pending = api().complete(quest, { campaign: "lookup" });
    await flushPromises();
    expect(dialog()?.closest("dialog, [role=dialog]")?.textContent).toContain(
      "2 Quests in „Steuer“",
    );
    await wrapper.findComponent({ name: "CampaignCompletionDialog" }).vm.$emit(
      "confirm",
    );
    expect(await pending).toBe(true);

    vi.mocked(getTodoHierarchy).mockResolvedValueOnce([
      { id: 7, parentId: 2, progress: { todoCount: 3, doneCount: 1 } },
    ] as never);
    expect(await api().complete(quest, { campaign: "lookup" })).toBe(true);
    vi.mocked(getTodoHierarchy).mockRejectedValueOnce(new Error("Offline"));
    expect(await api().complete(quest, { campaign: "lookup" })).toBe(true);
    expect(dialog()).toBeNull();
  });

  it("offers the undo again when taking it back did not go through", async () => {
    const { api, wrapper, fail, calls } = setup();
    await api().complete(run);
    await flushPromises();
    fail();
    await wrapper.findComponent({ name: "UndoToast" }).vm.$emit("undo");
    await flushPromises();
    expect(calls.at(-1)?.fallbackError).toBe(
      "Das Rückgängigmachen hat nicht geklappt.",
    );
    expect(toast(wrapper).text()).toContain("„Laufen“ erledigt");
  });

  it("asks nothing for a caller that left while its campaign was looked up", async () => {
    let read!: (todos: never) => void;
    vi.mocked(getTodoHierarchy).mockReturnValueOnce(
      new Promise((resolve) => (read = resolve)),
    );
    const { api, shown } = setup();
    const pending = api().complete(quest, { campaign: "lookup" });
    shown.value = false;
    await flushPromises();
    read([
      { id: 7, parentId: null, progress: { todoCount: 3, doneCount: 1 } },
    ] as never);
    expect(await pending).toBe(false);
    await flushPromises();
    expect(dialog()).toBeNull();
    expect(updateTodoCompletion).not.toHaveBeenCalled();
  });

  it("answers no and lets the offer go when the caller leaves", async () => {
    const { api, wrapper, shown } = setup();
    await api().complete(run);
    await flushPromises();
    expect(toast(wrapper).exists()).toBe(true);
    const pending = api().complete(quest, { campaign: 1 });
    await flushPromises();
    shown.value = false;
    expect(await pending).toBe(false);
    await flushPromises();
    expect(toast(wrapper).exists()).toBe(false);
    expect(dialog()).toBeNull();
  });

  it("ends a kept-alive caller's question and offer when it is put away", async () => {
    const writer = fakeWriter();
    let api!: Api;
    const Kept = defineComponent({
      name: "Kept",
      setup() {
        api = useTicks(writer.write);
        return () => h("p", "kept");
      },
    });
    const Other = defineComponent({ name: "Other", render: () => h("p") });
    const showsKept: Ref<boolean> = ref(true);
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(TicksProvider, null, () =>
            h(KeepAlive, null, [showsKept.value ? h(Kept) : h(Other)]),
          ),
      }),
    );
    await api.complete(run);
    await flushPromises();
    expect(toast(wrapper).exists()).toBe(true);
    showsKept.value = false;
    await flushPromises();
    expect(toast(wrapper).exists()).toBe(false);
  });

  it("sends a held step on its way when the page goes", async () => {
    const { api } = setup();
    const commit = vi.fn();
    api().offerUndo({ kind: "log", id: 9 }, "Abschnitt gelöscht", commit);
    window.dispatchEvent(new Event("pagehide"));
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("hands another held step back to its caller", async () => {
    const onOtherUndo = vi.fn();
    const { api, wrapper } = setup(onOtherUndo);
    const commit = vi.fn();
    api().offerUndo({ kind: "log", id: 9 }, "Abschnitt gelöscht", commit);
    await flushPromises();
    await toast(wrapper).get("button").trigger("click");
    expect(onOtherUndo).toHaveBeenCalledWith({ kind: "log", id: 9 });
    expect(commit).not.toHaveBeenCalled();
    expect(updateTodoCompletion).not.toHaveBeenCalled();
  });

  it("keeps a step with its own way back after the caller left, and takes it back", async () => {
    const { api, wrapper, shown } = setup();
    const undo = vi.fn(async () => undefined);
    const onUndone = vi.fn();
    const changed = vi.fn();
    window.addEventListener("timer-data-changed", changed);
    api().offerStep("„Szene“ liegt jetzt unter „Kapitel“", undo, onUndone);
    shown.value = false;
    await flushPromises();
    expect(toast(wrapper).text()).toContain("liegt jetzt unter");
    await toast(wrapper).get("button").trigger("click");
    await flushPromises();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalled();
    expect(onUndone).not.toHaveBeenCalled();
    window.removeEventListener("timer-data-changed", changed);
  });

  it("offers a step again when its way back failed", async () => {
    const { api, wrapper } = setup();
    const onUndone = vi.fn();
    api().offerStep("Gelöst", () => Promise.reject(new Error("weg")), onUndone);
    await flushPromises();
    await toast(wrapper).get("button").trigger("click");
    await flushPromises();
    expect(onUndone).not.toHaveBeenCalled();
    expect(toast(wrapper).text()).toContain("Gelöst");
  });

  it("ticks a row: its target, a campaign's question and a run's Level from the row", async () => {
    const { api, wrapper } = setup();
    const questRow = {
      type: "quest" as const,
      todoId: 7,
      title: "Steuer",
      open: true,
      date: null,
      timeOfDay: null,
      plannedDurationMinutes: null,
      timerEligible: true,
      campaign: true,
    };
    // A campaign asks with the open quests the caller knows, without a read.
    const pending = api().toggle(questRow, { openQuests: 2 });
    await flushPromises();
    expect(getTodoHierarchy).not.toHaveBeenCalled();
    expect(dialog()?.closest("dialog, [role=dialog]")?.textContent).toContain(
      "2 Quests in „Steuer“",
    );
    (dialog() as HTMLButtonElement).click();
    expect(await pending).toBe(true);
    expect(updateTodoCompletion).toHaveBeenCalledWith(7, true);

    const runRow = {
      type: "run" as const,
      occurrenceId: 3,
      habitId: 9,
      title: "Laufen",
      open: true,
      date: null,
      moveUntil: null,
      timerEligible: true,
      monthChallenge: false,
      doneNote: "Level 66 → 69",
    };
    await api().toggle(runRow, { next: "Dehnen" });
    await flushPromises();
    expect(toast(wrapper).text()).toContain(
      "„Laufen“ erledigt · Level 66 → 69 · Als Nächstes: Dehnen",
    );

    // Done, it opens again straight away, after the caller's own step.
    const onConfirmed = vi.fn();
    await api().toggle({ ...runRow, open: false }, { onConfirmed });
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(updateOccurrenceStatus).toHaveBeenLastCalledWith(3, "pending");
  });

  it("reopens without a toast, skips and moves by kind", async () => {
    const { api, wrapper, calls } = setup();
    await api().reopen(quest);
    expect(updateTodoCompletion).toHaveBeenCalledWith(7, false);
    await flushPromises();
    expect(toast(wrapper).exists()).toBe(false);
    await api().skip(run, "row-3");
    expect(updateOccurrenceStatus).toHaveBeenCalledWith(3, "skipped");
    await api().move(quest, "2026-11-24");
    expect(rescheduleTodo).toHaveBeenCalledWith(7, "2026-11-24", false);
    await api().move(run, "2026-11-24");
    expect(rescheduleOccurrence).toHaveBeenCalledWith(3, "2026-11-24");
    expect(calls.at(-1)?.fallbackError).toBe(
      "Das Daily konnte nicht verschoben werden.",
    );
  });

  it("asks before an often postponed quest moves on, and says when it stays", async () => {
    const { api } = setup();
    const question = usePostponeQuestion();
    const postponed = { count: 2, since: "2020-01-01", question: 3 };
    const kept = vi.fn();
    const moving = api().move({ ...quest, postponed }, "2999-01-01", { kept });
    await vi.waitFor(() => expect(question.asking.value?.count).toBe(3));
    expect(rescheduleTodo).not.toHaveBeenCalled();
    question.close();
    expect(await moving).toBe(false);
    expect(kept).toHaveBeenCalledTimes(1);

    const going = api().move({ ...quest, postponed }, "2999-01-01");
    await vi.waitFor(() => expect(question.asking.value).not.toBeNull());
    question.settle(true);
    expect(await going).toBe(true);
    expect(rescheduleTodo).toHaveBeenCalledWith(7, "2999-01-01", false);
    question.close();
  });

  it("sounds every completion, with the milestones it can reach, and stays silent otherwise", async () => {
    const { api, wrapper } = setup();
    await api().complete(quest);
    await api().complete(run);
    expect(
      vi.mocked(withActionSound).mock.calls.map(([, options]) => options),
    ).toEqual([
      { sound: "chime-done", kinds: ["perfect-week", "quest-hours"] },
      {
        sound: "chime-done",
        kinds: ["perfect-week", "month-challenge", "quest-hours"],
      },
    ]);
    vi.mocked(withActionSound).mockClear();
    await flushPromises();
    await toast(wrapper).get("button").trigger("click");
    await api().reopen(quest);
    await api().skip(run);
    expect(withActionSound).not.toHaveBeenCalled();
    expect(updateOccurrenceStatus).toHaveBeenLastCalledWith(3, "skipped");
  });
});
