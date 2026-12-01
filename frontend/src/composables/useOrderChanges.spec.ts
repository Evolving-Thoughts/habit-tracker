import { flushPromises } from "@vue/test-utils";
import { computed, ref } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reorderBacklog, reorderDay } from "../api/day-planner.api";
import type { MoveWrite, OrderChange } from "../utils/day-move";
import { useOrderChanges } from "./useOrderChanges";
import { usePostponeQuestion } from "./usePostponeQuestion";
import { useWrites } from "./useWrites";

/* The fake API: every write a change sends, in the order it arrives. */
const sent = vi.hoisted(() => [] as string[]);
vi.mock("../api/day-planner.api", () => ({
  reorderDay: vi.fn(async () => void sent.push("reorderDay")),
  reorderBacklog: vi.fn(async () => void sent.push("reorderBacklog")),
  rescheduleTodo: vi.fn(async () => void sent.push("rescheduleTodo")),
  rescheduleOccurrence: vi.fn(),
  updateTodoCompletion: vi.fn(),
  updateOccurrenceStatus: vi.fn(),
}));
vi.mock("../api/postpone.api", () => ({
  getPostponeSettings: vi.fn(async () => ({
    askOnPostpone: true,
    firstQuestionShown: true,
  })),
}));
vi.mock("../api/questlog.api", () => ({
  planQuest: vi.fn(async () => void sent.push("planQuest")),
  unplanQuest: vi.fn(async () => void sent.push("unplanQuest")),
}));

const ORDER: MoveWrite = { type: "order-day", order: [{ type: "todo", id: 2 }] };
const BACKLOG: MoveWrite = { type: "order-questlog", order: [2, 1] };

/** A change of a plain list to `shown`, with its writes. */
const change = (
  shown: string[],
  writes: MoveWrite[] = [ORDER],
): OrderChange<string[]> => ({
  shown,
  writes,
  line: `${shown[0]} steht jetzt oben.`,
  fallbackError: "Die Reihenfolge konnte nicht gespeichert werden.",
});

function harness(start: string[] = ["a", "b"]) {
  const state = ref<string[] | null>(start);
  const errorMessage = ref<string | null>(null);
  const reload = vi.fn(async () => {});
  const writes = useWrites(reload, errorMessage);
  const lines: string[] = [];
  const refused: string[] = [];
  const root = ref<HTMLElement | null>(null);
  const changes = useOrderChanges(state, writes, {
    key: "order",
    said: (line) => lines.push(line),
    refused: (line) => refused.push(line),
    root,
  });
  return { state, errorMessage, reload, lines, refused, root, ...changes };
}

describe("useOrderChanges", () => {
  beforeEach(() => {
    sent.length = 0;
    vi.clearAllMocks();
  });

  it("shows a change at once with its line, then sends its writes in order", async () => {
    const { state, lines, reload, run } = harness();
    const seen = vi.fn();
    const done = run((current) => {
      seen(current);
      return change(["b", "a"], [BACKLOG, ORDER]);
    });
    // Before the server answers.
    expect(seen).toHaveBeenCalledWith(["a", "b"]);
    expect(state.value).toEqual(["b", "a"]);
    expect(lines).toEqual(["b steht jetzt oben."]);
    expect(await done).toBe(true);
    expect(sent).toEqual(["reorderBacklog", "reorderDay"]);
    expect(reorderBacklog).toHaveBeenCalledWith([2, 1]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("takes a single write back on failure, without another reload", async () => {
    vi.mocked(reorderDay).mockRejectedValueOnce(new Error("Offline"));
    const { state, lines, errorMessage, reload, run } = harness();
    expect(await run(() => change(["b", "a"]))).toBe(false);
    expect(state.value).toEqual(["a", "b"]);
    expect(lines.at(-1)).toBe("");
    expect(errorMessage.value).toBe("Offline");
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads after a failed change of several writes: it may have landed in part", async () => {
    vi.mocked(reorderDay).mockRejectedValueOnce("nope");
    const { state, errorMessage, reload, run } = harness();
    expect(await run(() => change(["b", "a"], [BACKLOG, ORDER]))).toBe(false);
    expect(state.value).toEqual(["a", "b"]);
    expect(errorMessage.value).toBe(
      "Die Reihenfolge konnte nicht gespeichert werden.",
    );
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("only says why when a change may not land, and does nothing for none", async () => {
    const { state, refused, lines, run } = harness();
    expect(await run(() => ({ refused: "Bleibt an seinem Tag." }))).toBe(false);
    expect(await run(() => null)).toBe(false);
    expect(refused).toEqual(["Bleibt an seinem Tag."]);
    expect(lines).toEqual([]);
    expect(state.value).toEqual(["a", "b"]);
    expect(sent).toEqual([]);
  });

  it("asks before an often postponed quest moves on; kept, nothing changes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-17T10:00:00Z"));
    const { state, run } = harness();
    const question = usePostponeQuestion();
    const target = {
      kind: "todo" as const,
      targetId: 2,
      title: "Steuer",
      postponed: { count: 2, since: "2026-11-17", question: 3 },
    };
    const done = run(() =>
      change(["b", "a"], [
        { type: "move", target, date: "2026-11-18", confirmFixed: false },
      ]),
    );
    await vi.waitFor(() => expect(question.asking.value?.todoId).toBe(2));
    question.close();
    expect(await done).toBe(false);
    expect(state.value).toEqual(["a", "b"]);
    expect(sent).toEqual([]);
    vi.useRealTimers();
  });

  it("waits while another write of the view runs, then changes what it left", async () => {
    const state = ref<string[] | null>(["a", "b"]);
    const busy = ref(true);
    const writeShown = vi.fn(async (show: () => () => void) => {
      show();
      return true;
    });
    const { run } = useOrderChanges(
      state,
      { busy: computed(() => busy.value), writeShown },
      { key: "order", said: () => {} },
    );
    const done = run((current) => change([...current].reverse()));
    await flushPromises();
    expect(writeShown).not.toHaveBeenCalled();
    // The other write lands and its reload brings a third row.
    state.value = ["c", "a", "b"];
    busy.value = false;
    expect(await done).toBe(true);
    expect(state.value).toEqual(["b", "a", "c"]);
  });

  it("sends a second change after the first, each on the order before it", async () => {
    const { state, run } = harness(["a", "b", "c"]);
    const first = run((current) => change([...current.slice(1), current[0]!]));
    const second = run((current) => change([...current.slice(1), current[0]!]));
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(state.value).toEqual(["c", "a", "b"]);
    expect(sent).toEqual(["reorderDay", "reorderDay"]);
  });

  it("changes the order as it is after the question, not as it was before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-17T10:00:00Z"));
    const { state, run } = harness();
    const question = usePostponeQuestion();
    const target = {
      kind: "todo" as const,
      targetId: 2,
      title: "Steuer",
      postponed: { count: 2, since: "2026-11-17", question: 3 },
    };
    const done = run((current) =>
      change([...current].reverse(), [
        { type: "move", target, date: "2026-11-18", confirmFixed: false },
      ]),
    );
    await vi.waitFor(() => expect(question.asking.value?.todoId).toBe(2));
    // A reload while the question is open brings a new row.
    state.value = ["a", "b", "n"];
    question.settle(true);
    question.close();
    expect(await done).toBe(true);
    expect(state.value).toEqual(["n", "b", "a"]);
    vi.useRealTimers();
  });

  it("keeps the focus on the moved row's menu button after a step", async () => {
    const { root, run } = harness();
    root.value = document.createElement("div");
    root.value.innerHTML =
      '<div data-focus-key="todo-2"><button aria-haspopup="menu">…</button></div>';
    document.body.append(root.value);
    await run(() => change(["b", "a"]), { key: "todo-2" });
    expect(document.activeElement).toBe(
      root.value.querySelector("[aria-haspopup]"),
    );
    root.value.remove();
  });
});
