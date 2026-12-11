import { mount, flushPromises, enableAutoUnmount } from "@vue/test-utils";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import CampaignsView from "./CampaignsView.vue";
import { getQuestHours } from "../api/quest-hours.api";
import type { QuestHoursResponse } from "../types/quest-hours";
import {
  getTodoHierarchy,
  getDeletionPreview,
} from "../api/todo-hierarchy.api";
import {
  getTodo,
  updateTodo,
  updateTodoCompletion,
  deleteTodo,
  getBacklogTodos,
} from "../api/day-planner.api";
import { aHierarchyTodo, NO_PROGRESS } from "../test/builders";
import { choose } from "../test/combobox";
import { getCategories } from "../api/categories.api";
import type { HierarchyTodo, TodoProgress } from "../types/todo-hierarchy";
import { resetDeviceChoices } from "../composables/device-choice";
import { provideTestTicks } from "../test/ticks";
import { getCampaignReview } from "../api/celebrations.api";
import { CELEBRATIONS } from "../composables/celebrations";
import type { CampaignReview } from "../types/celebrations";
vi.mock("../api/celebrations.api", () => ({ getCampaignReview: vi.fn() }));
vi.mock("../api/todo-hierarchy.api", () => ({
  getTodoHierarchy: vi.fn(),
  getDeletionPreview: vi.fn(),
}));
vi.mock("../api/quest-hours.api", () => ({
  getQuestHours: vi.fn(),
}));
vi.mock("../api/categories.api", () => ({
  getCategories: vi.fn(),
}));
vi.mock("../api/day-planner.api", () => ({
  getTodo: vi.fn(),
  updateTodo: vi.fn(),
  updateTodoCompletion: vi.fn(),
  deleteTodo: vi.fn(),
  getBacklogTodos: vi.fn(),
}));
const ticks = provideTestTicks();
enableAutoUnmount(afterEach);
/** Quests of 30 minutes below a quest, never the quest itself. */
const below = (todoCount: number, doneCount = 0): TodoProgress => ({
  mode: "duration",
  completed: doneCount * 30,
  total: todoCount * 30,
  percentage: (doneCount / todoCount) * 100,
  knownDurationMinutes: todoCount * 30,
  todoCount,
  doneCount,
});
/** A quest of 30 minutes; without quests below the server sends no progress. */
const node = (
  id: number,
  parentId: number | null,
  progress: TodoProgress = NO_PROGRESS,
): HierarchyTodo =>
  aHierarchyTodo({ id, parentId, plannedDurationMinutes: 30, progress });
const button = (w: ReturnType<typeof mount>, text: string) =>
  w.findAll("button").find((b) => b.text() === text)!;
const openMenu = (w: ReturnType<typeof mount>, title: string) =>
  w.get(`[aria-label="Aktionen für ${title}"][aria-haspopup]`).trigger("click");
const WEEKS = [
  "2026-09-28",
  "2026-10-05",
  "2026-10-12",
  "2026-10-19",
  "2026-10-26",
  "2026-11-02",
  "2026-11-09",
  "2026-11-16",
];
const questHours = (
  campaigns: QuestHoursResponse["campaigns"] = [],
): QuestHoursResponse => ({
  startDate: "2026-11-16",
  endDate: "2026-11-22",
  today: "2026-11-18",
  weeklyTargetMinutes: null,
  questMinutes: 0,
  otherMinutes: 0,
  totalQuestMinutes: 0,
  days: [],
  weeks: WEEKS.map((startDate) => ({
    startDate,
    questMinutes: 0,
    otherMinutes: 0,
  })),
  campaigns,
});
let router: Router;
const view = () =>
  mount(CampaignsView, {
    global: {
      plugins: [router],
      stubs: {
        ModalDialog: { template: '<section role="dialog"><slot /></section>' },
        PlannerItemEditor: true,
        CreateTodoForm: true,
        GoalBurnup: {
          props: { todoId: Number, besideBar: Boolean },
          template:
            '<p class="burnup-stub">Burnup {{ todoId }}{{ besideBar ? " beside the bar" : "" }}</p>',
        },
      },
    },
  });
/** A campaign: a top-level quest with quests below it. */
const campaignNode = (
  id: number,
  changes: Partial<HierarchyTodo> = {},
): HierarchyTodo => ({
  ...node(id, null),
  title: `Kampagne ${id}`,
  isCampaign: true,
  ...changes,
});

describe("CampaignsView", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/kampagnen", component: { template: "<div />" } }],
    });
    vi.mocked(getQuestHours).mockResolvedValue(questHours());
    vi.mocked(getCategories).mockResolvedValue([]);
    vi.mocked(updateTodo).mockResolvedValue(node(1, null));
    vi.mocked(updateTodoCompletion).mockResolvedValue();
    vi.mocked(deleteTodo).mockResolvedValue();
    vi.mocked(getBacklogTodos).mockResolvedValue([]);
    vi.mocked(getDeletionPreview).mockResolvedValue({
      confirmationToken: "a".repeat(64),
      todos: [node(1, 9), node(2, 1)],
      timers: [{ id: "timer", todoId: 2, title: "Quest 2", state: "paused" }],
    });
  });

  /*
   * Inside a campaign: its detail card and the tree of its quests. Quest 1
   * is a quest series below campaign 9, Quest 2 a step below it.
   */
  describe("an opened campaign's quests", () => {
    beforeEach(async () => {
      await router.push("/kampagnen?kampagne=9");
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(9, { color: "berry", progress: below(2) }),
        node(1, 9, below(1)),
        node(2, 1),
      ]);
    });

    it("puts open quests first and folds the done ones under N erledigt", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(9, { color: "berry", progress: below(4, 2) }),
        { ...node(3, 9), completed: true },
        node(1, 9, below(1)),
        node(2, 1),
        { ...node(4, 9), completed: true },
        node(5, 9),
      ]);
      const w = view();
      await flushPromises();
      const ids = () =>
        w.findAll("[data-todo-id]").map((row) => row.attributes("data-todo-id"));
      expect(ids()).toEqual(["1", "2", "5"]);
      const toggle = button(w, "2 erledigt");
      expect(toggle.attributes("aria-expanded")).toBe("false");
      await toggle.trigger("click");
      expect(toggle.attributes("aria-expanded")).toBe("true");
      expect(ids()).toEqual(["1", "2", "5", "3", "4"]);
      expect(w.get("#campaign-done-list").attributes("aria-label")).toBe(
        "Erledigte Quests der Kampagne",
      );
    });

    it("keeps a done quest with an open quest below it among the open ones", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(9, { color: "berry", progress: below(3, 2) }),
        { ...node(1, 9, below(1)), completed: true },
        node(2, 1),
        { ...node(3, 9), completed: true },
      ]);
      const w = view();
      await flushPromises();
      expect(
        w.findAll("[data-todo-id]").map((row) => row.attributes("data-todo-id")),
      ).toEqual(["1", "2"]);
      expect(button(w, "1 erledigt").exists()).toBe(true);
    });

    it("makes the campaign the page's heading, with the way back above it", async () => {
      const w = view();
      await flushPromises();
      expect(w.find(".page-header").exists()).toBe(false);
      expect(w.get("h1").text()).toBe("Kampagne 9");
      expect(w.get("h1").attributes("id")).toBe("campaign-detail-title");
      expect(w.text()).toContain("Alle Kampagnen");
    });

        it("renders independent checkboxes, progress and hierarchy depth", async () => {
      const w = view();
      await flushPromises();
      expect(w.findAll("[data-todo-id]")).toHaveLength(2);
      expect(w.get('[data-todo-id="1"]').attributes("data-depth")).toBe("0");
      expect(w.get('[data-todo-id="2"]').attributes("data-depth")).toBe("1");
      expect(w.get('[data-todo-id="2"]').text()).toContain("Gehört zu");
      expect(w.findAll(".tree [role=checkbox]")).toHaveLength(2);
      // Only todos with sub-tasks show a progress bar; leaves stay calm.
      expect(w.findAll(".tree [role=progressbar]")).toHaveLength(1);
      expect(w.get('[data-todo-id="1"]').text()).toContain("0/30 Min.");
      expect(
        w.get(".tree [role=progressbar]").attributes("aria-valuetext"),
      ).toBe("0 von 30 Minuten darunter erledigt");
      expect(w.get('[data-todo-id="2"]').find(".row__progress").exists()).toBe(
        false,
      );
    });

    it("gives leaves no expander and names the category", async () => {
      vi.mocked(getCategories).mockResolvedValue([
        { id: 7, name: "Lernen" } as never,
      ]);
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(9, { color: "berry" }),
        { ...node(1, 9), categoryId: 7, why: "Für den Job" },
      ]);
      const w = view();
      await flushPromises();
      expect(w.find('[aria-label="Quest 1 einklappen"]').exists()).toBe(false);
      expect(w.get('[data-todo-id="1"]').text()).toContain("Lernen");
      expect(w.get('[data-todo-id="1"]').text()).toContain("Für den Job");
    });

    it("keeps row actions behind one menu that Escape closes", async () => {
      const w = view();
      await flushPromises();
      expect(
        w.find('[aria-label="Quest 1 in eine Kampagne verschieben"]').exists(),
      ).toBe(false);
      await openMenu(w, "Quest 1");
      const trigger = w.get('[data-menu-trigger="1"]');
      expect(trigger.attributes("aria-expanded")).toBe("true");
      const menuId = trigger.attributes("aria-controls")!;
      const menu = w.get(`#${menuId}`);
      const heading = w.get(`#${menu.attributes("aria-labelledby")}`);
      expect(heading.text()).toBe("Quest 1");
      expect(
        w.get('[aria-label="Quest 1 mit allen Unter-Quests löschen"]').classes(),
      ).not.toContain("btn--danger");
      expect(
        w.findAll(`#${menuId} [role=menuitem]`).map((b) => b.text()),
      ).toEqual([
        "Bearbeiten",
        "Unter-Quest hinzufügen",
        "In Kampagne verschieben …",
        "Unter eine Quest legen …",
        "Löschen",
      ]);
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await flushPromises();
      expect(w.find(`#${menuId}`).exists()).toBe(false);
    });

    it("gives each open row ▶ and opens its editor from a tap on the card", async () => {
      const w = view();
      await flushPromises();
      const row = w.get('[data-todo-id="2"]');
      expect(
        row.find('[aria-label="Stoppuhr für Quest 2 starten"]').exists(),
      ).toBe(true);
      expect(row.classes()).toContain("card-target");
      await row.get(".row__content").trigger("click");
      await flushPromises();
      expect(w.findComponent({ name: "PlannerItemEditor" }).exists()).toBe(
        true,
      );
    });

    it("collapses and expands without changing data", async () => {
      const w = view();
      await flushPromises();
      await w.get('[aria-label="Quest 1 einklappen"]').trigger("click");
      expect(w.findAll("[data-todo-id]")).toHaveLength(1);
      await w.get('[aria-label="Quest 1 ausklappen"]').trigger("click");
      expect(w.findAll("[data-todo-id]")).toHaveLength(2);
    });

    it("toggles only the selected Quest and reloads computed progress", async () => {
      const w = view();
      await flushPromises();
      await w.findAll(".tree [role=checkbox]")[1]!.trigger("click");
      await flushPromises();
      expect(updateTodoCompletion).toHaveBeenCalledWith(2, true);
      expect(getTodoHierarchy).toHaveBeenCalledTimes(2);
    });

    it("offers to take a completion back, as Heute does", async () => {
      const w = view();
      await flushPromises();
      await w.findAll(".tree [role=checkbox]")[1]!.trigger("click");
      await flushPromises();
      expect(ticks.controller.undo.value?.label).toBe("„Quest 2“ erledigt");
      await ticks.controller.undoLast();
      await flushPromises();
      expect(updateTodoCompletion).toHaveBeenLastCalledWith(2, false);
      expect(ticks.controller.undo.value).toBeNull();
    });

    it("excludes self and descendants from move choices", async () => {
      const w = view();
      await flushPromises();
      vi.mocked(getTodo).mockResolvedValue(node(2, 1));
      await openMenu(w, "Quest 2");
      await w
        .get('[aria-label="Quest 2 in eine Kampagne verschieben"]')
        .trigger("click");
      await flushPromises();
      await choose(w, "#campaign-move-parent", "Keine");
      const loads = vi.mocked(getTodoHierarchy).mock.calls.length;
      await w.get("[role=dialog] form").trigger("submit");
      await flushPromises();
      expect(updateTodo).toHaveBeenCalledWith(2, { parentId: null });
      // Saved: the tree loads again, the dialog closes and the line says so.
      expect(getTodoHierarchy).toHaveBeenCalledTimes(loads + 1);
      expect(w.find("[role=dialog]").exists()).toBe(false);
      expect(w.get(".status-line").text()).toBe("Quest verschoben.");
    });

    it("names the opened campaign's editor a campaign's from the start", async () => {
      const w = view();
      await flushPromises();
      await w
        .get('[aria-label="Kampagne Kampagne 9 bearbeiten"]')
        .trigger("click");
      await flushPromises();
      expect(w.get("[role=dialog]").attributes("title")).toBe(
        "Kampagne bearbeiten",
      );
      w.findComponent({ name: "PlannerItemEditor" }).vm.$emit("changed");
      await flushPromises();
      expect(getTodoHierarchy).toHaveBeenCalledTimes(2);
      expect(w.find("[role=dialog]").exists()).toBe(false);
      expect(w.get(".status-line").text()).toBe("Änderungen gespeichert.");
    });

    it("does not delete when preview is cancelled and shows active/paused timers", async () => {
      const w = view();
      await flushPromises();
      await openMenu(w, "Quest 1");
      await w
        .get('[aria-label="Quest 1 mit allen Unter-Quests löschen"]')
        .trigger("click");
      await flushPromises();
      expect(w.text()).toContain("pausiert");
      await w.get("[data-cancel-delete]").trigger("click");
      expect(deleteTodo).not.toHaveBeenCalled();
    });

    it("requires a fresh preview after a stale snapshot error", async () => {
      vi.mocked(deleteTodo).mockRejectedValueOnce(new Error("Preview changed"));
      const w = view();
      await flushPromises();
      await openMenu(w, "Quest 1");
      await w
        .get('[aria-label="Quest 1 mit allen Unter-Quests löschen"]')
        .trigger("click");
      await flushPromises();
      await button(w, "Ja, löschen").trigger("click");
      await flushPromises();
      // The dialog stays and shows the server's fresh preview to review.
      expect(w.get("[role=dialog] [role=alert]").text()).toContain(
        "Preview changed",
      );
      expect(getDeletionPreview).toHaveBeenCalledTimes(2);
    });

    it("offers retry for load errors", async () => {
      vi.mocked(getTodoHierarchy).mockRejectedValueOnce(new Error("Offline"));
      const w = view();
      await flushPromises();
      expect(w.get("[role=alert]").text()).toContain("Offline");
      await button(w, "Erneut versuchen").trigger("click");
      await flushPromises();
      expect(w.findAll("[data-todo-id]")).toHaveLength(2);
    });

    it("creates a quest of this campaign from the plus button", async () => {
      const w = view();
      await flushPromises();
      const plus = w.get(".create-button");
      expect(plus.attributes("aria-label")).toBe("Neue Quest in „Kampagne 9“");
      await plus.trigger("click");
      await flushPromises();
      const form = w.findComponent({ name: "CreateTodoForm" });
      // Below the campaign, so its Warum and category are taken over.
      expect(form.props("parent")).toMatchObject({ id: 9 });
      expect(form.props("campaign")).toBe(false);
      expect(w.get("[role=dialog]").text()).toContain("Unter „Kampagne 9“");
    });

    describe("Liste · Board", () => {
      const views = (w: ReturnType<typeof view>) =>
        w.get('[role=radiogroup][aria-label="Quests zeigen als"]');

      it("starts with the list and keeps the board once chosen, on this device", async () => {
        const w = view();
        await flushPromises();
        const radios = views(w).findAll<HTMLInputElement>("input[type=radio]");
        expect(views(w).text()).toContain("Liste");
        expect(views(w).text()).toContain("Board");
        expect(radios[0]!.element.checked).toBe(true);
        expect(w.find(".tree").exists()).toBe(true);
        expect(w.findComponent({ name: "CampaignBoard" }).exists()).toBe(false);

        await radios[1]!.setValue(true);
        await flushPromises();
        expect(localStorage.getItem("campaign:view")).toBe("board");
        expect(w.find(".tree").exists()).toBe(false);
        const board = w.findComponent({ name: "CampaignBoard" });
        expect(board.exists()).toBe(true);
        // The same loaded quests; only the single quest is a card.
        expect(board.props("campaign")).toMatchObject({ id: 9 });
        expect(
          board.findAll("[data-board-column] [data-todo-id]").map((card) =>
            card.attributes("data-todo-id"),
          ),
        ).toEqual(["2"]);
      });

      it("opens a card's editor through the view's dialog", async () => {
        localStorage.setItem("campaign:view", "board");
        resetDeviceChoices();
        const w = view();
        await flushPromises();
        await w.get('[data-board-column] [aria-label="Quest 2 bearbeiten"]').trigger("click");
        await flushPromises();
        expect(w.findComponent({ name: "PlannerItemEditor" }).exists()).toBe(
          true,
        );
      });
    });
  });

  describe("the overview", () => {
    beforeEach(async () => {
      await router.push("/kampagnen");
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, {
          color: "berry",
          icon: "book",
          weeklyTargetMinutes: 360,
          progress: below(1),
        }),
        node(2, 1),
        campaignNode(3, { completed: true, color: "moss" }),
        // A loose quest is no campaign and gets no tile.
        { ...node(4, null), title: "Einkaufen" },
      ]);
      vi.mocked(getQuestHours).mockResolvedValue(
        questHours([
          {
            campaign: { id: 1, title: "Kampagne 1", color: "berry", icon: "book" },
            minutes: 210,
            weeklyTargetMinutes: 360,
            weeks: [0, 0, 0, 0, 0, 60, 120, 210],
            totalMinutes: 750,
          },
        ]),
      );
    });

    it("shows a tile per active campaign with its week, trend and total, and no tree", async () => {
      const w = view();
      await flushPromises();
      const tiles = w.findAll("[data-campaign-tile]");
      expect(tiles.map((tile) => tile.attributes("data-campaign-tile"))).toEqual([
        "1",
      ]);
      const tile = tiles[0]!;
      expect(tile.text()).toContain("Kampagne 1");
      expect(tile.text()).toContain("3 Std. 30 Min. von 6 Std. diese Woche");
      expect(tile.text()).toContain("8 Wochen");
      expect(tile.text()).toContain("Insgesamt 12 Std. 30 Min.");
      expect(tile.attributes("style")).toContain("var(--color-mark-berry)");
      expect(tile.get("svg[role=img]").attributes("aria-label")).toMatch(
        /^Letzte 8 Wochen: ab 28\.09\. 0 Min\., .*3 Std\. 30 Min\.$/,
      );
      // The quests live inside their campaign, not on the overview.
      expect(w.find("[data-todo-id]").exists()).toBe(false);
      expect(w.find(".tree").exists()).toBe(false);
      expect(w.text()).not.toContain("Einkaufen");
    });

    it("sums the campaigns up in a strip above the tiles", async () => {
      vi.mocked(getQuestHours).mockResolvedValue({
        ...questHours(),
        questMinutes: 250,
        totalQuestMinutes: 3000,
      });
      const w = view();
      await flushPromises();
      const value = (key: string) =>
        w.get(`[data-stat="${key}"] dd`).text().replace(/\s+/g, " ");
      expect(w.get('[data-stat="week"] .campaign-stats__label').text()).toBe(
        "Kampagnen-Stunden diese Woche",
      );
      // A phone shows the short label; only the full one is spoken.
      const short = w.get('[data-stat="week"] .campaign-stats__short');
      expect(short.text()).toBe("Diese Woche");
      expect(short.attributes("aria-hidden")).toBe("true");
      expect(value("week")).toBe("4 Std. 10 Min.");
      expect(value("total")).toBe("50 Std.");
      expect(value("active")).toBe("1");
      expect(value("done")).toBe("1");
      expect(w.find(".campaign-stats__value--zero").exists()).toBe(false);
    });

    it("keeps a count of zero, only quieter", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, { color: "berry", progress: below(1) }),
        node(2, 1),
      ]);
      const w = view();
      await flushPromises();
      const done = w.get('[data-stat="done"] dd');
      expect(done.text()).toBe("0");
      expect(done.classes()).toContain("campaign-stats__value--zero");
      expect(w.get('[data-stat="active"] dd').classes()).not.toContain(
        "campaign-stats__value--zero",
      );
    });

    it("says – for hours it could not read", async () => {
      vi.mocked(getQuestHours).mockRejectedValue(new Error("Offline"));
      const w = view();
      await flushPromises();
      expect(w.get('[data-stat="week"] dd').text()).toBe("–");
      expect(w.get('[data-stat="total"] dd').text()).toBe("–");
      expect(w.get('[data-stat="active"] dd').text()).toBe("1");
    });

    it("lists completed campaigns under their own tab", async () => {
      const w = view();
      await flushPromises();
      await button(w, "Abgeschlossen").trigger("click");
      const tiles = w.findAll("[data-campaign-tile]");
      expect(tiles.map((tile) => tile.attributes("data-campaign-tile"))).toEqual([
        "3",
      ]);
      // Without measured time the tile says so honestly.
      expect(tiles[0]!.text()).toContain("0 Min. diese Woche");
      expect(w.find(".campaign-tile__create").exists()).toBe(false);
    });

    it("asks before completing a campaign with open quests from its tile", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, { color: "berry", progress: below(3, 1) }),
        node(2, 1),
        node(3, 1),
        { ...node(4, 1), completed: true },
      ]);
      const w = view();
      await flushPromises();
      // With quests open, "Abschließen" waits in the tile's "…".
      expect(w.find(".campaign-tile__complete").exists()).toBe(false);
      const completeFromMenu = async () => {
        await w.get('[aria-label="Aktionen für Kampagne 1"]').trigger("click");
        await w.get('[role=menuitem][aria-label="Kampagne 1 abschließen"]').trigger("click");
      };
      await completeFromMenu();
      await flushPromises();
      expect(ticks.controller.question.value).toEqual({
        title: "Kampagne 1",
        open: 2,
      });
      expect(updateTodoCompletion).not.toHaveBeenCalled();
      ticks.controller.answerCampaign(false);
      await flushPromises();
      expect(updateTodoCompletion).not.toHaveBeenCalled();

      await completeFromMenu();
      await flushPromises();
      ticks.controller.answerCampaign(true);
      await flushPromises();
      expect(updateTodoCompletion).toHaveBeenCalledWith(1, true);
      expect(ticks.controller.undo.value?.label).toBe(
        "„Kampagne 1“ abgeschlossen",
      );
      await ticks.controller.undoLast();
      await flushPromises();
      expect(updateTodoCompletion).toHaveBeenLastCalledWith(1, false);
    });

    it("never asks when a campaign is reopened", async () => {
      const w = view();
      await flushPromises();
      await button(w, "Abgeschlossen").trigger("click");
      await w.get('[aria-label="Kampagne 3 wieder öffnen"]').trigger("click");
      await flushPromises();
      expect(ticks.controller.question.value).toBeNull();
      expect(updateTodoCompletion).toHaveBeenCalledWith(3, false);
      expect(ticks.controller.undo.value).toBeNull();
    });

    it("creates a campaign from the plus button and the dashed tile", async () => {
      const w = view();
      await flushPromises();
      const plus = w.get(".create-button");
      expect(plus.attributes("aria-label")).toBe("Neue Kampagne");
      expect(w.find(".page-header button").exists()).toBe(false);
      await plus.trigger("click");
      expect(
        w.findComponent({ name: "CreateTodoForm" }).props("campaign"),
      ).toBe(true);
      await button(w, "Abbrechen")?.trigger("click");
      w.findComponent({ name: "CreateTodoForm" }).vm.$emit("cancel");
      await flushPromises();
      await w.get(".campaign-tile__create").trigger("click");
      expect(w.findComponent({ name: "CreateTodoForm" }).props("parent")).toBe(
        null,
      );
    });

    it("says where a new top-level quest stands until it is a campaign", async () => {
      const w = view();
      await flushPromises();
      await w.get(".create-button").trigger("click");
      w.findComponent({ name: "CreateTodoForm" }).vm.$emit("created", {
        ...node(5, null),
        title: "Neu",
      });
      await flushPromises();
      expect(w.get(".status-line").text()).toContain(
        "Sie wird zur Kampagne, sobald sie Unter-Quests",
      );
    });

    it("offers the dashed tile when there is no campaign yet", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        { ...node(5, null), title: "Zahnarzt" },
      ]);
      const w = view();
      await flushPromises();
      expect(w.text()).toContain(
        "Keine aktive Kampagne. Quests ohne Kampagne stehen im Questlog.",
      );
      expect(w.find("[data-campaign-tile]").exists()).toBe(false);
      expect(w.get(".campaign-tile__create").text()).toBe("Neue Kampagne");
    });

    it("opens a campaign with its quests, progress and burnup, and goes back", async () => {
      const w = view();
      await flushPromises();
      await button(w, "Kampagne 1").trigger("click");
      await flushPromises();
      expect(router.currentRoute.value.query).toEqual({ kampagne: "1" });
      expect(w.find("[data-campaign-tile]").exists()).toBe(false);
      expect(w.find(".campaign-stats").exists()).toBe(false);
      expect(w.get("#campaign-detail-title").text()).toBe("Kampagne 1");
      expect(w.text()).toContain("Burnup 1");
      // The detail card is the campaign; the tree starts below it.
      const rows = w.findAll("[data-todo-id]");
      expect(rows.map((row) => row.attributes("data-todo-id"))).toEqual(["2"]);
      expect(rows[0]!.attributes("data-depth")).toBe("0");
      expect(w.findAll("[role=progressbar]")).toHaveLength(1);
      expect(
        w.find('[aria-label="Fortschritt von Kampagne 1"]').exists(),
      ).toBe(true);

      await button(w, "Alle Kampagnen").trigger("click");
      await flushPromises();
      expect(router.currentRoute.value.query).toEqual({});
      expect(w.findAll("[data-campaign-tile]")).toHaveLength(1);
      expect(w.find("[data-todo-id]").exists()).toBe(false);
    });

    it("groups the opened campaign: its Warum, this week, then its progress", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, {
          color: "berry",
          weeklyTargetMinutes: 360,
          why: "Damit die Geschichte endlich fertig wird",
          progress: below(3, 1),
        }),
        node(2, 1),
        node(3, 1),
        { ...node(4, 1), completed: true },
      ]);
      const w = view();
      await flushPromises();
      await button(w, "Kampagne 1").trigger("click");
      await flushPromises();
      const card = w.get(".campaign-detail");
      // Top to bottom: name, Warum, "Diese Woche", "Fortschritt", actions.
      expect(
        card.element.querySelector(".campaign-detail__head + *")?.textContent?.trim(),
      ).toBe("Damit die Geschichte endlich fertig wird");
      const groups = card.findAll(".campaign-detail__group");
      expect(groups.map((group) => group.get("h3").text())).toEqual([
        "Diese Woche",
        "Fortschritt",
      ]);
      const [week, progress] = groups;
      expect(week!.attributes("aria-labelledby")).toBe("campaign-week-title");
      expect(week!.text()).toContain("3 Std. 30 Min. von 6 Std. Kampagnen-Stunden");
      expect(
        week!.get(".campaign-detail__bar > span").attributes("style"),
      ).toContain("width: 58.3");
      expect(week!.get(".campaign-detail__trend-head").text()).toMatch(
        /^letzte 8 Wochen\s*insgesamt 12 Std\. 30 Min\.$/,
      );
      expect(week!.get("svg[role=img]").attributes("aria-label")).toContain(
        "Letzte 8 Wochen:",
      );
      expect(progress!.get(".campaign-detail__count").text()).toBe(
        "1 von 3 Quests · 30 von 90 Min.",
      );
      expect(progress!.find("[role=progressbar]").exists()).toBe(true);
      expect(progress!.get(".burnup-stub").text()).toBe(
        "Burnup 1 beside the bar",
      );
      // Each number once: no second "Verlauf" line or loose total.
      expect(card.text().match(/insgesamt/g)).toHaveLength(1);
      // Quests are open: "Abschließen" waits in the "…".
      expect(
        card.findAll(".campaign-detail__actions button").map((b) => b.text()),
      ).toEqual(["Bearbeiten"]);
    });

    it("leaves out what a campaign does not have: no Warum, no goal bar, no progress", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, { color: "berry" }),
      ]);
      vi.mocked(getQuestHours).mockResolvedValue(
        questHours([
          {
            campaign: { id: 1, title: "Kampagne 1", color: "berry", icon: null },
            minutes: 45,
            weeklyTargetMinutes: null,
            weeks: [0, 0, 0, 0, 0, 0, 0, 45],
            totalMinutes: 45,
          },
        ]),
      );
      const w = view();
      await flushPromises();
      await button(w, "Kampagne 1").trigger("click");
      await flushPromises();
      const card = w.get(".campaign-detail");
      expect(card.find(".campaign-detail__why").exists()).toBe(false);
      expect(card.find(".campaign-detail__bar").exists()).toBe(false);
      expect(card.text()).toContain("45 Min. Kampagnen-Stunden");
      expect(card.findAll(".campaign-detail__group")).toHaveLength(1);
      expect(card.find(".burnup-stub").exists()).toBe(false);
    });

    const withCelebrations = (show: () => void) =>
      mount(CampaignsView, {
        global: {
          plugins: [router],
          provide: { [CELEBRATIONS as symbol]: { show } },
          stubs: {
            GoalBurnup: true,
            PlannerItemEditor: true,
            CreateTodoForm: true,
          },
        },
      });

    it("opens a completed campaign's look back again, without claiming it", async () => {
      const review: CampaignReview = {
        campaign: { id: 1, title: "Kampagne 1", why: null, color: null, icon: null },
        totalMinutes: 90,
        startDate: "2026-11-02",
        endDate: "2026-11-18",
        questsDone: 1,
      };
      vi.mocked(getCampaignReview).mockResolvedValue(review);
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, { completed: true, progress: below(1, 1) }),
        { ...node(2, 1), completed: true },
      ]);
      const show = vi.fn();
      await router.push("/kampagnen?kampagne=1");
      const w = withCelebrations(show);
      await flushPromises();
      await w.get(".campaign-detail [data-look-back-button]").trigger("click");
      await flushPromises();
      expect(getCampaignReview).toHaveBeenCalledWith(1);
      expect(show).toHaveBeenCalledWith({ kind: "campaign", review });
    });

    it("offers no look back while a campaign is open", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, { progress: below(1) }),
        node(2, 1),
      ]);
      const w = withCelebrations(vi.fn());
      await flushPromises();
      await button(w, "Kampagne 1").trigger("click");
      await flushPromises();
      expect(w.find("[data-look-back-button]").exists()).toBe(false);
    });

    it("keeps the campaign's actions on its detail card, completing as its tile does", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, { color: "berry", progress: below(2, 1) }),
        node(2, 1),
        { ...node(3, 1), completed: true },
      ]);
      const w = view();
      await flushPromises();
      await button(w, "Kampagne 1").trigger("click");
      await flushPromises();
      await openMenu(w, "Kampagne 1");
      const trigger = w.get('.campaign-detail [data-menu-trigger="1"]');
      const menu = w.get(`#${trigger.attributes("aria-controls")}`);
      expect(menu.findAll("[role=menuitem]").map((b) => b.text())).toEqual([
        "Kampagne abschließen",
        "Bearbeiten",
        "Stoppuhr starten",
        "Unter-Quest hinzufügen",
        "In Kampagne verschieben …",
        "Löschen",
      ]);
      // A quest is open: no visible pill, the menu entry asks like the ring did.
      expect(w.find(".campaign-detail [data-complete-button]").exists()).toBe(
        false,
      );
      await menu.findAll("[role=menuitem]")[0]!.trigger("click");
      await flushPromises();
      expect(ticks.controller.question.value).toEqual({
        title: "Kampagne 1",
        open: 1,
      });
      ticks.controller.answerCampaign(true);
      await flushPromises();
      expect(updateTodoCompletion).toHaveBeenCalledWith(1, true);
      expect(ticks.controller.undo.value?.label).toBe(
        "„Kampagne 1“ abgeschlossen",
      );
      expect(
        w.get(".campaign-detail [data-edit-button]").attributes("aria-label"),
      ).toBe("Kampagne Kampagne 1 bearbeiten");
    });

    it("shows Abschließen as a pill only when no quest and no daily goal is open", async () => {
      const goal = (reached: boolean) => ({
        habitId: 3,
        habitTitle: "Laufen gehen",
        target: 24,
        completed: reached ? 24 : 9,
        reached,
      });
      const pill = async (habitGoal: ReturnType<typeof goal> | null) => {
        vi.mocked(getTodoHierarchy).mockResolvedValue([
          campaignNode(1, {
            progress: below(1, 1),
            habitGoal,
            periodStart: "2026-11-01",
            periodEnd: "2099-01-20",
          }),
          { ...node(2, 1), completed: true },
        ]);
        const w = view();
        await flushPromises();
        await button(w, "Kampagne 1").trigger("click");
        await flushPromises();
        const found = w.find(".campaign-detail [data-complete-button]");
        const text = found.exists() ? found.text() : null;
        w.unmount();
        await router.push("/kampagnen");
        return text;
      };
      expect(await pill(goal(false))).toBeNull();
      expect(await pill(goal(true))).toBe("Abschließen");
      expect(await pill(null)).toBe("Abschließen");
    });

    it("says so when an opened campaign has no quests yet", async () => {
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        campaignNode(1, { color: "berry" }),
      ]);
      const w = view();
      await flushPromises();
      await button(w, "Kampagne 1").trigger("click");
      await flushPromises();
      expect(w.find("[data-todo-id]").exists()).toBe(false);
      expect(w.text()).toContain(
        "Noch keine Quests. Der Plus-Button legt die erste an.",
      );
    });

    it("still opens campaigns when the quest hours cannot be read", async () => {
      vi.mocked(getQuestHours).mockRejectedValue(new Error("Offline"));
      const w = view();
      await flushPromises();
      expect(w.get("[data-campaign-tile]").text()).not.toContain("diese Woche");
      await button(w, "Kampagne 1").trigger("click");
      await flushPromises();
      expect(w.get("#campaign-detail-title").text()).toBe("Kampagne 1");
    });
  });
});
