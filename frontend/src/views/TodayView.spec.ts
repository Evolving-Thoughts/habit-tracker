import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDate } from "../utils/field-format";
import { defineComponent, h, KeepAlive } from "vue";
import { notifyDataChanged } from "../composables/data-sync";
import {
  getHabits,
  getPlan,
  getToday,
  getTodos,
  reorderDay,
  restoreDayPlaces,
  setEventDone,
  createTodo,
  createHabit,
  getHabit,
  changeHabitSchedule,
  deleteHabit,
  rescheduleTodo,
  updateOccurrenceStatus,
  updateTodo as updateTodoFields,
  updateTodoCompletion,
} from "../api/day-planner.api";
import type {
  DayPlannerHabitItem,
  DayPlannerResponse,
} from "../types/day-planner";
import type { MonthChallenge } from "../types/month-challenge";
import type { DropTarget } from "../composables/useSortable";
import TodayView from "./TodayView.vue";
import {
  aDayPlanner,
  aHabit,
  aMonthChallenge,
  aPlannerHabit,
  aPlannerTodo,
  aTodo,
  aWeekHabitEntry,
  aWeekTodoEntry,
} from "../test/builders";
import { getHistory } from "../api/history.api";
import { answerAdoption } from "../api/month-challenges.api";
import { deleteWorkLog } from "../api/work-logs.api";
import type { HistoryWorkLog } from "../types/history";
import { getTodoHierarchy } from "../api/todo-hierarchy.api";
import { createTimerController, timerKey } from "../composables/useTimer";
import { startTimer } from "../api/timers.api";
import { resetDeviceChoices } from "../composables/device-choice";
import { provideTestTicks } from "../test/ticks";

const ticks = provideTestTicks();
const routerPush = vi.hoisted(() => vi.fn());
const routerReplace = vi.hoisted(() => vi.fn());
/** The address Heute reads its day from (`?tag=`). */
const route = vi.hoisted(() => ({ query: {} as Record<string, string> }));
vi.mock("vue-router", async (original) => ({
  ...(await original<typeof import("vue-router")>()),
  useRouter: () => ({ push: routerPush, replace: routerReplace }),
  useRoute: () => route,
}));
vi.mock("../api/history.api", () => ({ getHistory: vi.fn() }));
vi.mock("../api/timers.api", () => ({
  getCurrentTimer: vi.fn(),
  startTimer: vi.fn(),
  timerAction: vi.fn(),
  changeTimerTarget: vi.fn(),
}));
/* Every list's options, so a test can drop a card on a day pill. */
const sortables = vi.hoisted(
  () => [] as { dropTarget?: DropTarget | DropTarget[] }[],
);
/** The drop target of a list that takes cards on `selector`. */
const dropTargetOf = (
  options: { dropTarget?: DropTarget | DropTarget[] },
  selector: string,
): DropTarget | undefined =>
  [options.dropTarget ?? []].flat().find((target) => target.selector === selector);
vi.mock("../composables/useSortable", async (original) => {
  const real = await original<typeof import("../composables/useSortable")>();
  return {
    ...real,
    useSortable: (...args: Parameters<typeof real.useSortable>) => {
      sortables.push(args[1]);
      return real.useSortable(...args);
    },
  };
});
vi.mock("../api/work-logs.api", () => ({
  createWorkLog: vi.fn(),
  updateWorkLog: vi.fn(),
  deleteWorkLog: vi.fn(),
}));
vi.mock("../api/month-challenges.api", () => ({ answerAdoption: vi.fn() }));
vi.mock("../api/categories.api", () => ({
  getCategories: vi.fn(async () => []),
}));
vi.mock("../components/QuestNotes.vue", () => import("../test/quest-notes-stub"));
vi.mock("../api/todo-hierarchy.api", () => ({
  getTodoHierarchy: vi.fn(async () => []),
  getDeletionPreview: vi.fn(async () => ({
    confirmationToken: "token",
    todos: [],
    timers: [],
  })),
}));
vi.mock("../api/day-planner.api", () => ({
  getToday: vi.fn(),
  getTodos: vi.fn(),
  getHabits: vi.fn(),
  getPlan: vi.fn(),
  reorderDay: vi.fn(),
  restoreDayPlaces: vi.fn(),
  setEventDone: vi.fn(),
  createTodo: vi.fn(),
  createHabit: vi.fn(),
  updateOccurrenceStatus: vi.fn(),
  updateTodoCompletion: vi.fn(),
  rescheduleTodo: vi.fn(),
  rescheduleOccurrence: vi.fn(),
  getTodo: vi.fn(),
  getHabit: vi.fn(),
  updateTodo: vi.fn(),
  updateHabit: vi.fn(),
  changeHabitSchedule: vi.fn(),
  deleteTodo: vi.fn(),
  deleteHabit: vi.fn(),
}));

enableAutoUnmount(afterEach);

const getTodayMock = vi.mocked(getToday);
const updateTodoMock = vi.mocked(updateTodoCompletion);
const updateOccurrenceMock = vi.mocked(updateOccurrenceStatus);

/** "Auf morgen" in the head, the pill before ‹ ›, on every width. */
async function openPostpone(wrapper: ReturnType<typeof mount>): Promise<void> {
  await wrapper
    .get('.today-view__header [aria-label="Offenes auf morgen verschieben"]')
    .trigger("click");
  await flushPromises();
}

describe("TodayView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // 08:00 in Berlin.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));

    getTodayMock.mockResolvedValue(aDayPlanner());
    updateTodoMock.mockResolvedValue(undefined);
    updateOccurrenceMock.mockResolvedValue(undefined);
    vi.mocked(rescheduleTodo).mockResolvedValue(undefined as never);
    vi.mocked(reorderDay).mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it("shows loading while the initial request is pending", async () => {
    let resolveRequest!: (planner: DayPlannerResponse) => void;

    getTodayMock.mockReturnValueOnce(
      new Promise<DayPlannerResponse>((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const wrapper = mount(TodayView);

    expect(
      wrapper.find('[aria-label="Tagesplan wird geladen"]').exists(),
    ).toBe(true);
    expect(getTodayMock).toHaveBeenCalledTimes(1);

    resolveRequest(aDayPlanner());
    await flushPromises();

    expect(
      wrapper.find('[aria-label="Tagesplan wird geladen"]').exists(),
    ).toBe(false);
  });

  it("shows an empty state after loading an empty planner", async () => {
    const wrapper = mount(TodayView);

    await flushPromises();

    expect(wrapper.get("h1").text()).toBe("Freitag, 2. Okt.");
    expect(wrapper.text()).toContain("Für heute ist nichts geplant.");
    expect(wrapper.findAll(".planner-item")).toHaveLength(0);
  });

  it("keeps the calm line for an account that only has an empty day", async () => {
    vi.mocked(getTodos).mockResolvedValue([aTodo({ id: 7 })]);
    vi.mocked(getHabits).mockResolvedValue([]);
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.text()).toContain("Für heute ist nichts geplant.");
    expect(wrapper.find(".today-welcome").exists()).toBe(false);
  });

  describe("for a brand-new account", () => {
    beforeEach(() => {
      vi.mocked(getTodos).mockResolvedValue([]);
      vi.mocked(getHabits).mockResolvedValue([]);
    });

    it("explains the four words and offers starters and one way to begin", async () => {
      const wrapper = mount(TodayView);
      await flushPromises();
      const welcome = wrapper.get(".today-welcome");
      expect(wrapper.text()).not.toContain("Für heute ist nichts geplant.");
      expect(welcome.findAll("dt").map((term) => term.text())).toEqual([
        "Quest",
        "Daily",
        "Kampagne",
        "Questlog",
      ]);
      expect(
        welcome.findAll(".today-welcome__starter").map((b) => b.text()),
      ).toEqual([
        "Wasser trinken Daily",
        "Spazieren gehen Daily",
        "Einkaufen Quest für heute",
      ]);
      expect(welcome.findAll(".btn--primary").map((b) => b.text())).toEqual([
        "Erste Quest anlegen",
      ]);
      await welcome.get(".today-welcome__create").trigger("click");
      expect(wrapper.find("dialog .create-todo").exists()).toBe(true);
    });

    it("fills the quick add with a quest starter and creates nothing yet", async () => {
      const wrapper = mount(TodayView);
      await flushPromises();
      const einkaufen = wrapper
        .findAll(".today-welcome__starter")
        .find((button) => button.text().startsWith("Einkaufen"))!;
      await einkaufen.trigger("click");
      expect(
        (wrapper.get('input[name="quickTitle"]').element as HTMLInputElement)
          .value,
      ).toBe("Einkaufen");
      expect(createTodo).not.toHaveBeenCalled();
    });

    it("opens Neues Daily with the title of a daily starter", async () => {
      const wrapper = mount(TodayView);
      await flushPromises();
      await wrapper.get(".today-welcome__starter").trigger("click");
      await flushPromises();
      expect(wrapper.get("dialog h2").text()).toBe("Neues Daily");
      expect(
        (wrapper.get('dialog input[name="title"]').element as HTMLInputElement)
          .value,
      ).toBe("Wasser trinken");
      expect(createHabit).not.toHaveBeenCalled();
    });

    it("keeps the calm line when the account cannot be asked", async () => {
      vi.mocked(getTodos).mockRejectedValue(new Error("offline"));
      const wrapper = mount(TodayView);
      await flushPromises();
      expect(wrapper.text()).toContain("Für heute ist nichts geplant.");
    });

    it("does not ask while the day has entries", async () => {
      getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
      mount(TodayView);
      await flushPromises();
      expect(getTodos).not.toHaveBeenCalled();
    });
  });

  it("relates worked time and quest hours in one line in the head", async () => {
    getTodayMock.mockResolvedValue({
      ...aDayPlanner({ items: [aPlannerTodo()] }),
      workedMinutes: 100,
      questHours: {
        todayMinutes: 80,
        weekMinutes: 251,
        weeklyTargetMinutes: 1200,
      },
    });
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.get(".today-view__progress").text()).toBe(
      "0 von 1 erledigt",
    );
    expect(
      wrapper.get(".today-view__time").text().replace(/ /g, " "),
    ).toBe(
      "1 Std. 40 Min. gearbeitet, davon 1 Std. 20 Min. auf Kampagnen · Woche 4 Std. 11 Min. von 20 Std.",
    );
  });

  it("keeps count and time as two lines, each part whole", async () => {
    getTodayMock.mockResolvedValue({
      ...aDayPlanner({ items: [
        aPlannerTodo(),
        aPlannerTodo({ todoId: 2, title: "Alt", isOverdue: true }),
      ] }),
      workedMinutes: 70,
      questHours: { todayMinutes: 0, weekMinutes: 70, weeklyTargetMinutes: null },
    });
    const wrapper = mount(TodayView);
    await flushPromises();
    const progress = wrapper.get(".today-view__progress");
    const time = wrapper.get(".today-view__time");
    // Two paragraphs, never one running line.
    expect(progress.element.tagName).toBe("P");
    expect(time.element.tagName).toBe("P");
    expect(
      progress.findAll(".today-view__progress-part").map((part) => part.text()),
    ).toEqual(["0 von 1 erledigt ·", "1 von früher"]);
    expect(
      time
        .findAll(".today-view__time-part")
        .map((part) => part.text().replace(/ /g, " ")),
    ).toEqual(["1 Std. 10 Min. gearbeitet ·", "Kampagnen diese Woche 1 Std. 10 Min."]);
  });

  it("leaves the time line out without measured time and goal", async () => {
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.find(".today-view__time").exists()).toBe(false);
  });

  it("shows an error when loading fails", async () => {
    getTodayMock.mockRejectedValueOnce(new Error("Backend nicht erreichbar"));

    const wrapper = mount(TodayView);

    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Backend nicht erreichbar",
    );
  });

  it("arranges focus, catch-up and the resolved items", async () => {
    getTodayMock.mockResolvedValueOnce(
      aDayPlanner({ items: [
        aPlannerTodo({
          title: "Überfälliges Quest",
          scheduledDate: "2026-10-01",
          isOverdue: true,
        }),
        aPlannerHabit({ title: "Offenes Daily" }),
        aPlannerTodo({
          todoId: 2,
          title: "Erledigtes Quest",
          status: "completed",
          completedAt: "2026-10-02T10:00:00.000Z",
        }),
        aPlannerHabit({
          occurrenceId: 21,
          title: "Übersprungenes Daily",
          status: "skipped",
        }),
      ] }),
    );

    const wrapper = mount(TodayView);
    await flushPromises();

    expect(wrapper.get(".focus").text()).toContain("Offenes Daily");
    // Skipped counts neither as done nor as planned; earlier work is named.
    expect(wrapper.get(".today-view__progress").text()).toBe(
      "1 von 2 erledigt · 1 von früher · 1 übersprungen",
    );
    const catchUp = wrapper.get(".catch-up__toggle");
    expect(catchUp.text()).toContain("1 Eintrag von früher");
    expect(wrapper.text()).not.toContain("Überfälliges Quest");
    await catchUp.trigger("click");
    expect(wrapper.get(".catch-up__body").text()).toContain(
      "Überfälliges Quest",
    );

    const resolved = wrapper.get(".resolved__toggle");
    expect(resolved.text()).toContain("2 abgeschlossen");
    await resolved.trigger("click");
    expect(wrapper.findAll("#resolved-list .planner-item")).toHaveLength(2);
  });

  it("lists appointments in the order of the day, anchored by their time", async () => {
    getTodayMock.mockResolvedValueOnce({
      ...aDayPlanner({ items: [
        aPlannerTodo({ todoId: 3, title: "Zahnarzt", timeOfDay: "14:00" }),
        aPlannerTodo(),
        aPlannerTodo({ todoId: 2, title: "Bewerbung" }),
        aPlannerHabit({ title: "Lesen" }),
      ] }),
      externalEvents: [
        {
          id: 5,
          title: "Mittagessen",
          start: "2026-10-02T10:00:00.000Z",
          end: "2026-10-02T11:00:00.000Z",
          dayPosition: null,
          done: false,
        },
      ],
    });
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.get("#focus-title").text()).toBe("NestJS lernen");
    // In the order the server sends: appointments stand where they are anchored.
    expect(
      wrapper.findAll(".order .planner-item h3").map((row) => row.text()),
    ).toEqual(["Zahnarzt", "Bewerbung", "Lesen"]);
    const appointment = wrapper.get(".day-rows__appointment");
    expect(appointment.text()).toContain("14:00");
    // A place to drop a card next to, but it never lifts itself.
    expect(appointment.attributes("data-sort-key")).toBe("todo-3");
    expect(appointment.attributes("data-sort-anchor")).toBeUndefined();
    expect(wrapper.get(".day-rows__event").text()).toContain(
      "12:00Mittagessen",
    );
    expect(wrapper.find(".timeline").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Termine");
  });

  it("ticks a Google event off into abgeschlossen and opens it again", async () => {
    const event = {
      id: 5,
      title: "Mittagessen",
      start: "2026-10-02T10:00:00.000Z",
      end: "2026-10-02T11:00:00.000Z",
      dayPosition: null,
      done: false,
    };
    getTodayMock.mockResolvedValue({
      ...aDayPlanner({ items: [aPlannerTodo()] }),
      externalEvents: [event],
    });
    vi.mocked(setEventDone).mockResolvedValue(undefined);
    const wrapper = mount(TodayView);
    await flushPromises();
    // The server answers with the tick from now on.
    getTodayMock.mockResolvedValue({
      ...aDayPlanner({ items: [aPlannerTodo()] }),
      externalEvents: [{ ...event, done: true }],
    });
    await wrapper.get('[aria-label="Mittagessen abhaken"]').trigger("click");
    await flushPromises();
    expect(setEventDone).toHaveBeenCalledWith(5, true);
    expect(wrapper.find(".day-rows__event").exists()).toBe(false);
    // Not a quest: the count stays "0 von 1", the section counts it.
    const resolved = wrapper.get(".resolved__toggle");
    expect(resolved.text()).toContain("1 abgeschlossen");
    await resolved.trigger("click");
    getTodayMock.mockResolvedValue({
      ...aDayPlanner({ items: [aPlannerTodo()] }),
      externalEvents: [event],
    });
    await wrapper
      .get('[aria-label="Mittagessen wieder öffnen"]')
      .trigger("click");
    await flushPromises();
    expect(setEventDone).toHaveBeenLastCalledWith(5, false);
    expect(wrapper.find(".day-rows__event").exists()).toBe(true);
  });

  it("asks quietly about an appointment that is over and still open", async () => {
    getTodayMock.mockResolvedValueOnce(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 3, title: "Frühsport", timeOfDay: "06:30" }),
        aPlannerTodo(),
      ] }),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    const row = wrapper.get(".day-rows__appointment--past");
    expect(row.text()).toContain("Vorbei – erledigt?");
    expect(
      row.find('[aria-label="Frühsport erledigen"]').exists(),
    ).toBe(true);
    // The move waits in "…", as its first entry; the card stays compact.
    expect(row.find("[data-move-button]").exists()).toBe(false);
    await row.get('[aria-label="Aktionen für Frühsport"]').trigger("click");
    const entries = wrapper.findAll("[role=menuitem]");
    expect(entries[0]!.text()).toContain("Anderer Tag …");
    expect(entries[0]!.attributes("aria-label")).toBe(
      "Frühsport auf einen anderen Tag",
    );
    await entries[0]!.trigger("click");
    await flushPromises();
    expect(wrapper.find(".modal-dialog").exists()).toBe(true);
  });

  it("shows the week's campaign hours against the goal as a slim bar, figures kept whole", async () => {
    getTodayMock.mockResolvedValue({
      ...aDayPlanner({ items: [aPlannerTodo()] }),
      questHours: {
        todayMinutes: 0,
        weekMinutes: 260,
        weeklyTargetMinutes: 1200,
      },
    });
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.get(".today-view__time").text()).toBe(
      "Kampagnen diese Woche 4 Std. 20 Min. von 20 Std.",
    );
    const bar = wrapper.get('[role="progressbar"]');
    expect(bar.attributes("aria-valuetext")).toBe("4 Std. 20 Min. von 20 Std.");
    expect(bar.get("span").attributes("style")).toContain("width: 22%");
  });

  /* The order's rules: day-move.spec.ts; showing and taking back: useOrderChanges.spec.ts. */
  it("sorts with Nach oben in the menu and keeps the focus on its menu button", async () => {
    const anchor = aPlannerTodo({ todoId: 3, title: "Zahnarzt", timeOfDay: "14:00" });
    const first = aPlannerTodo();
    const second = aPlannerTodo({ todoId: 2, title: "Bewerbung" });
    const third = aPlannerHabit({ title: "Lesen" });
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [anchor, first, second, third] }),
    );
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();

    const trigger = (title: string) =>
      wrapper.get(`button[aria-label="Aktionen für ${title}"]`);
    await trigger("Lesen").trigger("click");
    await wrapper.get('[aria-label="Lesen nach oben"]').trigger("click");
    await flushPromises();

    expect(reorderDay).toHaveBeenCalledWith([
      { type: "todo", id: 3 },
      { type: "todo", id: 1 },
      { type: "habit", id: 20 },
      { type: "todo", id: 2 },
    ]);
    expect(document.activeElement).toBe(trigger("Lesen").element);
  });

  it("moves everything open to tomorrow after asking and names what stays", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 3, title: "Zahnarzt", timeOfDay: "14:00" }),
        aPlannerTodo(),
        aPlannerTodo({ todoId: 2, title: "Bewerbung" }),
        // Carried over from earlier: it goes along.
        aPlannerTodo({
          todoId: 4,
          title: "Rechnung",
          scheduledDate: "2026-09-30",
          isOverdue: true,
        }),
        // This daily cannot move: its window ends today.
        aPlannerHabit({ title: "Lesen", moveUntil: "2026-10-02" }),
      ] }),
    );
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();

    await openPostpone(wrapper);
    expect(rescheduleTodo).not.toHaveBeenCalled();
    const text = document.body.textContent;
    expect(text).toContain(
      "4 offene Einträge wandern auf morgen und reihen sich dort hinten ein. Termine behalten ihre Uhrzeit.",
    );
    expect(text).toContain("„Lesen“ bleibt: Sein Zeitraum endet heute.");
    document
      .querySelector<HTMLButtonElement>("[data-postpone-confirm]")!
      .click();
    await flushPromises();

    // The appointment moves with its time: no question at the server.
    expect(
      vi.mocked(rescheduleTodo).mock.calls.map(([id, date, fixed]) => [id, date, fixed]),
    ).toEqual(
      expect.arrayContaining([
        [1, "2026-10-03", true],
        [2, "2026-10-03", true],
        [3, "2026-10-03", true],
        [4, "2026-10-03", true],
      ]),
    );
    expect(rescheduleTodo).toHaveBeenCalledTimes(4);
    // What was carried over comes last.
    expect(vi.mocked(rescheduleTodo).mock.calls.at(-1)![0]).toBe(4);
  });

  it("keeps Auf morgen in the head on a phone, with the same question", async () => {
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: query === "(max-width: 39.99rem)",
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    try {
      getTodayMock.mockResolvedValue(
        aDayPlanner({ items: [aPlannerTodo(), aPlannerTodo({ todoId: 2, title: "Bewerbung" })] }),
      );
      const wrapper = mount(TodayView, { attachTo: document.body });
      await flushPromises();
      const pill = wrapper.get(
        '.today-view__header [aria-label="Offenes auf morgen verschieben"]',
      );
      expect(pill.text()).toBe("Auf morgen");
      await openPostpone(wrapper);
      expect(document.body.textContent).toContain(
        "2 offene Einträge wandern auf morgen",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks before completing a campaign planned for today with open quests", async () => {
    const book = { id: 1, title: "NestJS lernen", color: null, icon: null };
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo({ campaign: book })] }));
    vi.mocked(getTodoHierarchy).mockResolvedValue([
      { id: 1, parentId: null, progress: { todoCount: 2, doneCount: 0 } } as never,
    ]);
    const wrapper = mount(TodayView);
    await flushPromises();
    await wrapper
      .get('button[aria-label="NestJS lernen erledigen"]')
      .trigger("click");
    await flushPromises();
    expect(ticks.controller.question.value).toEqual({
      title: "NestJS lernen",
      open: 2,
    });
    expect(updateTodoMock).not.toHaveBeenCalled();
    ticks.controller.answerCampaign(true);
    await flushPromises();
    expect(updateTodoMock).toHaveBeenCalledWith(1, true);
    expect(ticks.controller.undo.value?.label).toBe(
      "„NestJS lernen“ abgeschlossen",
    );
  });

  it("offers to load Heute again after a failure", async () => {
    getTodayMock
      .mockRejectedValueOnce(new Error("Der Server hatte gerade einen Fehler."))
      .mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
    const wrapper = mount(TodayView);
    await flushPromises();
    const retry = wrapper
      .findAll("button")
      .find((button) => button.text() === "Erneut versuchen")!;
    await retry.trigger("click");
    await flushPromises();
    expect(getTodayMock).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("NestJS lernen");
  });

  it("completes the focus, reloads and offers undo", async () => {
    getTodayMock
      .mockResolvedValueOnce(aDayPlanner({ items: [aPlannerTodo()] }))
      .mockResolvedValue(
        aDayPlanner({ items: [
          aPlannerTodo({
            status: "completed",
            completedAt: "2026-10-02T10:00:00.000Z",
          }),
        ] }),
      );

    const wrapper = mount(TodayView);
    await flushPromises();

    await wrapper
      .get('button[aria-label="NestJS lernen erledigen"]')
      .trigger("click");
    await flushPromises();

    expect(updateTodoMock).toHaveBeenCalledWith(1, true);
    expect(getTodayMock).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain("Alles für heute erledigt.");
    expect(ticks.controller.undo.value?.label).toBe("„NestJS lernen“ erledigt");

    await ticks.controller.undoLast();
    await flushPromises();
    expect(updateTodoMock).toHaveBeenLastCalledWith(1, false);
  });

  it("shows an update error without reloading the planner", async () => {
    getTodayMock.mockResolvedValueOnce(aDayPlanner({ items: [aPlannerTodo()] }));
    updateTodoMock.mockRejectedValueOnce(new Error("Speichern fehlgeschlagen"));

    const wrapper = mount(TodayView);
    await flushPromises();

    const done = wrapper.get<HTMLButtonElement>(
      'button[aria-label="NestJS lernen erledigen"]',
    );
    await done.trigger("click");
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Speichern fehlgeschlagen",
    );
    expect(getTodayMock).toHaveBeenCalledTimes(1);
    expect(wrapper.get("#focus-title").text()).toBe("NestJS lernen");
    expect(done.element.disabled).toBe(false);
    expect(ticks.controller.undo.value).toBeNull();
  });

  it("disables an item while its update is pending", async () => {
    let resolveUpdate!: () => void;

    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
    updateTodoMock.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveUpdate = resolve;
      }),
    );

    const wrapper = mount(TodayView);
    await flushPromises();

    const button = wrapper.get<HTMLButtonElement>(
      'button[aria-label="NestJS lernen erledigen"]',
    );
    await button.trigger("click");

    expect(button.element.disabled).toBe(true);
    expect(updateTodoMock).toHaveBeenCalledTimes(1);

    resolveUpdate();
    await flushPromises();
  });

  it("plans every movable carried-over item for today in one go", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({
          title: "Alt eins",
          scheduledDate: "2026-09-30",
          isOverdue: true,
        }),
        aPlannerTodo({
          todoId: 2,
          title: "Alt zwei",
          scheduledDate: "2026-10-01",
          isOverdue: true,
        }),
        aPlannerTodo({
          todoId: 3,
          title: "Termin von gestern",
          scheduledDate: "2026-10-01",
          timeOfDay: "11:00",
          isOverdue: true,
        }),
      ] }),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    await wrapper.get(".catch-up__toggle").trigger("click");

    const all = wrapper.get(".catch-up__all");
    expect(all.text()).toBe("Alle 2 heute einplanen");
    await all.trigger("click");
    await flushPromises();

    expect(vi.mocked(rescheduleTodo).mock.calls).toEqual([
      [1, "2026-10-02", false],
      [2, "2026-10-02", false],
    ]);
  });

  it("holds Alle heute einplanen for the whole batch and says how far it got", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [1, 2, 3].map((todoId) =>
        aPlannerTodo({
          todoId,
          title: `Alt ${todoId}`,
          scheduledDate: "2026-10-01",
          isOverdue: true,
        }),
      ) }),
    );
    let finishFirst!: () => void;
    vi.mocked(rescheduleTodo)
      .mockImplementationOnce(
        () => new Promise((resolve) => (finishFirst = () => resolve(undefined as never))),
      )
      .mockRejectedValueOnce(new Error("Gesperrt"));
    const wrapper = mount(TodayView);
    await flushPromises();
    await wrapper.get(".catch-up__toggle").trigger("click");
    await wrapper.get(".catch-up__all").trigger("click");
    finishFirst();
    // Between two writes the button stays shut: no second batch.
    await flushPromises();
    await flushPromises();

    expect(rescheduleTodo).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain("Gesperrt");
    expect(wrapper.text()).toContain("1 von 3 Einträgen steht jetzt bei heute.");
  });
});

describe("TodayView habit schedule editing", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T12:00:00Z"));
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerHabit()] }));
    vi.mocked(getHabit).mockResolvedValue(
      aHabit({
      currentSchedule: {
        id: 100,
        effectiveFrom: "2026-10-01",
        effectiveAt: "2026-10-01T08:00:00Z",
        endsAt: null,
        cancelledAt: null,
        firstDueDate: "2026-10-01",
        schedule: {
          type: "interval",
          intervalDays: 2,
          missedOccurrencePolicy: "carry_over",
        },
      },
    }),
    );
  });
  afterEach(() => vi.useRealTimers());

  it("saves a future rule and reloads the planner", async () => {
    vi.mocked(changeHabitSchedule).mockResolvedValue(await getHabit(10));
    const wrapper = mount(TodayView);
    await flushPromises();
    await wrapper
      .get('button[aria-label="Joggen bearbeiten"]')
      .trigger("click");
    await flushPromises();
    await wrapper.get('input[name="changeSchedule"]').setValue(true);
    await wrapper.get('input[name="effectiveFrom"]').setValue("2026-10-10");
    await wrapper.get('input[name="intervalDays"]').setValue("4");
    await wrapper.get(".item-editor form").trigger("submit");
    await flushPromises();
    expect(changeHabitSchedule).toHaveBeenCalledWith(10, {
      effectiveFrom: "2026-10-10",
      schedule: {
        type: "interval",
        intervalDays: 4,
        missedOccurrencePolicy: "carry_over",
      },
    });
    expect(getTodayMock).toHaveBeenCalledTimes(2);
    expect(wrapper.find(".item-editor").exists()).toBe(false);
  });
});

describe("TodayView creation flow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getTodayMock.mockResolvedValue(aDayPlanner());
    vi.mocked(createHabit).mockResolvedValue(aHabit());
    vi.mocked(createTodo).mockResolvedValue(aTodo({ title: "Test" }));
  });

  it("hides the forms until plus is clicked, then offers Quest | Daily", async () => {
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.find("dialog").exists()).toBe(false);
    expect(wrapper.find(".create-todo").exists()).toBe(false);
    await wrapper
      .get('button[aria-label="Eintrag erstellen"]')
      .trigger("click");
    expect(wrapper.find('[data-test="kind-todo"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="kind-habit"]').exists()).toBe(true);
    expect(wrapper.find("dialog .create-todo").exists()).toBe(true);
  });
  it.each(["todo", "habit"] as const)(
    "creates a %s through plus and refreshes the planner",
    async (kind) => {
      const wrapper = mount(TodayView);
      await flushPromises();
      await wrapper
        .get('button[aria-label="Eintrag erstellen"]')
        .trigger("click");
      await wrapper.get(`[data-test="kind-${kind}"]`).setValue(true);
      await wrapper.get('dialog input[name="title"]').setValue("Test");
      await wrapper.get("dialog form").trigger("submit");
      await flushPromises();
      expect(kind === "todo" ? createTodo : createHabit).toHaveBeenCalledTimes(
        1,
      );
      expect(wrapper.find("dialog").exists()).toBe(false);
      expect(getTodayMock).toHaveBeenCalledTimes(2);
      expect(wrapper.get('[role="status"]').text()).toContain(
        kind === "todo" ? "Quest erstellt" : "Daily erstellt",
      );
    },
  );
  describe("the day shown is the day a new quest is planned for", () => {
    afterEach(() => (route.query = {}));
    const openCreation = async () => {
      const wrapper = mount(TodayView);
      await flushPromises();
      await wrapper
        .get('button[aria-label="Eintrag erstellen"]')
        .trigger("click");
      return wrapper;
    };
    const day = (wrapper: ReturnType<typeof mount>) =>
      wrapper.get<HTMLInputElement>('dialog input[name="scheduledDate"]')
        .element.value;

    it("on today: today, and says so once created", async () => {
      vi.mocked(createTodo).mockResolvedValue(
        aTodo({ title: "Test", scheduledDate: "2026-10-02" }),
      );
      const wrapper = await openCreation();
      expect(day(wrapper)).toBe(formatDate("2026-10-02"));
      await wrapper.get('dialog input[name="title"]').setValue("Test");
      await wrapper.get("dialog form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenCalledWith(
        expect.objectContaining({ scheduledDate: "2026-10-02" }),
      );
      expect(wrapper.get(".today-view__notice").text()).toBe(
        "Quest erstellt. Sie steht bei heute.",
      );
    });

    it.each([
      ["tomorrow, leafed to", "2026-10-03", "2026-10-03"],
      ["a day that is over: today", "2026-10-01", "2026-10-02"],
    ])("on %s", async (_, shown, planned) => {
      vi.mocked(getPlan).mockResolvedValue({
        startDate: shown,
        endDate: shown,
        today: "2026-10-02",
        days: [{ date: shown, entries: [] }],
        overdue: [],
      });
      route.query = { tag: shown };
      expect(day(await openCreation())).toBe(formatDate(planned));
    });
  });

  it("opens a Daily editor in a modal and restores focus on close", async () => {
    getTodayMock.mockResolvedValueOnce(aDayPlanner({ items: [aPlannerHabit()] }));
    vi.mocked(getHabit).mockResolvedValue(aHabit());
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();
    const button = wrapper.get<HTMLButtonElement>("[data-edit-button]");
    button.element.focus();
    await button.trigger("click");
    await flushPromises();
    expect(wrapper.get("dialog").attributes("aria-label")).toBe(
      "Daily bearbeiten",
    );
    expect(document.activeElement).toBe(
      wrapper.get('dialog input[name="title"]').element,
    );
    // Opened from today's run, the editor keeps that run's notes.
    expect(wrapper.get("dialog [data-notes]").attributes("data-notes")).toBe(
      "occurrence-20",
    );
    await wrapper.get(".modal-dialog__close").trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(
      wrapper.get("[data-edit-button]").element,
    );
    wrapper.unmount();
  });

  it("deletes the whole daily from a run's menu after the editor's confirmation", async () => {
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerHabit()] }));
    vi.mocked(deleteHabit).mockResolvedValue(undefined);
    const wrapper = mount(TodayView);
    await flushPromises();
    await wrapper.get('[aria-label="Aktionen für Joggen"]').trigger("click");
    await wrapper
      .get('[aria-label="Daily Joggen ganz löschen"]')
      .trigger("click");
    await flushPromises();
    expect(wrapper.get("dialog").text()).toContain("„Joggen“ wirklich löschen?");
    expect(deleteHabit).not.toHaveBeenCalled();
    await wrapper.get('[data-test="confirm-delete"]').trigger("click");
    await flushPromises();
    expect(deleteHabit).toHaveBeenCalledWith(10);
    expect(wrapper.find("dialog").exists()).toBe(false);
  });
});

describe("TodayView keyboard shortcuts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
    localStorage.clear();
    resetDeviceChoices();
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 1, title: "Erstens" }),
        aPlannerTodo({ todoId: 2, title: "Zweitens" }),
        aPlannerTodo({ todoId: 3, title: "Drittens" }),
      ] }),
    );
    updateTodoMock.mockResolvedValue(undefined);
    updateOccurrenceMock.mockResolvedValue(undefined);
    vi.mocked(rescheduleTodo).mockResolvedValue(undefined as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  async function mountToday() {
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();
    return wrapper;
  }
  const row = (key: string) =>
    document.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)!;
  function hover(key: string): void {
    row(key).dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  }
  function press(key: string, target: EventTarget = document.body) {
    const event = new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event;
  }

  it("ticks the hovered row with X, like its ring, and offers undo", async () => {
    await mountToday();
    hover("todo-2");
    expect(press("x").defaultPrevented).toBe(true);
    await flushPromises();
    expect(updateTodoMock).toHaveBeenCalledWith(2, true);
    expect(ticks.controller.undo.value?.label).toBe("„Zweitens“ erledigt");
  });

  it("moves the focus on to the next row when the focused row is ticked", async () => {
    getTodayMock
      .mockResolvedValueOnce(
        aDayPlanner({ items: [
          aPlannerTodo({ todoId: 1, title: "Erstens" }),
          aPlannerTodo({ todoId: 2, title: "Zweitens" }),
          aPlannerTodo({ todoId: 3, title: "Drittens" }),
        ] }),
      )
      .mockResolvedValue(
        aDayPlanner({ items: [
          aPlannerTodo({ todoId: 1, title: "Erstens" }),
          aPlannerTodo({
            todoId: 2,
            title: "Zweitens",
            status: "completed",
            completedAt: "2026-10-02T06:00:00Z",
          }),
          aPlannerTodo({ todoId: 3, title: "Drittens" }),
        ] }),
      );
    await mountToday();
    const edit =
      row("todo-2").querySelector<HTMLElement>("[data-edit-button]")!;
    edit.focus();
    press("x", edit);
    await flushPromises();
    expect(updateTodoMock).toHaveBeenCalledWith(2, true);
    expect(document.activeElement).toBe(
      row("todo-3").querySelector("[data-edit-button]"),
    );
  });

  it("puts N into the quick add field, and keys typed there stay text", async () => {
    await mountToday();
    press("n");
    await flushPromises();
    const field = document.querySelector<HTMLInputElement>(
      'input[name="quickTitle"]',
    )!;
    expect(document.activeElement).toBe(field);
    hover("todo-2");
    expect(press("x", field).defaultPrevented).toBe(false);
    expect(press("d", field).defaultPrevented).toBe(false);
    expect(updateTodoMock).not.toHaveBeenCalled();
  });

  it("puts the cursor into the quick add when a widget asks with ?neu=quest", async () => {
    route.query = { neu: "quest", tag: "2026-10-02" };
    try {
      await mountToday();
      expect(document.activeElement).toBe(
        document.querySelector('input[name="quickTitle"]'),
      );
      expect(routerReplace).toHaveBeenCalledWith({
        query: { tag: "2026-10-02" },
      });
    } finally {
      route.query = {};
    }
  });
});

describe("TodayView rows and focus card", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
    localStorage.clear();
    resetDeviceChoices();
    updateTodoMock.mockResolvedValue(undefined);
    updateOccurrenceMock.mockResolvedValue(undefined);
    vi.mocked(rescheduleTodo).mockResolvedValue(undefined as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  const texts = (
    wrapper: { findAll(selector: string): { text(): string }[] },
    selector: string,
  ) => wrapper.findAll(selector).map((element) => element.text());

  it("gives the focus card its place in the order and Heute's menu with the Fokus-Modus", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerHabit({ moveUntil: "2026-10-04" }),
        aPlannerTodo({ todoId: 2, title: "Danach" }),
      ] }),
    );
    const wrapper = mount(TodayView);
    await flushPromises();

    const focus = wrapper.get(".focus");
    // It heads the sortable order and answers the keys like a row.
    expect(focus.attributes("data-sort-key")).toBe("habit-20");
    expect(focus.attributes("data-focus-key")).toBe("habit-20");
    // The stopwatch leads; the menu moves it down only.
    await focus.get('[aria-label="Aktionen für Joggen"]').trigger("click");
    expect(texts(wrapper, "[role=menuitem] .action-menu__label")).toEqual([
      "Morgen",
      "Anderer Tag …",
      "Überspringen",
      "Bearbeiten",
      "Fokus-Modus",
      "Nach unten",
      "Löschen",
    ]);
  });

  it("opens the editor from the focus card's title", async () => {
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
    const wrapper = mount(TodayView, {
      global: {
        stubs: {
          EditItemDialog: {
            props: ["kind", "entityId"],
            template:
              '<div class="editor-stub">{{ kind }} {{ entityId }}</div>',
          },
        },
      },
    });
    await flushPromises();
    const title = wrapper.get('.focus h2[aria-label="NestJS lernen"] button');
    expect(title.attributes("aria-label")).toBe("NestJS lernen bearbeiten");
    await title.trigger("click");
    expect(wrapper.get(".editor-stub").text()).toBe("todo 1");
  });

  it("shows rows with ring, title, ▶ and a menu, and no text buttons", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 1, title: "Erstens" }),
        aPlannerTodo({ todoId: 2, title: "Zweitens" }),
      ] }),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    const row = wrapper.get('[data-focus-key="todo-2"]');
    expect(
      row.findAll("button").map((button) => button.attributes("aria-label")),
    ).toEqual([
      "Zweitens erledigen",
      "Zweitens bearbeiten",
      "Stoppuhr für Zweitens starten",
      "Aktionen für Zweitens",
    ]);
    expect(row.text()).not.toContain("Verschieben");
  });

  it("moves a row to tomorrow from its menu the way D does", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 1, title: "Erstens" }),
        aPlannerTodo({ todoId: 2, title: "Zweitens" }),
      ] }),
    );
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();
    await wrapper.get('[aria-label="Aktionen für Zweitens"]').trigger("click");
    const entries = wrapper.findAll("[role=menuitem]");
    expect(
      entries.map((entry) => entry.get(".action-menu__label").text()),
    ).toEqual([
      "Morgen",
      "Nächste Woche",
      "Anderer Tag …",
      "Bearbeiten",
      "In Kampagne verschieben …",
      "Unter eine Quest legen …",
      "Nach oben",
      "Löschen",
    ]);
    // The keys that do the same are named for assistive technology.
    expect(entries[0]!.attributes("aria-keyshortcuts")).toBe("D");
    expect(entries[1]!.attributes("aria-keyshortcuts")).toBe("W");
    await wrapper.get('[aria-label="Zweitens auf morgen"]').trigger("click");
    await flushPromises();
    expect(rescheduleTodo).toHaveBeenCalledWith(2, "2026-10-03", false);
    expect(wrapper.get('[role="status"].visually-hidden').text()).toBe(
      "„Zweitens“ steht jetzt bei morgen.",
    );
  });

  it("leaves a card whose stopwatch runs or waits at its place in the order", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 1, title: "Erstens", dayPosition: 0 }),
        aPlannerTodo({ todoId: 2, title: "Zweitens", dayPosition: 1 }),
      ] }),
    );
    const controller = createTimerController();
    controller.timer.value = {
      id: "t",
      kind: "todo",
      targetId: 2,
      title: "Zweitens",
      state: "paused",
      elapsedMilliseconds: 1000,
      targetMinutes: null,
      targetReachedAt: null,
      runningSince: null,
      runningLogId: null,
    };
    const wrapper = mount(TodayView, {
      global: { provide: { [timerKey as symbol]: controller } },
    });
    await flushPromises();
    // Sorted below "Erstens", the paused "Zweitens" stays there.
    expect(wrapper.get(".focus").attributes("data-focus-key")).toBe("todo-1");
    expect(
      wrapper
        .find('[aria-label="Stoppuhr für Zweitens fortsetzen"]')
        .exists(),
    ).toBe(true);

    // Running, read from the server, it still keeps its place.
    controller.timer.value = { ...controller.timer.value, state: "running" };
    await flushPromises();
    expect(wrapper.get(".focus").attributes("data-focus-key")).toBe("todo-1");
    expect(wrapper.get(".item-row__running").text()).toBe("läuft");
    expect(reorderDay).not.toHaveBeenCalled();
    controller.dispose();
  });

  it("brings a card up as the focus card once its stopwatch is started here", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 1, title: "Erstens", dayPosition: 0 }),
        aPlannerTodo({ todoId: 2, title: "Zweitens", dayPosition: 1 }),
      ] }),
    );
    vi.mocked(startTimer).mockReturnValue(new Promise(() => {}));
    vi.mocked(reorderDay).mockImplementation(async () => {
      getTodayMock.mockResolvedValue(
        aDayPlanner({ items: [
          aPlannerTodo({ todoId: 2, title: "Zweitens", dayPosition: 0 }),
          aPlannerTodo({ todoId: 1, title: "Erstens", dayPosition: 1 }),
        ] }),
      );
    });
    const controller = createTimerController();
    const wrapper = mount(TodayView, {
      global: { provide: { [timerKey as symbol]: controller } },
    });
    await flushPromises();
    await wrapper
      .get('[aria-label="Stoppuhr für Zweitens starten"]')
      .trigger("click");
    await flushPromises();
    expect(reorderDay).toHaveBeenCalledWith([
      { type: "todo", id: 2 },
      { type: "todo", id: 1 },
    ]);
    expect(wrapper.get(".focus").attributes("data-focus-key")).toBe("todo-2");
    controller.dispose();
  });
});

describe("TodayView: an appointment's turn on the focus card", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // 09:50 in Berlin; the clock and its timers are fake, so time can pass.
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-10-02T07:50:00Z"));
    updateTodoMock.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  const day = () =>
    aDayPlanner({ items: [
      aPlannerTodo({
        todoId: 7,
        title: "Teamrunde",
        timeOfDay: "10:00",
        plannedDurationMinutes: 45,
      }),
      aPlannerTodo({ todoId: 1, title: "Steuer sortieren" }),
      aPlannerTodo({ todoId: 2, title: "Mails" }),
    ] });

  it("switches to the appointment at its start and back at its end, without polling", async () => {
    getTodayMock.mockResolvedValue(day());
    const wrapper = mount(TodayView);
    await flushPromises();
    // Before: the next thing to work on; the appointment waits in the list.
    expect(wrapper.get("#focus-title").text()).toBe("Steuer sortieren");
    expect(wrapper.get(".day-rows__appointment").text()).toContain(
      "Teamrunde",
    );
    // One timer, set for the start, not one a minute.
    expect(vi.getTimerCount()).toBe(1);

    // The timer wakes a moment after the minute turns.
    vi.advanceTimersByTime(10 * 60_000 + 100);
    await flushPromises();
    expect(wrapper.get("#focus-title").text()).toBe("Teamrunde");
    expect(wrapper.get(".focus__slot").text()).toBe("10:00–10:45");
    expect(wrapper.find(".day-rows__appointment").exists()).toBe(false);

    vi.advanceTimersByTime(45 * 60_000);
    await flushPromises();
    // After: back to the order; the open appointment stays and asks.
    expect(wrapper.get("#focus-title").text()).toBe("Steuer sortieren");
    expect(wrapper.find(".focus__slot").exists()).toBe(false);
    const past = wrapper.get(".day-rows__appointment--past");
    expect(past.text()).toContain("Teamrunde");
    expect(past.text()).toContain("Vorbei – erledigt?");
  });

  it("says when the next appointment comes once the order is done", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 7, title: "Teamrunde", timeOfDay: "10:00" }),
        aPlannerTodo({ todoId: 1, title: "Erledigt", status: "completed" }),
      ] }),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.find(".focus").exists()).toBe(false);
    expect(wrapper.text()).toContain(
      "In der Reihenfolge ist nichts mehr offen.",
    );
    expect(wrapper.text()).toContain("Nächster Termin: 10:00 Teamrunde.");
    expect(wrapper.text()).not.toContain("Alles für heute erledigt.");
  });
});

describe("TodayView: rows say what they are for", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("shows the Warum on the first two rows on a phone, every open row from 40rem", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ title: "Kopf", why: "Damit der Tag Luft hat" }),
        aPlannerHabit({ title: "Joggen", why: "Für einen ruhigen Kopf" }),
        aPlannerTodo({ todoId: 2, title: "Ohne Warum" }),
        aPlannerTodo({ todoId: 3, title: "Dritte", why: "Später im Tag" }),
        aPlannerTodo({
          todoId: 4,
          title: "Erledigt",
          why: "Vorbei",
          status: "completed",
        }),
      ] }),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    // The focus card keeps its Warum as a sentence.
    expect(wrapper.get(".focus__why").text()).toBe("Damit der Tag Luft hat");
    const daily = wrapper.get('[data-focus-key="habit-20"]');
    expect(daily.get(".item-row__meta > :first-child").text()).toBe("Daily");
    expect(daily.get(".card-why").text()).toBe("Für einen ruhigen Kopf");
    // The first two rows show it on a phone too; later rows from 40rem.
    expect(daily.get(".card-why").classes()).not.toContain("card-why--wide");
    const third = wrapper.get('[data-focus-key="todo-3"]');
    expect(third.get(".card-why").classes()).toContain("card-why--wide");
    const plain = wrapper.get('[data-focus-key="todo-2"]');
    expect(plain.find(".card-why").exists()).toBe(false);
  });

  it("puts the plus button after the content in reading order", async () => {
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
    const wrapper = mount(TodayView);
    await flushPromises();
    const buttons = wrapper.findAll("main button");
    expect(buttons[0]!.classes()).not.toContain("create-button");
    const plus = wrapper.get(".create-button");
    const heading = wrapper.get("h1");
    expect(
      heading.element.compareDocumentPosition(plus.element) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      wrapper.get(".order").element.compareDocumentPosition(plus.element) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("TodayView: the Monats-Challenge's run in the day", () => {
  const challenge: MonthChallenge = aMonthChallenge({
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
  });
  const run = (overrides: Partial<DayPlannerHabitItem> = {}) =>
    aPlannerHabit({
      occurrenceId: 70,
      habitId: 7,
      title: "Sport",
      monthChallenge: true,
      ...overrides,
    });
  const day = (items: DayPlannerResponse["items"]) => ({
    ...aDayPlanner({ items: items }),
    monthChallenge: challenge,
  });
  const titles = (wrapper: ReturnType<typeof mount>) =>
    wrapper
      .findAll(".order > [data-sort-key]")
      .map((card) => card.attributes("data-sort-key"));

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    // 08:00 in Berlin.
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("has no card of its own: the focus card heads the day, the run keeps its place", async () => {
    getTodayMock.mockResolvedValue(
      day([
        aPlannerTodo({ todoId: 1, title: "Erstens" }),
        aPlannerTodo({ todoId: 2, title: "Zweitens" }),
        run(),
      ]),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.find(".challenge-card").exists()).toBe(false);
    expect(wrapper.get(".order > :first-child").classes()).toContain("focus");
    expect(titles(wrapper)).toEqual(["todo-1", "todo-2", "habit-70"]);
    // Its row names the challenge and where it stands, in words.
    const row = wrapper.get('[data-focus-key="habit-70"]');
    expect(row.get(".challenge-line").text()).toBe(
      "Monats-Challenge · Tag 2 · 1 von 1 geschafft · noch 30",
    );
    // Its meta line wraps on a phone, so the progress is never cut off.
    expect(row.classes()).toContain("item-row--wrap-meta");
  });

  it("puts the challenge on the focus card when its run is the focus", async () => {
    getTodayMock.mockResolvedValue(
      day([run(), aPlannerTodo({ todoId: 2, title: "Danach" })]),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.get(".focus .challenge-line").text()).toBe(
      "Monats-Challenge · Tag 2 · 1 von 1 geschafft · noch 30",
    );
    expect(wrapper.find(".planner-item .challenge-line").exists()).toBe(false);
  });

  it("leads from the run's menu to the challenge in the Dailies", async () => {
    getTodayMock.mockResolvedValue(
      day([aPlannerTodo({ todoId: 1, title: "Erstens" }), run()]),
    );
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();
    await wrapper.get('[aria-label="Aktionen für Sport"]').trigger("click");
    const entry = wrapper
      .findAll("[role=menuitem]")
      .find((item) => item.text().includes("Zur Monats-Challenge"))!;
    await entry.trigger("click");
    expect(routerPush).toHaveBeenCalledWith("/dailies?abschnitt=challenge");
  });

  it("asks calmly whether to keep a Daily made for a challenge that is over, until answered", async () => {
    const items = [aPlannerTodo({ todoId: 1, title: "Erstens" })];
    getTodayMock.mockResolvedValue(
      aDayPlanner({
        items,
        challengeQuestion: {
          id: 4,
          title: "Sport",
          month: "2026-09",
          done: 27,
          due: 30,
          percent: 90,
        },
      }),
    );
    vi.mocked(answerAdoption).mockResolvedValue(aMonthChallenge());
    const wrapper = mount(TodayView);
    await flushPromises();
    const card = wrapper.get('[data-adoption-question="4"]');
    expect(card.get("h2").text()).toBe("„Sport“ in den Alltag übernehmen?");
    expect(card.text()).toContain("September: 90 % geschafft (27 von 30)");
    expect(card.text()).toContain(
      "Dann bleibt es ein Daily mit seiner Serie und seinem Verlauf. Sonst pausiert es und verschwindet aus den Dailies.",
    );
    expect(card.get(".btn--primary").text()).toBe("Als Daily behalten");

    getTodayMock.mockResolvedValue(aDayPlanner({ items }));
    await card.get('[data-adoption="retired"]').trigger("click");
    await flushPromises();
    expect(answerAdoption).toHaveBeenCalledWith(4, "retired");
    expect(wrapper.find("[data-adoption-question]").exists()).toBe(false);
    expect(wrapper.text()).toContain(
      "„Sport“ ist pausiert und ausgeblendet. Bei der Challenge kannst du es doch noch behalten.",
    );
  });
});

describe("TodayView: campaign target dates", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("names today's campaign dates in one quiet line each", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({
        campaignDates: [
          { id: 7, title: "Triathlon", kind: "event" },
          { id: 8, title: "Bericht", kind: "deadline" },
        ],
      }),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    const lines = wrapper.get('[aria-label="Zieldaten heute"]').findAll("li");
    expect(lines.map((line) => line.text())).toEqual([
      "Heute: Triathlon",
      "Frist heute: Bericht",
    ]);
  });

  it("asks what comes after a passed target date: a new date in place, the error kept", async () => {
    const question = { id: 7, title: "Triathlon", targetDate: "2026-09-27" };
    getTodayMock.mockResolvedValue(aDayPlanner({ campaignQuestion: question }));
    const updateTodo = vi.mocked(updateTodoFields);
    updateTodo.mockRejectedValueOnce(new Error("Server nicht erreichbar."));
    const wrapper = mount(TodayView);
    await flushPromises();
    const card = () => wrapper.get('[data-campaign-question="7"]');
    expect(card().get("h2").text()).toBe(
      "„Triathlon“ hatte den 27. September als Zieldatum. Wie geht es weiter?",
    );

    await card().get('[data-target-answer="move"]').trigger("click");
    const save = () =>
      card()
        .findAll("button")
        .find((button) => button.text() === "Speichern")!;
    expect(save().attributes("disabled")).toBeDefined();
    await card().get('input[name="targetDate"]').setValue("10.10.2026");
    expect(save().attributes("disabled")).toBeUndefined();
    await card().get("form").trigger("submit");
    await flushPromises();
    expect(updateTodo).toHaveBeenCalledWith(7, { targetDate: "2026-10-10" });
    // The failure stays under the field, which keeps the date.
    expect(card().get('[role="alert"]').text()).toBe("Server nicht erreichbar.");
    expect(
      (card().get('input[name="targetDate"]').element as HTMLInputElement)
        .value,
    ).toBe(formatDate("2026-10-10"));

    updateTodo.mockResolvedValueOnce(aTodo({ id: 7 }));
    getTodayMock.mockResolvedValue(aDayPlanner());
    await card().get("form").trigger("submit");
    await flushPromises();
    expect(updateTodo).toHaveBeenCalledTimes(2);
    expect(wrapper.find("[data-campaign-question]").exists()).toBe(false);
    expect(wrapper.text()).toContain(
      "„Triathlon“ hat jetzt den 10. Oktober als Zieldatum.",
    );
  });

  it("completes the campaign as it is from the question", async () => {
    getTodayMock.mockResolvedValue(
      aDayPlanner({
        campaignQuestion: { id: 7, title: "Bericht", targetDate: "2026-09-30" },
      }),
    );
    updateTodoMock.mockResolvedValue(undefined);
    const wrapper = mount(TodayView);
    await flushPromises();
    getTodayMock.mockResolvedValue(aDayPlanner());
    await wrapper
      .get('[data-campaign-question="7"] [data-target-answer="complete"]')
      .trigger("click");
    await flushPromises();
    expect(updateTodoMock).toHaveBeenCalledWith(7, true);
    expect(wrapper.find("[data-campaign-question]").exists()).toBe(false);
    expect(wrapper.text()).toContain("„Bericht“ ist abgeschlossen.");
  });
});

describe("TodayView on wide screens", () => {
  const original = window.matchMedia;
  const stretch: HistoryWorkLog = {
    id: 3,
    title: "Kapitel",
    startedAt: "2026-10-02T05:00:00.000Z",
    endedAt: "2026-10-02T05:30:00.000Z",
    minutes: 30,
    source: "timer",
    todoId: 1,
    occurrenceId: null,
    habitId: null,
    campaign: null,
  };
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
    window.matchMedia = ((query: string) => ({
      matches: query.includes("64rem"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
    vi.mocked(getHistory).mockResolvedValue({
      today: "2026-10-02",
      timeZone: "Europe/Berlin",
      startDate: "2026-10-02",
      endDate: "2026-10-02",
      days: [
        {
          date: "2026-10-02",
          items: [],
          planned: [],
          external: [],
          work: { minutes: 30, campaigns: [], logs: [stretch] },
        },
      ],
    });
  });
  afterEach(() => {
    window.matchMedia = original;
    vi.useRealTimers();
  });

  it("puts today's day calendar beside the list", async () => {
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.classes()).toContain("today-view--split");
    expect(getHistory).toHaveBeenCalledWith(
      "2026-10-02",
      "day",
      "all",
      expect.any(AbortSignal),
    );
    const calendar = wrapper.get(".today-view__calendar .day-calendar");
    expect(calendar.get("h2").text()).toBe("Logbuch 30 Min.");
    expect(calendar.get("button.log-block").attributes("aria-label")).toBe(
      "Kapitel, 07:00 bis 07:30, 30 Min., ohne Kampagne, korrigieren",
    );
  });

  it("trades the plus button for Neue Quest in the head, opening the same dialog", async () => {
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.find(".create-button").exists()).toBe(false);
    const create = wrapper.get(".today-view__header .today-view__create");
    expect(create.text()).toBe("Neue Quest");
    // A pill on the ground: "Starten" on the focus card stays the one primary.
    expect(create.classes()).toContain("btn--ground");
    expect(create.classes()).not.toContain("btn--primary");
    await create.trigger("click");
    expect(wrapper.find('[data-test="kind-todo"]').exists()).toBe(true);
    expect(wrapper.find("dialog .create-todo").exists()).toBe(true);
  });

  it("holds a deleted stretch behind Heute's undo toast", async () => {
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();
    await wrapper.get("button.log-block").trigger("click");
    await flushPromises();
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Löschen")!
      .trigger("click");
    await flushPromises();
    expect(wrapper.find("button.log-block").exists()).toBe(false);
    expect(ticks.controller.undo.value?.label).toContain(
      "Abschnitt „Kapitel“ gelöscht",
    );
    await ticks.controller.undoLast();
    await flushPromises();
    expect(wrapper.find("button.log-block").exists()).toBe(true);
    wrapper.unmount();
    expect(deleteWorkLog).not.toHaveBeenCalled();
  });

  it("plans a quest dropped on the day calendar at that quarter hour, and takes it back", async () => {
    vi.mocked(updateTodoFields).mockResolvedValue(undefined as never);
    vi.mocked(restoreDayPlaces).mockResolvedValue(undefined as never);
    sortables.length = 0;
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();
    const target = sortables
      .map((options) => dropTargetOf(options, "[data-timebox-lane]"))
      .find((found) => found !== undefined)!;
    const lane = wrapper.get("[data-timebox-lane]").element as HTMLElement;
    const from = Number(lane.dataset.axisFrom);
    const to = Number(lane.dataset.axisTo);
    // One pixel a minute, so the pointer's height names the minute.
    lane.getBoundingClientRect = () =>
      ({ top: 0, left: 0, width: 300, height: (to - from) * 60 }) as DOMRect;
    const card = wrapper.get('[data-sort-key="todo-1"]').element as HTMLElement;
    const at1032 = { x: 10, y: 10 * 60 + 32 - from * 60 };

    expect(target.accepts!(card, lane)).toBe(true);
    target.track!(card, lane, at1032);
    await flushPromises();
    expect(wrapper.get(".drop-preview").text()).toContain("10:30–11:00");
    expect(wrapper.text()).toContain(
      "Loslassen legt „NestJS lernen“ auf 10:30. Escape bricht ab.",
    );

    await target.onDrop(card, lane, at1032);
    await flushPromises();
    expect(updateTodoFields).toHaveBeenCalledWith(1, {
      scheduledDate: "2026-10-02",
      timeOfDay: "10:30",
      timeboxed: true,
    });
    expect(wrapper.find(".drop-preview").exists()).toBe(false);
    expect(ticks.controller.undo.value?.label).toContain(
      "„NestJS lernen“ um 10:30 eingeplant",
    );

    await ticks.controller.undoLast();
    await flushPromises();
    expect(updateTodoFields).toHaveBeenLastCalledWith(1, {
      scheduledDate: "2026-10-02",
      timeOfDay: null,
    });
    expect(restoreDayPlaces).toHaveBeenCalledWith([
      { type: "todo", id: 1, dayPosition: null },
    ]);
  });
});

describe("TodayView's Liste · Logbuch below the split", () => {
  const original = window.matchMedia;
  const stretch: HistoryWorkLog = {
    id: 3,
    title: "Kapitel",
    startedAt: "2026-10-02T05:00:00.000Z",
    endedAt: "2026-10-02T05:30:00.000Z",
    minutes: 30,
    source: "timer",
    todoId: 1,
    occurrenceId: null,
    habitId: null,
    campaign: null,
  };
  const choice = (wrapper: ReturnType<typeof mount>) =>
    wrapper
      .findAll('[role="radiogroup"][aria-label="Ansicht"] input')
      .map((input) => [
        input.element.parentElement!.textContent!.trim(),
        (input.element as HTMLInputElement).checked,
      ]);
  const listShown = (wrapper: ReturnType<typeof mount>) =>
    wrapper.get<HTMLElement>(".today-view__day").element.style.display !==
    "none";

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.removeItem("today:pane");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
    vi.mocked(getHistory).mockResolvedValue({
      today: "2026-10-02",
      timeZone: "Europe/Berlin",
      startDate: "2026-10-02",
      endDate: "2026-10-02",
      days: [
        {
          date: "2026-10-02",
          items: [],
          planned: [],
          external: [],
          work: { minutes: 30, campaigns: [], logs: [stretch] },
        },
      ],
    });
  });
  afterEach(() => {
    window.matchMedia = original;
    localStorage.removeItem("today:pane");
    vi.useRealTimers();
  });

  it("starts with the list and does not load the day calendar", async () => {
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(choice(wrapper)).toEqual([
      ["Liste", true],
      ["Logbuch", false],
    ]);
    expect(listShown(wrapper)).toBe(true);
    expect(wrapper.find("#focus-title").exists()).toBe(true);
    expect(wrapper.find(".today-view__calendar").exists()).toBe(false);
    expect(getHistory).not.toHaveBeenCalled();
  });

  it("shows the day calendar instead of the list and remembers the choice on this device", async () => {
    const wrapper = mount(TodayView);
    await flushPromises();
    await wrapper.findAll('input[name="todayPane"]')[1]!.setValue(true);
    await flushPromises();
    expect(localStorage.getItem("today:pane")).toBe("logbook");
    expect(listShown(wrapper)).toBe(false);
    const calendar = wrapper.get(".today-view__calendar .day-calendar");
    // In the page's flow: no scroll area of its own inside the page.
    expect(calendar.classes()).toContain("day-calendar--flow");
    expect(calendar.get("h2").text()).toBe("Logbuch 30 Min.");
    expect(calendar.get("button.log-block").attributes("aria-label")).toBe(
      "Kapitel, 07:00 bis 07:30, 30 Min., ohne Kampagne, korrigieren",
    );
    wrapper.unmount();

    const again = mount(TodayView);
    await flushPromises();
    expect(choice(again)).toEqual([
      ["Liste", false],
      ["Logbuch", true],
    ]);
    expect(again.find(".today-view__calendar .day-calendar").exists()).toBe(
      true,
    );

    await again.findAll('input[name="todayPane"]')[0]!.setValue(true);
    await flushPromises();
    expect(localStorage.getItem("today:pane")).toBe("list");
    expect(listShown(again)).toBe(true);
    expect(again.find(".today-view__calendar").exists()).toBe(false);
  });

  it("shows both side by side on wide screens, whatever was chosen", async () => {
    localStorage.setItem("today:pane", "logbook");
    window.matchMedia = ((query: string) => ({
      matches: query.includes("64rem"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    const wrapper = mount(TodayView);
    await flushPromises();
    expect(wrapper.find('input[name="todayPane"]').exists()).toBe(false);
    expect(listShown(wrapper)).toBe(true);
    const calendar = wrapper.get(".today-view__calendar .day-calendar");
    expect(calendar.classes()).not.toContain("day-calendar--flow");
  });
});

describe("TodayView kept alive behind other views", () => {
  /*
   * App.vue keeps Heute alive (`<KeepAlive include="TodayView">`); here a
   * host does the same with another view that has a row of its own.
   */
  const Other = defineComponent({
    name: "OtherView",
    render: () =>
      h("main", { class: "other-view" }, [
        h("article", { "data-focus-key": "todo-2" }, "Zeile anderswo"),
      ]),
  });
  const Host = defineComponent({
    props: { shown: { type: Boolean, default: true } },
    setup(props) {
      return () =>
        h(KeepAlive, { include: ["TodayView"] }, [
          props.shown ? h(TodayView) : h(Other),
        ]);
    },
  });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
    localStorage.clear();
    resetDeviceChoices();
    getTodayMock.mockResolvedValue(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 1, title: "Erstens" }),
        aPlannerTodo({ todoId: 2, title: "Zweitens" }),
      ] }),
    );
    updateTodoMock.mockResolvedValue(undefined);
    vi.mocked(rescheduleTodo).mockResolvedValue(undefined as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  async function mountHost() {
    const wrapper = mount(Host, { attachTo: document.body });
    await flushPromises();
    return wrapper;
  }
  async function show(
    wrapper: Awaited<ReturnType<typeof mountHost>>,
    shown: boolean,
  ) {
    await wrapper.setProps({ shown });
    await flushPromises();
  }
  function press(key: string) {
    const event = new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(event);
    return event;
  }
  function hover(key: string) {
    document
      .querySelector(`[data-focus-key="${key}"]`)!
      .dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  }

  it("comes back as it was and loads quietly, without the skeleton", async () => {
    const wrapper = await mountHost();
    const card = wrapper.get("#focus-title").element;
    expect(getTodayMock).toHaveBeenCalledTimes(1);

    await show(wrapper, false);
    expect(wrapper.find(".today-view").exists()).toBe(false);
    // Completed elsewhere meanwhile.
    let answer!: (planner: DayPlannerResponse) => void;
    getTodayMock.mockReturnValueOnce(
      new Promise<DayPlannerResponse>((resolve) => (answer = resolve)),
    );

    await show(wrapper, true);
    expect(getTodayMock).toHaveBeenCalledTimes(2);
    // The same card, not a new one, and no skeleton while it loads.
    expect(wrapper.get("#focus-title").element).toBe(card);
    expect(
      wrapper.find('[aria-label="Tagesplan wird geladen"]').exists(),
    ).toBe(false);

    answer(
      aDayPlanner({ items: [
        aPlannerTodo({ todoId: 1, title: "Erstens", status: "completed" }),
        aPlannerTodo({ todoId: 2, title: "Zweitens" }),
      ] }),
    );
    await flushPromises();
    expect(wrapper.get("#focus-title").text()).toBe("Zweitens");
  });

  it("hears no data changes while hidden", async () => {
    const wrapper = await mountHost();
    await show(wrapper, false);
    notifyDataChanged();
    await flushPromises();
    expect(getTodayMock).toHaveBeenCalledTimes(1);
    await show(wrapper, true);
    expect(getTodayMock).toHaveBeenCalledTimes(2);
  });

  it("handles no keys while another view is shown, and again once back", async () => {
    const wrapper = await mountHost();
    await show(wrapper, false);
    hover("todo-2");
    expect(press("x").defaultPrevented).toBe(false);
    expect(press("d").defaultPrevented).toBe(false);
    await flushPromises();
    expect(updateTodoMock).not.toHaveBeenCalled();
    expect(rescheduleTodo).not.toHaveBeenCalled();

    await show(wrapper, true);
    hover("todo-2");
    expect(press("x").defaultPrevented).toBe(true);
    await flushPromises();
    expect(updateTodoMock).toHaveBeenCalledWith(2, true);
  });

  it("closes an open dialog and releases the page's scroll lock when left", async () => {
    const wrapper = await mountHost();
    await openPostpone(wrapper);
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    expect(document.body.style.position).toBe("fixed");

    await show(wrapper, false);
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.body.style.position).toBe("");

    await show(wrapper, true);
    expect(document.querySelector("dialog")).toBeNull();
  });

  it("ends the undo offer when left, as leaving always did", async () => {
    const wrapper = await mountHost();
    await wrapper.get('[aria-label="Erstens erledigen"]').trigger("click");
    await flushPromises();
    expect(ticks.controller.undo.value?.label).toBe("„Erstens“ erledigt");
    await show(wrapper, false);
    expect(ticks.controller.undo.value).toBeNull();
  });
});

describe("TodayView on other days", () => {
  const plannedQuest = aWeekTodoEntry({
    todoId: 41,
    title: "Steuer vorbereiten",
    scheduledDate: "2026-10-03",
    plannedDurationMinutes: 30,
  });
  function dayPlan(date: string, entries: unknown[]) {
    return {
      startDate: date,
      endDate: date,
      today: "2026-10-02",
      days: [{ date, entries }],
      overdue: [],
    } as never;
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [aPlannerTodo()] }));
    route.query = {};
  });
  afterEach(() => {
    vi.useRealTimers();
    route.query = {};
  });

  it("leafs to yesterday and tomorrow with ‹ › last in its head", async () => {
    const wrapper = mount(TodayView);
    await flushPromises();
    await wrapper.get('button[aria-label="Voriger Tag"]').trigger("click");
    expect(routerReplace).toHaveBeenLastCalledWith({
      name: "today",
      query: { tag: "2026-10-01" },
    });
    await wrapper.get('button[aria-label="Nächster Tag"]').trigger("click");
    expect(routerReplace).toHaveBeenLastCalledWith({
      name: "today",
      query: { tag: "2026-10-03" },
    });
    // ‹ › close the row on every day, so they never move; before them on
    // today "Auf morgen", also where a card is dropped to move it there.
    const days = wrapper.findAll(".today-view__days button");
    expect(days.map((button) => button.attributes("aria-label"))).toEqual([
      "Offenes auf morgen verschieben",
      "Voriger Tag",
      "Nächster Tag",
    ]);
    expect(days[0]!.attributes("data-day-drop")).toBeDefined();
    expect(days[0]!.attributes("data-date")).toBe("2026-10-03");
  });

  it("shows tomorrow on Heute's cards, ready to plan, without the focus card", async () => {
    route.query = { tag: "2026-10-03" };
    vi.mocked(getPlan).mockResolvedValue(
      dayPlan("2026-10-03", [plannedQuest]),
    );
    const wrapper = mount(TodayView);
    await flushPromises();

    expect(getPlan).toHaveBeenCalledWith("2026-10-03", 1, expect.anything());
    expect(wrapper.get(".today-view__relation").text()).toBe("Morgen");
    expect(wrapper.get("h1").text()).toBe("Samstag, 3. Okt.");
    expect(wrapper.text()).toContain("1 geplant");
    expect(wrapper.text()).toContain("Steuer vorbereiten");
    expect(wrapper.find(".focus").exists()).toBe(false);
    expect(
      wrapper.find('input[aria-label="Quest für morgen hinzufügen"]').exists(),
    ).toBe(true);
    // Today's own head figures stay with today.
    expect(wrapper.find(".today-view__progress").exists()).toBe(false);

    await wrapper.get(".today-view__back").trigger("click");
    expect(routerReplace).toHaveBeenLastCalledWith({ name: "today" });
  });

  it("shows what was done on a past day, and takes no new quests there", async () => {
    route.query = { tag: "2026-10-01" };
    vi.mocked(getPlan).mockResolvedValue(
      dayPlan("2026-10-01", [
        { ...plannedQuest, scheduledDate: "2026-10-01", status: "completed" },
      ]),
    );
    const wrapper = mount(TodayView);
    await flushPromises();

    expect(wrapper.get(".today-view__relation").text()).toBe("Gestern");
    expect(wrapper.text()).toContain("1 erledigt");
    expect(wrapper.get(".other-day__done").text()).toContain(
      "Steuer vorbereiten",
    );
    expect(wrapper.find(".quick-add").exists()).toBe(false);
  });

  it("hangs a forecast run under its cue's run with a line, as today does (DayRows)", async () => {
    route.query = { tag: "2026-10-03" };
    const forecast = { scheduledDate: "2026-10-03", occurrenceId: null };
    vi.mocked(getPlan).mockResolvedValue(
      dayPlan("2026-10-03", [
        aWeekHabitEntry({ ...forecast, habitId: 1, title: "Zähneputzen" }),
        aWeekHabitEntry({
          ...forecast,
          habitId: 2,
          title: "Dehnen",
          cue: { kind: "habit", habitId: 1, title: "Zähneputzen" },
        }),
      ]),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    const row = wrapper.get('[data-focus-key="forecast-2-2026-10-03"]');
    expect(row.classes()).toContain("day-rows__chained--ring");
    expect(row.attributes("data-sort-key")).toBe("forecast-2-2026-10-03");
  });

  it("names the narrow pane Termine on a day after today, Logbuch before", async () => {
    route.query = { tag: "2026-10-03" };
    vi.mocked(getPlan).mockResolvedValue(dayPlan("2026-10-03", []));
    const later = mount(TodayView);
    await flushPromises();
    const labels = (wrapper: ReturnType<typeof mount>) =>
      wrapper
        .findAll('input[name="todayPane"]')
        .map((input) => input.element.parentElement!.textContent!.trim());
    expect(labels(later)).toEqual(["Liste", "Termine"]);
    later.unmount();

    route.query = { tag: "2026-10-01" };
    vi.mocked(getPlan).mockResolvedValue(dayPlan("2026-10-01", []));
    const earlier = mount(TodayView);
    await flushPromises();
    expect(labels(earlier)).toEqual(["Liste", "Logbuch"]);
  });

  it("ticks a quest of another day as today does: campaign question, toast, undo", async () => {
    route.query = { tag: "2026-10-03" };
    const campaign = { id: 41, title: "Steuer vorbereiten", color: null, icon: null };
    vi.mocked(getPlan).mockResolvedValue(
      dayPlan("2026-10-03", [{ ...plannedQuest, campaign }]),
    );
    vi.mocked(getTodoHierarchy).mockResolvedValue([
      { id: 41, parentId: null, progress: { todoCount: 2, doneCount: 0 } } as never,
    ]);
    const wrapper = mount(TodayView);
    await flushPromises();

    await wrapper
      .get('button[aria-label="Steuer vorbereiten erledigen"]')
      .trigger("click");
    await flushPromises();
    expect(ticks.controller.question.value?.open).toBe(2);
    expect(updateTodoMock).not.toHaveBeenCalled();
    ticks.controller.answerCampaign(true);
    await flushPromises();
    expect(updateTodoMock).toHaveBeenCalledWith(41, true);
    expect(ticks.controller.undo.value?.label).toBe(
      "„Steuer vorbereiten“ abgeschlossen",
    );

    await ticks.controller.undoLast();
    await flushPromises();
    expect(updateTodoMock).toHaveBeenLastCalledWith(41, false);
    expect(ticks.controller.undo.value).toBeNull();
  });

  it("opens a quest of another day in the same editor as today's", async () => {
    route.query = { tag: "2026-10-03" };
    vi.mocked(getPlan).mockResolvedValue(
      dayPlan("2026-10-03", [plannedQuest]),
    );
    const wrapper = mount(TodayView);
    await flushPromises();
    await wrapper
      .get('button[aria-label="Steuer vorbereiten bearbeiten"]')
      .trigger("click");
    await flushPromises();
    expect(wrapper.find(".item-editor").exists()).toBe(true);
  });

  async function menuOf(wrapper: ReturnType<typeof mount>, title: string) {
    await wrapper
      .get(`[aria-label="Aktionen für ${title}"][aria-haspopup]`)
      .trigger("click");
    return wrapper
      .findAll("[role=menuitem] .action-menu__label")
      .map((label) => label.text());
  }
  async function choose(wrapper: ReturnType<typeof mount>, label: string) {
    await wrapper
      .findAll("[role=menuitem]")
      .find((entry) => entry.text().startsWith(label))!
      .trigger("click");
    await flushPromises();
  }

  it("gives a later day's cards Heute's menu, without the order and the Fokus-Modus", async () => {
    route.query = { tag: "2026-10-03" };
    vi.mocked(getPlan).mockResolvedValue(
      dayPlan("2026-10-03", [plannedQuest]),
    );
    vi.mocked(rescheduleTodo).mockResolvedValue(undefined as never);
    const wrapper = mount(TodayView, { attachTo: document.body });
    await flushPromises();

    expect(await menuOf(wrapper, "Steuer vorbereiten")).toEqual([
      "Heute",
      "Nächste Woche",
      "Anderer Tag …",
      "Bearbeiten",
      "In Kampagne verschieben …",
      "Unter eine Quest legen …",
      "Löschen",
    ]);
    await choose(wrapper, "Anderer Tag …");
    const dialog = wrapper.get(".move-dialog");
    // Never on today, so today is one tap away.
    expect(dialog.text()).toContain("Heute");
    const loads = vi.mocked(getPlan).mock.calls.length;
    await dialog
      .findAll("button")
      .find((button) => button.text() === "Nächster Montag")!
      .trigger("click");
    await flushPromises();
    expect(rescheduleTodo).toHaveBeenCalledWith(41, "2026-10-05", false);
    expect(wrapper.find(".move-dialog").exists()).toBe(false);
    // The day heard the change while the dialog was open and loads it now.
    expect(vi.mocked(getPlan).mock.calls.length).toBeGreaterThan(loads);
    expect(document.activeElement).toBe(
      wrapper.get('[data-focus-key="todo-41"] [data-edit-button]').element,
    );
  });

  it("moves a card dropped on the Heute pill there, and says why a run may not", async () => {
    route.query = { tag: "2026-10-03" };
    vi.mocked(getPlan).mockResolvedValue(
      dayPlan("2026-10-03", [plannedQuest, aWeekHabitEntry({ habitId: 7, occurrenceId: 51, title: "Lesen" })]),
    );
    vi.mocked(rescheduleTodo).mockResolvedValue(undefined as never);
    sortables.length = 0;
    const wrapper = mount(TodayView);
    await flushPromises();
    // The other day's list registers last; its pill is "Heute" in the head.
    const target = sortables
      .map((options) => dropTargetOf(options, "[data-day-drop]"))
      .filter((found) => found !== undefined)
      .at(-1)!;
    const pill = wrapper.get("[data-day-drop]").element as HTMLElement;
    expect(pill.dataset.date).toBe("2026-10-02");
    const card = (key: string) =>
      wrapper.get(`[data-sort-key="${key}"]`).element as HTMLElement;

    // A run that may not move is refused, and says so.
    expect(target.accepts!(card("habit-51"), pill)).toBe(false);
    target.onRefuse!(card("habit-51"), pill);
    await flushPromises();
    expect(wrapper.text()).toContain("„Lesen“ lässt sich nicht verschieben.");

    expect(target.accepts!(card("todo-41"), pill)).toBe(true);
    target.onDrop(card("todo-41"), pill, null);
    await flushPromises();
    expect(rescheduleTodo).toHaveBeenCalledWith(41, "2026-10-02", true);
    expect(wrapper.text()).toContain("„Steuer vorbereiten“ steht jetzt bei heute.");
  });

});

describe("TodayView: a routine's cue", () => {
  const brushing = { kind: "habit" as const, habitId: 1, title: "Zähneputzen" };
  const teeth = (over: Partial<DayPlannerHabitItem> = {}) =>
    aPlannerHabit({ occurrenceId: 11, habitId: 1, title: "Zähneputzen", ...over });
  const stretch = aPlannerHabit({
    occurrenceId: 12,
    habitId: 2,
    title: "Dehnen",
    cue: brushing,
  });
  const chapter = aPlannerTodo({ todoId: 1, title: "Kapitel" });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
    updateOccurrenceMock.mockResolvedValue(undefined);
    vi.mocked(reorderDay).mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it("hangs a chained run under a line (chainIndents decides which)", async () => {
    getTodayMock.mockResolvedValue(aDayPlanner({ items: [teeth(), stretch, chapter] }));
    const wrapper = mount(TodayView);
    await flushPromises();
    const row = wrapper.get('[data-focus-key="habit-12"]');
    expect(row.classes()).toContain("day-rows__chained--ring");
    expect(row.text()).toContain("nach Zähneputzen");
  });

  it("makes the follower the focus card once the cue is done, and undo leaves the day never sorted", async () => {
    getTodayMock
      .mockResolvedValueOnce(aDayPlanner({ items: [teeth(), chapter, stretch] }))
      .mockResolvedValue(
        aDayPlanner({
          items: [teeth({ status: "completed" }), chapter, stretch],
        }),
      );
    vi.mocked(restoreDayPlaces).mockResolvedValue(undefined);
    const wrapper = mount(TodayView);
    await flushPromises();

    await wrapper
      .get('button[aria-label="Zähneputzen erledigen"]')
      .trigger("click");
    await flushPromises();
    expect(updateOccurrenceMock).toHaveBeenCalledWith(11, "completed");
    expect(reorderDay).toHaveBeenCalledWith([
      { type: "habit", id: 12 },
      { type: "todo", id: 1 },
    ]);
    expect(ticks.controller.undo.value?.label).toBe(
      "„Zähneputzen“ erledigt · Als Nächstes: Dehnen",
    );

    // Never sorted before the tick: undo gives every place back as it was,
    // none, so the clock decides the focus again (docs/routine-cues.md).
    await ticks.controller.undoLast();
    await flushPromises();
    expect(updateOccurrenceMock).toHaveBeenLastCalledWith(11, "pending");
    expect(reorderDay).toHaveBeenCalledTimes(1);
    expect(restoreDayPlaces).toHaveBeenCalledWith([
      { type: "todo", id: 1, dayPosition: null },
      { type: "habit", id: 12, dayPosition: null },
    ]);
  });
});
