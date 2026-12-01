import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHabit, deleteTodo } from "../api/day-planner.api";
import { getTodoHierarchy } from "../api/todo-hierarchy.api";
import type { HabitResponse } from "../types/habit";
import { aHabit, aHierarchyTodo } from "../test/builders";
import CreateHabitForm from "./CreateHabitForm.vue";
vi.mock("../api/day-planner.api", () => ({
  createHabit: vi.fn(),
  createTodo: vi.fn(),
  deleteTodo: vi.fn(async () => undefined),
}));
vi.mock("../api/categories.api", () => ({
  getCategories: vi.fn(async () => [{ id: 7, name: "Sport" }]),
  createCategory: vi.fn(),
}));
vi.mock("../api/todo-hierarchy.api", () => ({
  getTodoHierarchy: vi.fn(async () => []),
  getDeletionPreview: vi.fn(async () => ({
    confirmationToken: "token",
    todos: [{ id: 3, title: "Lesen", parentId: null, completed: false }],
    timers: [],
  })),
}));
enableAutoUnmount(afterEach);
afterEach(() => vi.useRealTimers());
const response = aHabit();
async function submit(wrapper: ReturnType<typeof mount>) {
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}
describe("CreateHabitForm", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-01T22:30:00Z"));
    vi.mocked(createHabit).mockResolvedValue(response);
  });
  it("starts on any difficulty, Hardcore too, and sends only what differs from the series on Abenteuer", async () => {
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Lesen");
    const toggle = wrapper.get("[data-test='progress-disclosure'] button");
    expect(toggle.text()).toContain("Serie · Abenteuer");
    await toggle.trigger("click");
    const hardcore = wrapper.get<HTMLInputElement>(
      "[data-difficulty='hardcore'] input",
    );
    expect(hardcore.element.disabled).toBe(false);
    expect(wrapper.find("[data-test='new-hardcore']").exists()).toBe(false);
    await wrapper.get("[data-difficulty='relaxed'] input").setValue(true);
    await submit(wrapper);
    expect(createHabit).toHaveBeenLastCalledWith(
      expect.objectContaining({ difficulty: "relaxed" }),
    );
    expect(vi.mocked(createHabit).mock.calls[0]![0]).not.toHaveProperty(
      "progressMode",
    );

    await wrapper.get('input[name="title"]').setValue("Wasser");
    await wrapper.get("[data-mode='none'] input").setValue(true);
    await submit(wrapper);
    expect(createHabit).toHaveBeenLastCalledWith(
      expect.objectContaining({ progressMode: "none" }),
    );
  });
  it("sends a trimmed why", async () => {
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Joggen");
    await wrapper.get('textarea[name="why"]').setValue(" Ausdauer ");
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledWith(
      expect.objectContaining({ why: "Ausdauer" }),
    );
  });
  it("creates a daily habit and leaves an omitted start date to the backend", async () => {
    const wrapper = mount(CreateHabitForm);
    expect(wrapper.text()).toContain("02.10.2026");
    await wrapper.get('input[name="title"]').setValue("  Joggen  ");
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledWith({
      title: "Joggen",
      schedule: {
        type: "interval",
        intervalDays: 1,
        missedOccurrencePolicy: "carry_over",
      },
    });
    expect(wrapper.emitted("created")).toEqual([[]]);
    expect(
      wrapper.get<HTMLInputElement>('input[name="title"]').element.value,
    ).toBe("");
    expect(wrapper.emitted("busy")).toEqual([[true], [false]]);
  });
  it("saves an optional default duration and resets it", async () => {
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Gitarre");
    await wrapper.get('input[name="duration"]').setValue("15");
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledWith(
      expect.objectContaining({ plannedDurationMinutes: 15 }),
    );
    expect(
      wrapper.get<HTMLInputElement>('input[name="duration"]').element.value,
    ).toBe("");
  });
  it.each(["0", "-1", "1.5", "10081"])(
    "rejects invalid default duration %s",
    async (value) => {
      const wrapper = mount(CreateHabitForm);
      await wrapper.get('input[name="title"]').setValue("Gitarre");
      await wrapper.get('input[name="duration"]').setValue(value);
      await submit(wrapper);
      expect(createHabit).not.toHaveBeenCalled();
      expect(wrapper.get('[role="alert"]').text()).toContain("1 bis 10080");
    },
  );
  it("sends an explicit future start date and interval", async () => {
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Joggen");
    await wrapper.get('input[name="startDate"]').setValue("2026-10-10");
    await wrapper.get('input[name="intervalDays"]').setValue("2");
    await wrapper.get('select[name="missedPolicy"]').setValue("skip");
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledWith({
      title: "Joggen",
      startDate: "2026-10-10",
      schedule: {
        type: "interval",
        intervalDays: 2,
        missedOccurrencePolicy: "skip",
      },
    });
  });
  it("creates fixed weekdays ordered Monday to Sunday without interval fields", async () => {
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Gitarre spielen");
    await wrapper.get('select[name="scheduleType"]').setValue("fixed_weekdays");
    await wrapper.get('input[value="thursday"]').setValue(true);
    await wrapper.get('input[value="monday"]').setValue(true);
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledWith({
      title: "Gitarre spielen",
      schedule: {
        type: "fixed_weekdays",
        weekdays: ["monday", "thursday"],
        missedOccurrencePolicy: "carry_over",
      },
    });
  });
  it("creates a weekly target without unsupported policy or weekday fields", async () => {
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Sport");
    await wrapper.get('select[name="scheduleType"]').setValue("fixed_weekdays");
    await wrapper.get('input[value="monday"]').setValue(true);
    await wrapper.get('select[name="scheduleType"]').setValue("weekly_target");
    await wrapper.get('input[name="weeklyTarget"]').setValue("4");
    expect(wrapper.find('select[name="missedPolicy"]').exists()).toBe(false);
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledWith({
      title: "Sport",
      schedule: { type: "weekly_target", weeklyTarget: 4 },
    });
  });
  it.each(["", "   ", "x".repeat(201)])(
    "rejects an invalid title",
    async (title) => {
      const wrapper = mount(CreateHabitForm);
      await wrapper.get('input[name="title"]').setValue(title);
      await submit(wrapper);
      expect(createHabit).not.toHaveBeenCalled();
      expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    },
  );
  it("rejects empty fixed weekdays", async () => {
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Joggen");
    await wrapper.get('select[name="scheduleType"]').setValue("fixed_weekdays");
    await submit(wrapper);
    expect(createHabit).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Bitte wähle mindestens einen Wochentag.",
    );
  });
  it("sends the Wann? it is given: own words, or a time, never both", async () => {
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Vokabeln");
    await wrapper.get("[data-test='when-time']").trigger("click");
    await wrapper.get('input[name="timeOfDay"]').setValue("07:30");
    await wrapper.get("[data-test='when-text']").trigger("click");
    await wrapper.get('input[name="cueText"]').setValue(" nach dem Frühstück ");
    await submit(wrapper);
    const input = vi.mocked(createHabit).mock.calls[0]![0];
    expect(input).toMatchObject({ cueText: "nach dem Frühstück" });
    expect(input).not.toHaveProperty("timeOfDay");
    expect(input).not.toHaveProperty("cueHabitId");
  });
  it("retains the inputs and unlocks the form when the backend fails", async () => {
    vi.mocked(createHabit).mockRejectedValueOnce(
      new Error("Backend nicht erreichbar"),
    );
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Joggen");
    await wrapper.get('input[name="startDate"]').setValue("2026-10-10");
    await submit(wrapper);
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Backend nicht erreichbar",
    );
    expect(
      wrapper.get<HTMLInputElement>('input[name="title"]').element.value,
    ).toBe("Joggen");
    expect(
      wrapper.get<HTMLInputElement>('input[name="startDate"]').element.value,
    ).toBe("10.10.2026");
    expect(
      wrapper.get<HTMLFieldSetElement>("form > fieldset").element.disabled,
    ).toBe(false);
    expect(wrapper.emitted("created")).toBeUndefined();
  });
  it("puts the rhythm right below the title, then category and campaign, then why", async () => {
    const wrapper = mount(CreateHabitForm);
    await flushPromises();
    const order = wrapper
      .findAll("label, legend")
      .map((element) => element.text().trim().split(/\s/)[0]!)
      .filter((text) =>
        [
          "Titel",
          "Rhythmus",
          "Kategorie",
          "Kampagne",
          "Warum",
          "Startdatum",
        ].includes(text),
      );
    expect(order).toEqual([
      "Titel",
      "Rhythmus",
      "Kategorie",
      "Kampagne",
      "Warum",
      "Startdatum",
    ]);
  });
  it("names a campaign, inherits its why and takes its category", async () => {
    vi.mocked(getTodoHierarchy).mockResolvedValue([
      aHierarchyTodo({
        id: 5,
        title: "Marathon",
        why: "Gesund alt werden",
        categoryId: 7,
        color: "pine",
        isCampaign: true,
      }),
    ]);
    const wrapper = mount(CreateHabitForm);
    await flushPromises();
    const campaign = wrapper.get("#habit-campaign");
    await campaign.trigger("focus");
    await campaign.setValue("Mara");
    await campaign.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(wrapper.text()).toContain("Übernommen von „Marathon“");
    await wrapper.get('input[name="title"]').setValue("Laufen");
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: 5, categoryId: 7 }),
    );
    expect(createHabit).toHaveBeenCalledWith(
      expect.not.objectContaining({ why: expect.anything() }),
    );
  });
  it("replaces a quest: creates the daily, then deletes the quest", async () => {
    const wrapper = mount(CreateHabitForm, {
      props: {
        initial: {
          title: "Lesen",
          why: "Ruhe",
          categoryId: null,
          campaignId: null,
        },
        replaces: { id: 3, title: "Lesen" },
      },
    });
    await flushPromises();
    expect(wrapper.text()).toContain("die Quest „Lesen“ wird gelöscht");
    expect(
      wrapper.get<HTMLInputElement>('input[name="title"]').element.value,
    ).toBe("Lesen");
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Lesen", why: "Ruhe" }),
    );
    expect(deleteTodo).toHaveBeenCalledWith(3, "token");
    expect(wrapper.emitted("created")).toEqual([[]]);
  });
  it("keeps the daily and only retries deleting the quest when that failed", async () => {
    vi.mocked(deleteTodo).mockRejectedValueOnce(new Error("Konflikt"));
    const wrapper = mount(CreateHabitForm, {
      props: {
        initial: {
          title: "Lesen",
          why: "",
          categoryId: null,
          campaignId: null,
        },
        replaces: { id: 3, title: "Lesen" },
      },
    });
    await flushPromises();
    await submit(wrapper);
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Das Daily ist angelegt",
    );
    expect(wrapper.emitted("created")).toBeUndefined();
    await submit(wrapper);
    expect(createHabit).toHaveBeenCalledTimes(1);
    expect(deleteTodo).toHaveBeenCalledTimes(2);
    expect(wrapper.emitted("created")).toEqual([[]]);
  });
  it("hands its input over instead of creating, the challenge's start shown but not sent", async () => {
    const submitted = vi.fn(async () => undefined);
    const wrapper = mount(CreateHabitForm, {
      props: { submit: submitted, startDefault: "2026-11-01" },
    });
    const start = wrapper.get<HTMLInputElement>('input[name="startDate"]');
    expect(start.element.value).toBe("01.11.2026");
    expect(wrapper.text()).toContain("Ab 1. November, wenn die Challenge beginnt.");
    await wrapper.get('input[name="title"]').setValue("Sport");
    await submit(wrapper);
    expect(createHabit).not.toHaveBeenCalled();
    expect(submitted).toHaveBeenCalledWith({
      title: "Sport",
      schedule: {
        type: "interval",
        intervalDays: 1,
        missedOccurrencePolicy: "carry_over",
      },
    });
    expect(wrapper.emitted("created")).toEqual([[]]);

    // A date of its own goes along.
    await wrapper.get('input[name="title"]').setValue("Lesen");
    await start.setValue("05.11.2026");
    expect(wrapper.text()).not.toContain("wenn die Challenge beginnt");
    await submit(wrapper);
    expect(submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Lesen", startDate: "2026-11-05" }),
    );
  });
  it("shows a refused hand-over in the form and keeps what was typed", async () => {
    const wrapper = mount(CreateHabitForm, {
      props: {
        submit: async () => {
          throw new Error("Für diesen Monat gibt es schon eine Challenge.");
        },
      },
    });
    await wrapper.get('input[name="title"]').setValue("Sport");
    await submit(wrapper);
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Für diesen Monat gibt es schon eine Challenge.",
    );
    expect(
      wrapper.get<HTMLInputElement>('input[name="title"]').element.value,
    ).toBe("Sport");
    expect(wrapper.emitted("created")).toBeUndefined();
  });
  it("blocks duplicate submissions until creation resolves", async () => {
    let resolve!: (value: HabitResponse) => void;
    vi.mocked(createHabit).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const wrapper = mount(CreateHabitForm);
    await wrapper.get('input[name="title"]').setValue("Joggen");
    await wrapper.get("form").trigger("submit");
    await wrapper.get("form").trigger("submit");
    expect(createHabit).toHaveBeenCalledTimes(1);
    expect(
      wrapper.get<HTMLFieldSetElement>("form > fieldset").element.disabled,
    ).toBe(true);
    resolve(response);
    await flushPromises();
    expect(wrapper.emitted("created")).toEqual([[]]);
  });
});
