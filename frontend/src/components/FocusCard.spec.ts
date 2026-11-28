import { PLANNER_HABIT_FIELDS, PLANNER_TODO_FIELDS } from "../types/fixtures";
import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createTimerController, timerKey } from "../composables/useTimer";
import type {
  DayPlannerHabitItem,
  DayPlannerItem,
  DayPlannerTodoItem,
} from "../types/day-planner";
import type { MenuEntry } from "../utils/row-actions";
import FocusCard from "./FocusCard.vue";

enableAutoUnmount(afterEach);

function makeTodo(over: Partial<DayPlannerTodoItem> = {}): DayPlannerTodoItem {
  return {
    ...PLANNER_TODO_FIELDS,
    type: "todo",
    todoId: 1,
    title: "NestJS lernen",
    status: "pending",
    scheduledDate: "2026-10-02",
    completedAt: null,
    plannedDurationMinutes: 30,
    isOverdue: false,
    timerEligible: true,
    ...over,
  };
}

function makeHabit(over: Partial<DayPlannerHabitItem> = {}): DayPlannerHabitItem {
  return {
    ...PLANNER_HABIT_FIELDS,
    type: "habit",
    plannedDurationMinutes: null,
    occurrenceId: 20,
    habitId: 10,
    title: "Joggen",
    status: "pending",
    scheduledDate: "2026-10-02",
    moveUntil: null,
    scheduleType: "interval",
    isOverdue: false,
    timerEligible: true,
    ...over,
  };
}

const MENU: MenuEntry[] = [
  { id: "edit", label: "Bearbeiten", icon: "edit", run: () => {} },
];

function mountCard(
  item: DayPlannerItem,
  props: Partial<{
    timeRange: string | null;
    busy: boolean;
    menu: MenuEntry[];
    challengeLine: string | null;
  }> = {},
) {
  const controller = createTimerController();
  const wrapper = mount(FocusCard, {
    props: {
      item,
      timeRange: null,
      busy: false,
      menu: MENU,
      challengeLine: null,
      ...props,
    },
    global: { provide: { [timerKey as symbol]: controller } },
  });
  return { wrapper, controller };
}

describe("FocusCard", () => {
  it("leads with the stopwatch: Starten, then Erledigt, the Fokus-Modus and the menu", async () => {
    const { wrapper, controller } = mountCard(makeHabit());
    const actions = wrapper.get(".focus__actions");
    expect(
      actions
        .findAll("button, a")
        .map((control) => control.attributes("aria-label")),
    ).toEqual([
      "Stoppuhr für Joggen starten",
      "Joggen erledigen",
      "Fokus-Modus",
      "Aktionen für Joggen",
    ]);
    // The stopwatch is the primary button and says its step; Erledigt a tinted pill with its word.
    const play = actions.get('[aria-label="Stoppuhr für Joggen starten"]');
    expect(play.classes()).toContain("item-play");
    expect(play.text()).toBe("Starten");
    const done = actions.get('[aria-label="Joggen erledigen"]');
    expect(done.classes()).toEqual(expect.arrayContaining(["btn", "focus__done"]));
    expect(done.classes()).not.toContain("btn--primary");
    expect(done.text()).toBe("Erledigt");
    expect(done.find("svg").exists()).toBe(true);
    // The Fokus-Modus is an icon link with its name as tooltip.
    const mode = actions.get('a[aria-label="Fokus-Modus"]');
    expect(mode.attributes("title")).toBe("Fokus-Modus");
    expect(mode.attributes("href")).toBe("#/fokus");
    expect(mode.text()).toBe("");
    // No grip: the whole card drags.
    expect(wrapper.find(".sort-handle").exists()).toBe(false);
    expect(wrapper.classes()).toEqual(
      expect.arrayContaining(["focus", "card-target", "card-drag"]),
    );
    await done.trigger("click");
    expect(wrapper.emitted("toggle")).toHaveLength(1);
    controller.dispose();
  });

  it("names an appointment's time range and leaves out the Fokus-Modus", () => {
    const { wrapper, controller } = mountCard(makeTodo({ timeOfDay: "10:00" }), {
      timeRange: "10:00–10:45",
    });
    expect(wrapper.get(".focus__slot").text()).toBe("10:00–10:45");
    expect(wrapper.find('a[aria-label="Fokus-Modus"]').exists()).toBe(false);
    expect(wrapper.get(".focus__meta").text()).toContain("Termin");
    controller.dispose();
  });

  it("opens the editor from its title and from a tap anywhere but its controls", async () => {
    const { wrapper, controller } = mountCard(makeTodo());
    const title = wrapper.get('h2[aria-label="NestJS lernen"] button');
    expect(title.attributes("aria-label")).toBe("NestJS lernen bearbeiten");
    await title.trigger("click");
    expect(wrapper.emitted("edit")).toHaveLength(1);
    await wrapper.get(".focus__meta").trigger("click");
    expect(wrapper.emitted("edit")).toHaveLength(2);
    await wrapper.get(".focus__done").trigger("click");
    expect(wrapper.emitted("edit")).toHaveLength(2);
    controller.dispose();
  });

  it("waits while a write runs", async () => {
    const { wrapper, controller } = mountCard(makeTodo(), { busy: true });
    for (const button of wrapper.findAll("button"))
      expect(button.element.disabled).toBe(true);
    await wrapper.get(".focus__meta").trigger("click");
    expect(wrapper.emitted("edit")).toBeUndefined();
    controller.dispose();
  });

  it("says its Warum as a sentence and its facts in the meta line: Daily first, the goal last", () => {
    const { wrapper, controller } = mountCard(
      makeHabit({
        why: "Halbmarathon im März",
        categoryName: "Sport",
        campaign: { id: 40, title: "Laufen", color: "plum", icon: null },
        goal: {
          title: "20 Läufe",
          completed: 12,
          target: 20,
          periodEnd: "2026-12-31",
        },
      }),
      { challengeLine: "Monats-Challenge · Tag 2 · noch 4" },
    );
    expect(wrapper.get(".focus__why").text()).toBe("Halbmarathon im März");
    const meta = wrapper.get(".focus__meta");
    expect(meta.findAll(":scope > *").map((part) => part.text())).toEqual([
      "Daily",
      expect.stringContaining("Tag 2"),
      "Sport",
      expect.stringContaining("Laufen"),
      "20 Läufe: 12 von 20 bis 31.12.2026",
    ]);
    // The campaign's colour frames the card.
    expect(wrapper.classes()).toContain("focus--campaign");
    expect(wrapper.attributes("style")).toContain(
      "--campaign-mark: var(--color-mark-plum)",
    );
    controller.dispose();
  });

  it("says in words when its stopwatch runs", () => {
    const controller = createTimerController();
    controller.timer.value = {
      id: "t",
      kind: "todo",
      targetId: 1,
      title: "NestJS lernen",
      state: "paused",
      elapsedMilliseconds: 1000,
      targetMinutes: null,
      targetReachedAt: null,
    };
    const wrapper = mount(FocusCard, {
      props: {
        item: makeTodo(),
        timeRange: null,
        busy: false,
        menu: [],
        challengeLine: null,
      },
      global: { provide: { [timerKey as symbol]: controller } },
    });
    expect(wrapper.get(".focus__meta > :first-child").text()).toBe("pausiert");
    // Without entries there is no menu button.
    expect(wrapper.find('[aria-haspopup="menu"]').exists()).toBe(false);
    controller.dispose();
  });
});
