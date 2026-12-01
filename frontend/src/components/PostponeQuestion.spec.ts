import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTodo,
  deleteTodo,
  rescheduleTodo,
  updateTodo,
} from "../api/day-planner.api";
import {
  answerPostpone,
  getPostponeSettings,
  restoreTodo,
  savePostponeSettings,
} from "../api/postpone.api";
import { unplanQuest } from "../api/questlog.api";
import { getDeletionPreview } from "../api/todo-hierarchy.api";
import { timerKey, type TimerController } from "../composables/useTimer";
import {
  askBeforePostpone,
  usePostponeQuestion,
} from "../composables/usePostponeQuestion";
import { provideTestTicks } from "../test/ticks";
import type { ItemTarget } from "../types/item-target";
import PostponeQuestion from "./PostponeQuestion.vue";

vi.mock("../api/day-planner.api", () => ({
  createTodo: vi.fn(),
  deleteTodo: vi.fn(),
  rescheduleTodo: vi.fn(),
  updateTodo: vi.fn(),
}));
vi.mock("../api/postpone.api", () => ({
  answerPostpone: vi.fn(),
  getPostponeSettings: vi.fn(),
  restoreTodo: vi.fn(),
  savePostponeSettings: vi.fn(),
}));
vi.mock("../api/questlog.api", () => ({ unplanQuest: vi.fn() }));
vi.mock("../api/todo-hierarchy.api", () => ({
  getDeletionPreview: vi.fn(),
}));
vi.mock("./QuestNotes.vue", () => import("../test/quest-notes-stub"));
enableAutoUnmount(afterEach);
const ticks = provideTestTicks();

const TODAY = "2026-11-25";
const TOMORROW = "2026-11-26";

/** "Steuer sortieren", put off twice, on today: moving it on asks. */
const quest = (over: Partial<ItemTarget> = {}): ItemTarget => ({
  kind: "todo",
  targetId: 7,
  title: "Steuer sortieren",
  date: TODAY,
  postponed: { count: 2, since: "2026-11-23", question: 3 },
  ...over,
});

const start = vi.fn();
function render() {
  const timer = { start } as unknown as TimerController;
  return mount(PostponeQuestion, {
    global: {
      provide: { [timerKey as symbol]: timer },
      stubs: {
        ModalDialog: {
          props: ["title"],
          emits: ["close"],
          template:
            "<section><h2>{{ title }}</h2><slot /><button data-close @click=\"$emit('close')\">Schließen</button></section>",
        },
      },
    },
  });
}
type Wrapper = ReturnType<typeof render>;
const button = (wrapper: Wrapper, label: string) => {
  const found = wrapper.findAll("button").find((item) => item.text() === label);
  if (!found) throw new Error(`No button "${label}"`);
  return found;
};
const has = (wrapper: Wrapper, label: string) =>
  wrapper.findAll("button").some((item) => item.text() === label);

/** Opens the question for a move to `date`; resolves with the door's answer. */
async function asked(
  first = false,
  target = quest(),
  date = TOMORROW,
): Promise<{ wrapper: Wrapper; go: Promise<boolean> }> {
  vi.mocked(getPostponeSettings).mockResolvedValue({
    askOnPostpone: true,
    firstQuestionShown: !first,
  });
  const wrapper = render();
  const go = askBeforePostpone(target, date);
  await flushPromises();
  return { wrapper, go };
}

describe("PostponeQuestion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00Z`));
    vi.mocked(getDeletionPreview).mockResolvedValue({
      confirmationToken: "token",
      todos: [],
      timers: [],
    });
  });
  afterEach(() => {
    usePostponeQuestion().close();
    vi.useRealTimers();
  });

  it("asks in the spec's words before the 3rd time", async () => {
    const { wrapper } = await asked();
    expect(wrapper.find("h2").text()).toBe(
      "„Steuer sortieren“ zum 3. Mal verschieben?",
    );
    expect(wrapper.text()).toContain(
      "Sie wartet seit Montag. Ist sie dir noch wichtig?",
    );
    for (const label of [
      "Ja, heute machen",
      "Später, zurück in den Questlog",
      "Nicht mehr wichtig, löschen",
      "Trotzdem auf morgen",
    ])
      expect(has(wrapper, label)).toBe(true);
    expect(has(wrapper, "Nicht mehr nachfragen")).toBe(false);
  });

  it("does not ask for a move that does not put it off, nor while switched off", async () => {
    expect(await askBeforePostpone(quest(), TODAY)).toBe(true);
    expect(
      await askBeforePostpone(
        quest({ postponed: { count: 1, since: TODAY, question: null } }),
        TOMORROW,
      ),
    ).toBe(true);
    expect(getPostponeSettings).not.toHaveBeenCalled();
  });

  it("„Trotzdem auf morgen“ stores the answer and lets the move go on", async () => {
    const { wrapper, go } = await asked();
    await button(wrapper, "Trotzdem auf morgen").trigger("click");
    expect(await go).toBe(true);
    expect(answerPostpone).toHaveBeenCalledWith(7);
    expect(wrapper.find("h2").exists()).toBe(false);
  });

  it("closing keeps the quest where it is and stores no answer", async () => {
    const { wrapper, go } = await asked();
    await wrapper.find("[data-close]").trigger("click");
    expect(await go).toBe(false);
    expect(answerPostpone).not.toHaveBeenCalled();
  });

  it("the very first question also offers „Nicht mehr nachfragen“", async () => {
    vi.mocked(savePostponeSettings).mockResolvedValue({
      askOnPostpone: false,
      firstQuestionShown: true,
    });
    const { wrapper, go } = await asked(true);
    await button(wrapper, "Nicht mehr nachfragen").trigger("click");
    expect(await go).toBe(true);
    expect(savePostponeSettings).toHaveBeenCalledWith(false);
    expect(answerPostpone).toHaveBeenCalledWith(7);
  });

  it("„Später“ puts it back into the Questlog instead of moving it", async () => {
    const { wrapper, go } = await asked();
    await button(wrapper, "Später, zurück in den Questlog").trigger("click");
    expect(await go).toBe(false);
    expect(unplanQuest).toHaveBeenCalledWith(7);
  });

  it("„Nicht mehr wichtig“ deletes it, and the toast brings it back", async () => {
    const { wrapper, go } = await asked();
    await button(wrapper, "Nicht mehr wichtig, löschen").trigger("click");
    expect(await go).toBe(false);
    expect(deleteTodo).toHaveBeenCalledWith(7, "token");
    // The app's one toast offers the undo, not a second one of its own.
    expect(wrapper.findComponent({ name: "UndoToast" }).exists()).toBe(false);
    expect(ticks.controller.undo.value?.label).toBe(
      "„Steuer sortieren“ gelöscht",
    );
    await ticks.controller.undoLast();
    await flushPromises();
    expect(restoreTodo).toHaveBeenCalledWith(7);
  });

  it("offers the undo again when bringing the quest back fails", async () => {
    vi.mocked(restoreTodo).mockRejectedValueOnce(new Error("Offline"));
    const { wrapper } = await asked();
    await button(wrapper, "Nicht mehr wichtig, löschen").trigger("click");
    await flushPromises();
    await ticks.controller.undoLast();
    await flushPromises();
    expect(ticks.controller.undo.value?.label).toBe(
      "„Steuer sortieren“ gelöscht",
    );
  });

  describe("after „Ja, heute machen“", () => {
    async function today(target = quest()) {
      const { wrapper, go } = await asked(false, target);
      await button(wrapper, "Ja, heute machen").trigger("click");
      await flushPromises();
      return { wrapper, go };
    }

    it("keeps a quest of today on today and asks what held it up", async () => {
      const { wrapper, go } = await today();
      expect(await go).toBe(false);
      expect(rescheduleTodo).not.toHaveBeenCalled();
      expect(answerPostpone).toHaveBeenCalledWith(7);
      expect(wrapper.find("h2").text()).toBe("Was hat dich bisher abgehalten?");
      for (const label of [
        "Zu groß",
        "Unklar, was zu tun ist",
        "Keine Lust",
        "Kam immer etwas dazwischen",
        "Einfach auf heute legen",
      ])
        expect(has(wrapper, label)).toBe(true);
    });

    it("brings a quest left behind to today", async () => {
      await today(quest({ date: "2026-11-23" }));
      expect(rescheduleTodo).toHaveBeenCalledWith(7, TODAY, true);
    });

    it("zu groß: the first step as a sub-quest on today", async () => {
      const { wrapper } = await today();
      await button(wrapper, "Zu groß").trigger("click");
      await wrapper.find('input[name="firstStep"]').setValue("Belege suchen");
      await wrapper.find("form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenCalledWith({
        title: "Belege suchen",
        parentId: 7,
        scheduledDate: TODAY,
        timeOfDay: null,
        plannedDurationMinutes: null,
      });
      expect(wrapper.find("h2").exists()).toBe(false);
    });

    it("unklar: opens the quest's notes", async () => {
      const { wrapper } = await today();
      await button(wrapper, "Unklar, was zu tun ist").trigger("click");
      await button(wrapper, "Notizen öffnen").trigger("click");
      expect(wrapper.find('[data-notes="todo-7"]').exists()).toBe(true);
    });

    it("keine Lust: a stopwatch with a 5-minute Soll", async () => {
      const { wrapper } = await today();
      await button(wrapper, "Keine Lust").trigger("click");
      await button(wrapper, "Nur 5 Minuten").trigger("click");
      expect(start).toHaveBeenCalledWith({
        kind: "todo",
        targetId: 7,
        title: "Steuer sortieren",
        targetMinutes: 5,
      });
    });

    it("kam etwas dazwischen: a time today", async () => {
      const { wrapper } = await today();
      await button(wrapper, "Kam immer etwas dazwischen").trigger("click");
      await wrapper.find('input[name="timeOfDay"]').setValue("16:30");
      await wrapper.find("form").trigger("submit");
      await flushPromises();
      expect(updateTodo).toHaveBeenCalledWith(7, {
        scheduledDate: TODAY,
        timeOfDay: "16:30",
      });
    });
  });
});
