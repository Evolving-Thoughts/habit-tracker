import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getWorkPlan, saveWorkPlan } from "../api/celebrations.api";
import { getQuestTarget } from "../api/quest-hours.api";
import { createHintsStore, HINTS_STORE } from "../composables/useHints";
import type { WorkPlan } from "../types/celebrations";
import WorkPlanSetting from "./WorkPlanSetting.vue";

vi.mock("../api/celebrations.api", () => ({
  getWorkPlan: vi.fn(),
  saveWorkPlan: vi.fn(),
}));
vi.mock("../api/quest-hours.api", () => ({ getQuestTarget: vi.fn() }));

enableAutoUnmount(afterEach);

const monday = { weekday: "monday", from: "09:00", to: "17:00" } as const;
const plan = (over: Partial<WorkPlan> = {}): WorkPlan => ({
  workHours: [monday],
  workGoals: [{ weekday: "monday", minutes: 480, custom: false }],
  ...over,
});

async function render(stored = plan(), global = {}) {
  vi.mocked(getWorkPlan).mockResolvedValue(stored);
  const wrapper = mount(WorkPlanSetting, { attachTo: document.body, global });
  await flushPromises();
  return wrapper;
}

describe("WorkPlanSetting", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getQuestTarget).mockResolvedValue({ weeklyTargetMinutes: 1200 });
  });

  it("says the plan against the weekly target of the campaigns", async () => {
    const wrapper = await render();
    expect(wrapper.text()).toContain(
      "Das Ziel ergibt sich aus der Arbeitszeit und lässt sich senken, etwa für Pausen.",
    );
    expect(wrapper.get('[data-test="work-plan-sum"]').text()).toBe(
      "8 Std. geplant, Wochenziel 20 Std.",
    );
  });

  it("copies Monday to the workdays and saves hours and goals together", async () => {
    const wrapper = await render();
    vi.mocked(saveWorkPlan).mockImplementation(async (input) => {
      vi.mocked(getWorkPlan).mockResolvedValue(input);
      return input;
    });
    await wrapper.get('[data-test="copy-monday"]').trigger("click");
    await flushPromises();
    const sent = vi.mocked(saveWorkPlan).mock.calls[0]![0];
    expect(sent.workHours.map((range) => range.weekday)).toEqual([
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
    ]);
    expect(sent.workGoals).toContainEqual({
      weekday: "friday",
      minutes: 480,
      custom: false,
    });
    expect(wrapper.get('[data-test="work-plan-sum"]').text()).toBe(
      "40 Std. geplant, Wochenziel 20 Std.",
    );
    expect(wrapper.get('[role="status"]').text()).toBe("Gespeichert.");
  });

  it("keeps what was typed when saving fails, and saves it on retry", async () => {
    vi.mocked(saveWorkPlan)
      .mockRejectedValueOnce(new Error("Keine Verbindung zum Server."))
      .mockResolvedValueOnce(plan());
    const wrapper = await render();
    await wrapper
      .get('[aria-label="Montag frei machen"]')
      .trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Keine Verbindung zum Server.",
    );
    expect(wrapper.find('[aria-label="Montag frei machen"]').exists()).toBe(false);
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Erneut speichern")!
      .trigger("click");
    await flushPromises();
    expect(saveWorkPlan).toHaveBeenLastCalledWith({ workHours: [], workGoals: [] });
  });

  it("shows the hint on the time goal once someone sets about it, below the rows", async () => {
    const store = createHintsStore({
      getHints: vi.fn(async () => ({ enabled: true, acknowledged: [] })),
      saveHintsEnabled: vi.fn(),
      acknowledgeHint: vi.fn(),
      allowHintAgain: vi.fn(),
    });
    await store.load();
    const wrapper = await render(plan(), {
      provide: { [HINTS_STORE as symbol]: store },
    });
    expect(wrapper.find("[data-hint]").exists()).toBe(false);
    await wrapper.get('input[name$="-goal"]').trigger("focusin");
    const hint = wrapper.get("[data-hint]");
    expect(hint.attributes("data-hint-id")).toBe("effort-goal");
    const copy = wrapper.get('[data-test="copy-monday"]').element;
    expect(
      copy.compareDocumentPosition(hint.element) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
