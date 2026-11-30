import {
  config,
  enableAutoUnmount,
  flushPromises,
  mount,
} from "@vue/test-utils";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  changeHabitSchedule,
  createHabit,
  deleteHabit,
  getHabit,
  getHabits,
  updateHabit,
  updateOccurrenceStatus,
} from "../api/day-planner.api";
import type {
  HabitResponse,
  HabitScheduleRule,
  ScheduleVersionResponse,
} from "../types/habit";
import { getCategories } from "../api/categories.api";
import { getHistory } from "../api/history.api";
import type { HistoryResponse } from "../types/history";
import {
  aHabit,
  aHistoryItem,
  aMonthChallenge,
  aPlannedItem,
} from "../test/builders";
import HabitsView from "./HabitsView.vue";
import { getAbsences } from "../api/absences.api";
import {
  answerAdoption,
  getMonthChallenges,
} from "../api/month-challenges.api";
vi.mock("../api/month-challenges.api", () => ({
  getMonthChallenges: vi.fn(),
  answerAdoption: vi.fn(),
  createMonthChallenge: vi.fn(),
  updateMonthChallenge: vi.fn(),
  endMonthChallenge: vi.fn(),
  deleteMonthChallenge: vi.fn(),
}));
vi.mock("../api/absences.api", () => ({
  getAbsences: vi.fn(async () => []),
  createAbsence: vi.fn(),
  updateAbsence: vi.fn(),
  deleteAbsence: vi.fn(),
}));
vi.mock("../api/categories.api", () => ({
  getCategories: vi.fn(async () => []),
}));
vi.mock("../api/history.api", () => ({ getHistory: vi.fn() }));
vi.mock("../api/todo-hierarchy.api", () => ({
  getTodoHierarchy: vi.fn(async () => []),
}));
vi.mock(
  "../components/QuestNotes.vue",
  () => import("../test/quest-notes-stub"),
);
vi.mock("../api/day-planner.api", () => ({
  getHabits: vi.fn(),
  getHabit: vi.fn(),
  updateHabit: vi.fn(),
  changeHabitSchedule: vi.fn(),
  deleteHabit: vi.fn(),
  createHabit: vi.fn(),
  createTodo: vi.fn(),
  getTodo: vi.fn(),
  updateTodo: vi.fn(),
  deleteTodo: vi.fn(),
  updateOccurrenceStatus: vi.fn(),
}));
enableAutoUnmount(afterEach);
afterEach(() => vi.useRealTimers());
/* The filter lives in the address: every mount gets a router at #/dailies. */
let router: Router;
beforeEach(async () => {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/dailies", component: { template: "<div />" } }],
  });
  await router.push("/dailies");
  config.global.plugins = [router];
});
afterEach(() => {
  config.global.plugins = [];
});
function version(
  schedule: HabitScheduleRule = {
    type: "interval",
    intervalDays: 2,
    missedOccurrencePolicy: "carry_over",
  },
  effectiveFrom = "2026-10-02",
): ScheduleVersionResponse {
  return {
    id: 100,
    effectiveFrom,
    effectiveAt: `${effectiveFrom}T08:00:00Z`,
    endsAt: null,
    cancelledAt: null,
    firstDueDate: effectiveFrom,
    schedule,
  };
}
const habit = (overrides: Partial<HabitResponse> = {}) =>
  aHabit({ currentSchedule: version(), ...overrides });
describe("HabitsView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-03T12:00:00Z"));
    vi.mocked(getHabits).mockResolvedValue([]);
    vi.mocked(getHabit).mockResolvedValue(habit());
    vi.mocked(updateHabit).mockResolvedValue(habit());
    vi.mocked(changeHabitSchedule).mockResolvedValue(habit());
    vi.mocked(createHabit).mockResolvedValue(habit());
    vi.mocked(deleteHabit).mockResolvedValue(undefined);
  });
  it("shows loading and disables actions until the first request resolves", async () => {
    let resolve!: (value: HabitResponse[]) => void;
    vi.mocked(getHabits).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const wrapper = mount(HabitsView);
    expect(
      wrapper.find('.skeleton[aria-label="Dailies werden geladen"]').exists(),
    ).toBe(true);
    expect(
      wrapper.get<HTMLButtonElement>(".create-button").element.disabled,
    ).toBe(true);
    resolve([]);
    await flushPromises();
    expect(wrapper.find(".skeleton").exists()).toBe(false);
  });
  it("waits with a refresh while a Daily editor is open, then loads once", async () => {
    vi.mocked(getHabits).mockResolvedValue([habit()]);
    const wrapper = mount(HabitsView);
    await flushPromises();
    window.dispatchEvent(new Event("timer-data-changed"));
    await flushPromises();
    expect(getHabits).toHaveBeenCalledTimes(2);
    await wrapper
      .get('[data-habit-id="10"] [data-edit-button]')
      .trigger("click");
    await flushPromises();
    window.dispatchEvent(new Event("timer-data-changed"));
    await flushPromises();
    expect(getHabits).toHaveBeenCalledTimes(2);
    expect(wrapper.find("dialog").exists()).toBe(true);
    // The change heard meanwhile loads as soon as the editor is closed.
    await wrapper.get(".modal-dialog__close").trigger("click");
    await flushPromises();
    expect(getHabits).toHaveBeenCalledTimes(3);
    window.dispatchEvent(new Event("timer-data-changed"));
    await flushPromises();
    expect(getHabits).toHaveBeenCalledTimes(4);
  });
  it("shows an empty state with no persistent creation form", async () => {
    const wrapper = mount(HabitsView);
    await flushPromises();
    expect(wrapper.text()).toContain("Dein erstes Daily");
    expect(wrapper.find("dialog").exists()).toBe(false);
    expect(wrapper.find("form").exists()).toBe(false);
  });
  it("opens the Daily form with a starter idea filled in", async () => {
    const wrapper = mount(HabitsView, { attachTo: document.body });
    await flushPromises();
    const ideas = wrapper.findAll(".habits-start__ideas button");
    expect(ideas.map((idea) => idea.text())).toEqual([
      "Wasser trinken",
      "10 Min. lesen",
      "Spazieren gehen",
    ]);
    await ideas[1]!.trigger("click");
    await flushPromises();
    const dialog = wrapper.get("dialog");
    expect(dialog.text()).toContain("Neues Daily");
    expect(
      dialog.get<HTMLInputElement>('input[name="title"]').element.value,
    ).toBe("10 Min. lesen");
  });
  it("explains the history marks once, above the first card", async () => {
    const recentDays = [
      { date: "2026-10-02", state: "done" as const },
      { date: "2026-10-03", state: "open" as const },
    ];
    vi.mocked(getHabits).mockResolvedValue([
      habit({ streak: { current: 0, best: 0, unit: "runs", recentDays } }),
      habit({
        id: 11,
        title: "Lesen",
        streak: { current: 0, best: 0, unit: "runs", recentDays },
      }),
    ]);
    const wrapper = mount(HabitsView);
    await flushPromises();
    const legends = wrapper.findAll(".history-legend");
    expect(legends).toHaveLength(1);
    expect(legends[0]!.text()).toBe(
      "Letzte 14 Tage:✓erledigt−verpasst↷übersprungen○noch offen·kein Eintrag",
    );
    // The legend draws the strip's own marks.
    const stripMark = wrapper.get(".history .day-mark.done");
    const legendMark = legends[0]!.get(".day-mark.done");
    expect(legendMark.text()).toBe(stripMark.text());
  });
  it("shows current and upcoming schedules without replacing one with the other", async () => {
    vi.mocked(getHabits).mockResolvedValueOnce([
      habit({
        upcomingSchedule: version(
          { type: "weekly_target", weeklyTarget: 4 },
          "2026-10-10",
        ),
      }),
    ]);
    const wrapper = mount(HabitsView);
    await flushPromises();
    expect(wrapper.get(".habit-card__details").text()).toContain("Alle 2 Tage");
    expect(wrapper.get(".habit-card__next").text()).toBe(
      "Ab 10.10.: 4× pro Woche",
    );
  });
  it("shows the why, category, time and duration on the card", async () => {
    vi.mocked(getCategories).mockResolvedValue([{ id: 3, name: "Sport" }]);
    vi.mocked(getHabits).mockResolvedValueOnce([
      habit({
        why: "Damit ich fit bleibe",
        categoryId: 3,
        timeOfDay: "07:30",
        plannedDurationMinutes: 20,
        currentSchedule: version({ type: "weekly_target", weeklyTarget: 3 }),
      }),
    ]);
    const wrapper = mount(HabitsView);
    await flushPromises();
    expect(wrapper.get(".card-why").text()).toBe("Damit ich fit bleibe");
    expect(wrapper.get(".habit-card__details").text()).toBe(
      "Sport3× pro Woche07:30 Uhr20 Min.",
    );
    expect(wrapper.find(".category-mark").exists()).toBe(true);
  });
  describe("status this week", () => {
    // Saturday, 3 October 2026 (see the clock above); the week is 28 Sep to 4 Oct.
    const TODAY = "2026-10-03";
    function week(
      days: Partial<Record<string, Partial<HistoryResponse["days"][number]>>>,
      weeklyTargets: HistoryResponse["weeklyTargets"] = [],
    ): HistoryResponse {
      return {
        today: TODAY,
        timeZone: "Europe/Berlin",
        startDate: "2026-09-28",
        endDate: "2026-10-04",
        weeklyTargets,
        days: [
          "09-28",
          "09-29",
          "09-30",
          "10-01",
          "10-02",
          "10-03",
          "10-04",
        ].map((day) => ({
          date: `2026-${day}`,
          items: [],
          planned: [],
          work: { minutes: 0 },
          ...days[`2026-${day}`],
        })),
      };
    }
    const run = (id: number, status: "completed" | "skipped") =>
      aHistoryItem({
        type: "habit",
        id: 50 + id,
        habitId: id,
        status,
        date: TODAY,
        scheduledDate: TODAY,
        resolvedAt: `${TODAY}T07:00:00Z`,
      });
    const due = (id: number, date: string) =>
      aPlannedItem({
        key: `habit:${id}:${date}`,
        type: "habit",
        id: null,
        habitId: id,
        date,
        scheduledDate: date,
      });

    it("counts a weekly target and names today or the next due day", async () => {
      vi.mocked(getHabits).mockResolvedValueOnce([
        habit({
          id: 1,
          title: "Krafttraining",
          currentSchedule: version({ type: "weekly_target", weeklyTarget: 3 }),
        }),
        habit({ id: 2, title: "Lesen" }),
        habit({ id: 3, title: "Joggen" }),
        habit({ id: 4, title: "Gießen" }),
        habit({ id: 5, title: "Putzen" }),
        habit({ id: 6, title: "Pausiert", isActive: false }),
      ]);
      vi.mocked(getHistory).mockResolvedValueOnce(
        week(
          {
            [TODAY]: { items: [run(2, "completed")], planned: [due(3, TODAY)] },
            "2026-10-04": { planned: [due(4, "2026-10-04")] },
          },
          [
            {
              key: "weekly:1",
              habitId: 1,
              title: "Krafttraining",
              target: 3,
              completed: 2,
              remaining: 1,
              fromDate: TODAY,
              untilDate: "2026-10-04",
            },
          ],
        ),
      );
      const wrapper = mount(HabitsView);
      await flushPromises();
      expect(getHistory).toHaveBeenCalledWith(TODAY, "week", "habits");
      const status = (id: number) =>
        wrapper.find(`[data-habit-id="${id}"] .card-meta__ink`);
      expect(status(1).text()).toBe("2 von 3 diese Woche");
      expect(status(2).text()).toBe("heute erledigt");
      expect(status(3).text()).toBe("heute fällig");
      expect(status(4).text()).toBe("morgen fällig");
      expect(status(5).text()).toBe("diese Woche nicht mehr fällig");
      expect(status(6).exists()).toBe(false);
    });

    it("gives today's run a ring: ticked through its occurrence, with undo", async () => {
      vi.mocked(updateOccurrenceStatus).mockResolvedValue(undefined);
      vi.mocked(getHabits).mockResolvedValue([
        habit({ id: 2, title: "Lesen" }),
        habit({ id: 3, title: "Joggen", timerOccurrenceId: 31 }),
        habit({ id: 4, title: "Gießen" }),
      ]);
      vi.mocked(getHistory).mockResolvedValue(
        week({
          [TODAY]: { items: [run(2, "completed")], planned: [due(3, TODAY)] },
        }),
      );
      const wrapper = mount(HabitsView);
      await flushPromises();
      const card = (id: number) => wrapper.get(`[data-habit-id="${id}"]`);
      // Done today: a filled ring that opens the run again.
      const done = card(2).get('[aria-label="Lesen heute wieder öffnen"]');
      expect(done.classes()).toContain("check-ring--checked");
      // Nothing due today: no ring, but its place, so the titles line up.
      expect(card(4).find(".check-ring").exists()).toBe(false);
      expect(card(4).find(".habit-card__ring").exists()).toBe(true);

      await card(3)
        .get('[aria-label="Joggen heute erledigen"]')
        .trigger("click");
      await flushPromises();
      expect(updateOccurrenceStatus).toHaveBeenCalledWith(31, "completed");
      expect(wrapper.get(".undo-toast").text()).toContain("„Joggen“ erledigt");
      await wrapper
        .findAll("button")
        .find((button) => button.text() === "Rückgängig")!
        .trigger("click");
      await flushPromises();
      expect(updateOccurrenceStatus).toHaveBeenLastCalledWith(31, "pending");

      await done.trigger("click");
      await flushPromises();
      expect(updateOccurrenceStatus).toHaveBeenLastCalledWith(52, "pending");
    });

    it("keeps the list without a status when the week does not load", async () => {
      vi.mocked(getHabits).mockResolvedValueOnce([habit()]);
      vi.mocked(getHistory).mockRejectedValueOnce(new Error("offline"));
      const wrapper = mount(HabitsView);
      await flushPromises();
      expect(wrapper.text()).toContain("Joggen");
      expect(wrapper.find(".card-meta__ink").exists()).toBe(false);
      expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    });
  });
  it("offers a retry when loading fails", async () => {
    vi.mocked(getHabits)
      .mockRejectedValueOnce(new Error("Backend nicht erreichbar"))
      .mockResolvedValueOnce([habit()]);
    const wrapper = mount(HabitsView);
    await flushPromises();
    const retry = wrapper
      .findAll(".alert button")
      .find((button) => button.text() === "Erneut versuchen");
    await retry!.trigger("click");
    await flushPromises();
    expect(wrapper.find(".alert").exists()).toBe(false);
    expect(wrapper.find('[data-habit-id="10"]').exists()).toBe(true);
  });
  it("shows an initial load error without an empty state", async () => {
    vi.mocked(getHabits).mockRejectedValueOnce(
      new Error("Backend nicht erreichbar"),
    );
    const wrapper = mount(HabitsView);
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Backend nicht erreichbar",
    );
    expect(wrapper.text()).not.toContain("Dein erstes Daily");
  });
  it("preserves loaded habits when a refresh fails", async () => {
    vi.mocked(getHabits)
      .mockResolvedValueOnce([habit()])
      .mockRejectedValueOnce(new Error("Aktualisieren fehlgeschlagen"));
    const wrapper = mount(HabitsView);
    await flushPromises();
    window.dispatchEvent(new Event("timer-data-changed"));
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Aktualisieren fehlgeschlagen",
    );
    expect(wrapper.find('[data-habit-id="10"]').exists()).toBe(true);
  });
  it("opens the Daily form directly and reloads after future habit creation", async () => {
    const future = habit({
      currentSchedule: null,
      upcomingSchedule: version(
        {
          type: "interval",
          intervalDays: 1,
          missedOccurrencePolicy: "carry_over",
        },
        "2026-10-10",
      ),
    });
    vi.mocked(getHabits)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([future]);
    const wrapper = mount(HabitsView);
    await flushPromises();
    await wrapper.get('button[aria-label="Daily erstellen"]').trigger("click");
    expect(wrapper.find(".create-habit").exists()).toBe(true);
    expect(wrapper.find('[data-test="choose-todo"]').exists()).toBe(false);
    await wrapper.get('dialog input[name="title"]').setValue("Joggen");
    await wrapper.get('dialog input[name="startDate"]').setValue("2026-10-10");
    await wrapper.get("dialog form").trigger("submit");
    await flushPromises();
    expect(createHabit).toHaveBeenCalledWith({
      title: "Joggen",
      startDate: "2026-10-10",
      schedule: {
        type: "interval",
        intervalDays: 1,
        missedOccurrencePolicy: "carry_over",
      },
    });
    expect(wrapper.find("dialog").exists()).toBe(false);
    expect(getHabits).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain("Ab 10.10.: Täglich");
    expect(wrapper.get('[role="status"]').text()).toBe("Daily erstellt.");
  });
  it("cancels creation without reloading", async () => {
    const wrapper = mount(HabitsView);
    await flushPromises();
    await wrapper.get(".create-button").trigger("click");
    await wrapper.get(".modal-dialog__close").trigger("click");
    expect(wrapper.find("dialog").exists()).toBe(false);
    expect(createHabit).not.toHaveBeenCalled();
    expect(getHabits).toHaveBeenCalledTimes(1);
  });
  it("opens the editor from a tap on the card and from Bearbeiten in its menu", async () => {
    vi.mocked(getHabits).mockResolvedValue([habit()]);
    vi.mocked(getHabit).mockResolvedValue(habit());
    const wrapper = mount(HabitsView, { attachTo: document.body });
    await flushPromises();
    const card = wrapper.get(".habit-card");
    expect(card.classes()).toContain("card-target");
    await card.get(".habit-card__details").trigger("click");
    await flushPromises();
    expect(wrapper.find(".item-editor").exists()).toBe(true);
    wrapper.unmount();

    const again = mount(HabitsView, { attachTo: document.body });
    await flushPromises();
    await again.get('[aria-label="Aktionen für Joggen"]').trigger("click");
    expect(
      again.findAll("[role=menuitem] .action-menu__label").map((l) => l.text()),
    ).toEqual(["Bearbeiten", "Löschen"]);
    await again.get("[role=menuitem]").trigger("click");
    await flushPromises();
    expect(again.find(".item-editor").exists()).toBe(true);
    again.unmount();
  });
  it("reactivates a paused habit through the existing editor", async () => {
    const paused = habit({ isActive: false });
    vi.mocked(getHabits)
      .mockResolvedValueOnce([paused])
      .mockResolvedValueOnce([habit()]);
    vi.mocked(getHabit).mockResolvedValueOnce(paused);
    const wrapper = mount(HabitsView);
    await flushPromises();
    await wrapper
      .get('button[aria-label="Joggen bearbeiten"]')
      .trigger("click");
    await flushPromises();
    expect(
      wrapper.get<HTMLInputElement>('input[name="isActive"]').element.checked,
    ).toBe(false);
    expect(
      wrapper.get<HTMLButtonElement>(".create-button").element.disabled,
    ).toBe(true);
    await wrapper.get('input[name="isActive"]').setValue(true);
    await wrapper.get(".item-editor form").trigger("submit");
    await flushPromises();
    expect(updateHabit).toHaveBeenCalledWith(10, { isActive: true });
    expect(changeHabitSchedule).not.toHaveBeenCalled();
    expect(wrapper.find(".item-editor").exists()).toBe(false);
    expect(wrapper.find('[data-group="paused"]').exists()).toBe(false);
    expect(wrapper.get('[data-group="none"]').text()).toContain("Joggen");
  });
  it("edits a planned version before the habit has started", async () => {
    const future = habit({
      currentSchedule: null,
      upcomingSchedule: version(
        { type: "weekly_target", weeklyTarget: 3 },
        "2026-10-10",
      ),
    });
    vi.mocked(getHabits).mockResolvedValue([future]);
    vi.mocked(getHabit).mockResolvedValueOnce(future);
    const wrapper = mount(HabitsView);
    await flushPromises();
    await wrapper
      .get('button[aria-label="Joggen bearbeiten"]')
      .trigger("click");
    await flushPromises();
    await wrapper.get('[data-test="edit-upcoming"]').trigger("click");
    await wrapper.get('input[name="weeklyTarget"]').setValue("4");
    await wrapper.get(".item-editor form").trigger("submit");
    await flushPromises();
    expect(changeHabitSchedule).toHaveBeenCalledWith(10, {
      effectiveFrom: "2026-10-10",
      schedule: { type: "weekly_target", weeklyTarget: 4 },
    });
    expect(getHabits).toHaveBeenCalledTimes(2);
  });
  it("removes a habit only after confirmation and reloads the list", async () => {
    vi.mocked(getHabits)
      .mockResolvedValueOnce([habit()])
      .mockResolvedValueOnce([]);
    const wrapper = mount(HabitsView);
    await flushPromises();
    await wrapper
      .get('button[aria-label="Joggen bearbeiten"]')
      .trigger("click");
    await flushPromises();
    await wrapper.get('[data-test="request-delete"]').trigger("click");
    expect(deleteHabit).not.toHaveBeenCalled();
    await wrapper.get('[data-test="confirm-delete"]').trigger("click");
    await flushPromises();
    expect(deleteHabit).toHaveBeenCalledWith(10);
    expect(wrapper.find('[data-habit-id="10"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("Dein erstes Daily");
  });
  it("keeps the editor and list when saving fails", async () => {
    vi.mocked(getHabits).mockResolvedValue([habit()]);
    vi.mocked(updateHabit).mockRejectedValueOnce(
      new Error("Speichern fehlgeschlagen"),
    );
    const wrapper = mount(HabitsView);
    await flushPromises();
    await wrapper
      .get('button[aria-label="Joggen bearbeiten"]')
      .trigger("click");
    await flushPromises();
    await wrapper.get('input[name="title"]').setValue("Neuer Titel");
    await wrapper.get(".item-editor form").trigger("submit");
    await flushPromises();
    expect(wrapper.get('.item-editor [role="alert"]').text()).toBe(
      "Speichern fehlgeschlagen",
    );
    expect(wrapper.find('[data-habit-id="10"]').exists()).toBe(true);
    expect(getHabits).toHaveBeenCalledTimes(1);
  });
  it("cancels editing without a write or reload", async () => {
    vi.mocked(getHabits).mockResolvedValue([habit()]);
    const wrapper = mount(HabitsView);
    await flushPromises();
    await wrapper
      .get('button[aria-label="Joggen bearbeiten"]')
      .trigger("click");
    await flushPromises();
    const button = wrapper
      .findAll(".item-editor button")
      .find((button) => button.text() === "Abbrechen");
    await button!.trigger("click");
    expect(wrapper.find(".item-editor").exists()).toBe(false);
    expect(updateHabit).not.toHaveBeenCalled();
    expect(getHabits).toHaveBeenCalledTimes(1);
  });

  it("keeps the modal locked during refresh and restores focus to the saved habit", async () => {
    vi.mocked(getHabits).mockResolvedValueOnce([habit()]);
    let finish!: (value: HabitResponse[]) => void;
    vi.mocked(getHabits).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const wrapper = mount(HabitsView, { attachTo: document.body });
    await flushPromises();
    const button = wrapper.get<HTMLButtonElement>(
      '[data-habit-id="10"] [data-edit-button]',
    );
    button.element.focus();
    await button.trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(
      wrapper.get('dialog input[name="title"]').element,
    );
    await wrapper.get('dialog input[name="title"]').setValue("Neuer Name");
    await wrapper.get("dialog form").trigger("submit");
    await flushPromises();
    expect(wrapper.find("dialog").exists()).toBe(true);
    expect(
      wrapper.get<HTMLButtonElement>(".modal-dialog__close").element.disabled,
    ).toBe(true);
    await wrapper.get("dialog form").trigger("submit");
    await flushPromises();
    expect(updateHabit).toHaveBeenCalledTimes(1);
    finish([habit({ title: "Neuer Name" })]);
    await flushPromises();
    expect(wrapper.find("dialog").exists()).toBe(false);
    expect(document.activeElement).toBe(
      wrapper.get('[data-habit-id="10"] [data-edit-button]').element,
    );
    wrapper.unmount();
  });
  it("returns focus to plus after deleting the last habit", async () => {
    vi.mocked(getHabits)
      .mockResolvedValueOnce([habit()])
      .mockResolvedValueOnce([]);
    const wrapper = mount(HabitsView, { attachTo: document.body });
    await flushPromises();
    await wrapper.get("[data-edit-button]").trigger("click");
    await flushPromises();
    await wrapper.get('[data-test="request-delete"]').trigger("click");
    await wrapper.get('[data-test="confirm-delete"]').trigger("click");
    await flushPromises();
    expect(wrapper.find("dialog").exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.get(".create-button").element);
    wrapper.unmount();
  });
  it("keeps creation open and locked until the refreshed list arrives", async () => {
    let finish!: (value: HabitResponse[]) => void;
    vi.mocked(getHabits)
      .mockReturnValueOnce(Promise.resolve([]))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
    const wrapper = mount(HabitsView, { attachTo: document.body });
    await flushPromises();
    const plus = wrapper.get<HTMLButtonElement>(".create-button");
    plus.element.focus();
    await plus.trigger("click");
    await flushPromises();
    await wrapper.get('input[name="title"]').setValue("Joggen");
    await wrapper.get("dialog form").trigger("submit");
    await flushPromises();
    expect(
      wrapper.get<HTMLButtonElement>(".modal-dialog__close").element.disabled,
    ).toBe(true);
    await wrapper.get("dialog form").trigger("submit");
    await flushPromises();
    expect(createHabit).toHaveBeenCalledTimes(1);
    finish([habit()]);
    await flushPromises();
    expect(wrapper.find("dialog").exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.get(".create-button").element);
    wrapper.unmount();
  });
  describe("categories, filter and series", () => {
    const campaign = { id: 7, title: "Marathon", color: null, icon: null };
    beforeEach(() => {
      vi.mocked(getCategories).mockResolvedValue([
        { id: 2, name: "Sport", color: "pine" },
        { id: 1, name: "Lernen", color: null },
      ]);
      vi.mocked(getHabits).mockResolvedValue([
        habit({ id: 1, title: "Vokabeln", categoryId: 1 }),
        habit({ id: 2, title: "Laufen", categoryId: 2, campaign }),
        habit({ id: 3, title: "Lesen" }),
      ]);
    });

    it("groups the Dailies by category with its mark, then those without", async () => {
      const wrapper = mount(HabitsView);
      await flushPromises();
      const groups = wrapper.findAll("[data-group]");
      expect(groups.map((group) => group.get("h2").text())).toEqual([
        "Sport 1",
        "Lernen 1",
        "Ohne Kategorie 1",
      ]);
      expect(groups[0]!.get("h2 .category-mark").attributes("style")).toContain(
        "var(--color-mark-pine)",
      );
      expect(groups[2]!.find("h2 .category-mark").exists()).toBe(false);
    });

    it("filters by category and campaign through the address", async () => {
      const wrapper = mount(HabitsView);
      await flushPromises();
      await wrapper.get('select[name="filterCategory"]').setValue("2");
      await flushPromises();
      expect(router.currentRoute.value.query).toEqual({ kategorie: "2" });
      expect(
        wrapper.findAll("[data-habit-id]").map((row) => row.text()),
      ).toEqual([expect.stringContaining("Laufen")]);

      await router.replace({ query: { kampagne: "ohne" } });
      await flushPromises();
      expect(
        wrapper.get<HTMLSelectElement>('select[name="filterCampaign"]').element
          .value,
      ).toBe("ohne");
      expect(wrapper.findAll("[data-habit-id]")).toHaveLength(2);

      await router.replace({ query: { kampagne: "7", kategorie: "1" } });
      await flushPromises();
      expect(wrapper.text()).toContain("Keine Dailies für diesen Filter.");
      await wrapper
        .findAll("button")
        .find((button) => button.text() === "Alle zeigen")!
        .trigger("click");
      await flushPromises();
      expect(router.currentRoute.value.query).toEqual({});
      expect(wrapper.findAll("[data-habit-id]")).toHaveLength(3);
    });
  });

  describe("progress, only here", () => {
    const TODAY = "2026-10-03";
    /* 14 days up to Saturday 3 Oct; Monday 28 Sep to today as given. */
    const days = (week: ("done" | "missed" | "free")[]) =>
      Array.from({ length: 14 }, (_, index) => {
        const date = new Date(Date.UTC(2026, 9, 3 - 13 + index))
          .toISOString()
          .slice(0, 10);
        const offset = index - 8;
        return {
          date,
          state: offset >= 0 ? (week[offset] ?? "free") : ("done" as const),
        };
      });
    const calendar = (): HistoryResponse => ({
      today: TODAY,
      timeZone: "Europe/Berlin",
      startDate: "2026-09-28",
      endDate: "2026-10-04",
      weeklyTargets: [],
      days: ["09-28", "09-29", "09-30", "10-01", "10-02", "10-03", "10-04"].map(
        (day) => ({
          date: `2026-${day}`,
          items: [],
          planned:
            day === "10-04"
              ? [
                  aPlannedItem({
                    type: "habit",
                    id: null,
                    habitId: 2,
                    date: "2026-10-04",
                  }),
                ]
              : [],
          work: { minutes: 0 },
        }),
      ) as HistoryResponse["days"],
    });

    it("shows an Entspannt week, the level bar, the history of difficulties and Auszeit days", async () => {
      vi.mocked(getHistory).mockResolvedValue(calendar());
      vi.mocked(getAbsences).mockResolvedValue([
        { id: 1, from: "2026-09-30", to: "2026-09-30", habitIds: [2] },
      ]);
      vi.mocked(getHabits).mockResolvedValue([
        habit({
          id: 2,
          title: "Lesen",
          currentSchedule: version({
            type: "interval",
            intervalDays: 1,
            missedOccurrencePolicy: "skip",
          }),
          streak: {
            mode: "streak",
            difficulty: "relaxed",
            current: 6,
            best: 6,
            unit: "weeks",
            recentDays: days(["done", "done", "free", "done", "done", "done"]),
          },
          progressHistory: [
            {
              mode: "streak",
              difficulty: "adventure",
              changedAt: "2026-09-01T08:00:00Z",
              reason: "chosen",
            },
            {
              mode: "streak",
              difficulty: "relaxed",
              changedAt: "2026-09-20T08:00:00Z",
              reason: "kept_by_easier",
            },
          ],
        }),
        habit({
          id: 3,
          title: "Krafttraining",
          streak: {
            mode: "level",
            difficulty: "adventure",
            current: 0,
            best: 0,
            unit: "runs",
            level: 72,
          },
        }),
      ]);
      const wrapper = mount(HabitsView);
      await flushPromises();
      const card = (id: number) => wrapper.get(`[data-habit-id="${id}"]`);
      expect(card(2).get("[data-test='relaxed-week']").text()).toBe(
        "Diese Woche 5 von 6 geschafft, 1 Aussetzer noch frei",
      );
      expect(card(2).text()).toContain("6 Wochen in Folge · Rekord 6 Wochen");
      expect(card(2).get("[data-test='progress-history']").text()).toBe(
        "Seit 20. Sept. Entspannt, vorher Abenteuer",
      );
      expect(card(2).find(".day-mark.away").exists()).toBe(true);
      expect(
        wrapper.find(".history-legend [data-state='away']").text(),
      ).toContain("Auszeit");

      expect(card(3).text()).toContain("Level 72");
      const level = card(3).get("[data-test='level-button']");
      expect(level.attributes("aria-label")).toContain("72 von 100");
      await level.trigger("click");
      await flushPromises();
      expect(wrapper.text()).toContain("Einmal verpassen ist kein Scheitern.");
      expect(card(3).find("[data-test='progress-history']").exists()).toBe(
        false,
      );

      // The Auszeit section lists the recent one.
      expect(wrapper.text()).toContain(
        "Für Krankheit, Urlaub oder freie Tage.",
      );
      expect(wrapper.text()).toContain("30. Sept.");
    });
  });
});

describe("HabitsView: Monats-Challenge", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-12T12:00:00Z"));
    vi.mocked(getHabit).mockResolvedValue(habit({ id: 7, title: "Sport" }));
    vi.mocked(getAbsences).mockResolvedValue([]);
  });

  it("lists the Daily a challenge holds only in the challenge's card, which opens its editor", async () => {
    vi.mocked(getHabits).mockResolvedValue([
      habit({
        id: 7,
        title: "Sport",
        inChallenge: { id: 1, month: "2026-11", needsAnswer: false },
      }),
      habit({ id: 8, title: "Lesen" }),
    ]);
    vi.mocked(getMonthChallenges).mockResolvedValue({
      today: "2026-11-12",
      current: aMonthChallenge(),
      next: null,
      past: [],
    });
    const wrapper = mount(HabitsView);
    await flushPromises();
    expect(wrapper.find('[data-habit-id="7"]').exists()).toBe(false);
    expect(wrapper.find('[data-habit-id="8"]').exists()).toBe(true);
    const card = wrapper.get('[data-challenge-month="2026-11"]');
    await card.get(".challenge-item__status").trigger("click");
    await flushPromises();
    expect(getHabit).toHaveBeenCalledWith(7);
    expect(wrapper.find("dialog").exists()).toBe(true);
  });

  it("folds the past challenges away and offers to keep a retired Daily after all", async () => {
    vi.mocked(getHabits).mockResolvedValue([habit({ id: 8, title: "Lesen" })]);
    vi.mocked(answerAdoption).mockResolvedValue(aMonthChallenge());
    const past = [
      aMonthChallenge({
        id: 3,
        month: "2026-10",
        title: "Dehnen",
        habitId: 9,
        status: "finished",
        day: null,
        done: 27,
        missed: 3,
        remaining: 0,
        total: 30,
        percent: 90,
        createdHabit: true,
        adoption: "retired",
      }),
      aMonthChallenge({
        id: 2,
        month: "2026-09",
        title: "Laufen",
        status: "succeeded",
        day: null,
        done: 30,
        missed: 0,
        remaining: 0,
        total: 30,
        percent: 100,
      }),
    ];
    vi.mocked(getMonthChallenges).mockResolvedValue({
      today: "2026-11-12",
      current: null,
      next: null,
      past,
    });
    const wrapper = mount(HabitsView);
    await flushPromises();
    const toggle = wrapper.get(".past-challenges .fold-toggle");
    expect(toggle.text().replace(/\s+/g, " ")).toBe("Vergangene Challenges 2");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(wrapper.find(".past-challenges__row").exists()).toBe(false);
    await toggle.trigger("click");
    const rows = wrapper.findAll(".past-challenges__row");
    const cells = (row: (typeof rows)[number]) =>
      row
        .findAll(":scope > span")
        .map((cell) => cell.text().replace(/\s+/g, " "));
    expect(rows.map(cells)).toEqual([
      ["Oktober 2026", "Dehnen", "90 % (27 von 30)"],
      ["September 2026", "Laufen", "Geschafft"],
    ]);
    expect(rows[1]!.find("button").exists()).toBe(false);
    const calls = vi.mocked(getHabits).mock.calls.length;
    await rows[0]!.get("button").trigger("click");
    await flushPromises();
    expect(answerAdoption).toHaveBeenCalledWith(3, "kept");
    expect(vi.mocked(getHabits).mock.calls.length).toBeGreaterThan(calls);
    expect(wrapper.text()).toContain(
      "„Dehnen“ bleibt ein Daily und steht jetzt bei den anderen.",
    );
  });
});