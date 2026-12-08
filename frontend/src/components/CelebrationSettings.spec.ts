import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCelebrationSettings,
  saveCelebrationSettings,
} from "../api/celebrations.api";
import { createHintsStore, HINTS_STORE } from "../composables/useHints";
import type { CelebrationSettings as Settings } from "../types/celebrations";
import type { HintId } from "../types/hints";
import CelebrationSettings from "./CelebrationSettings.vue";

vi.mock("../api/celebrations.api", () => ({
  getCelebrationSettings: vi.fn(),
  saveCelebrationSettings: vi.fn(),
}));
vi.mock("../native/reminder-plugin", () => ({ reminderNative: () => null }));

enableAutoUnmount(afterEach);

const settings = (change: Partial<Settings> = {}): Settings => ({
  dayDone: true,
  workGoalReached: true,
  campaignDone: true,
  workGoalNotification: true,
  workGoals: [{ weekday: "monday", minutes: 240 }],
  suggestedWorkGoals: [],
  ...change,
});

async function mountSettings(stored = settings()) {
  vi.mocked(getCelebrationSettings).mockResolvedValue(stored);
  const wrapper = mount(CelebrationSettings);
  await flushPromises();
  return wrapper;
}

describe("CelebrationSettings", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows a weekday's goal in hours and minutes, the others free", async () => {
    const wrapper = await mountSettings(
      settings({ workGoals: [{ weekday: "monday", minutes: 225 }] }),
    );
    const hours = wrapper.get('[name="goal-monday-hours"]')
      .element as HTMLInputElement;
    const minutes = wrapper.get('[name="goal-monday-minutes"]')
      .element as HTMLInputElement;
    expect([hours.value, minutes.value]).toEqual(["3", "45"]);
    expect(wrapper.find('[name="goal-tuesday-hours"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("frei");
  });

  it("saves a goal to the minute once a field is left", async () => {
    vi.mocked(saveCelebrationSettings).mockResolvedValue(
      settings({ workGoals: [{ weekday: "monday", minutes: 250 }] }),
    );
    const wrapper = await mountSettings();
    const minutes = wrapper.get('[name="goal-monday-minutes"]');
    await minutes.setValue("10");
    await minutes.trigger("change");
    await flushPromises();
    expect(saveCelebrationSettings).toHaveBeenCalledWith({
      workGoals: [{ weekday: "monday", minutes: 250 }],
    });
    expect(wrapper.get('[role="status"]').text()).toBe("Gespeichert.");
  });

  it("keeps a wrong field and says why, without saving", async () => {
    const wrapper = await mountSettings();
    const minutes = wrapper.get('[name="goal-monday-minutes"]');
    await minutes.setValue("75");
    await minutes.trigger("change");
    expect(saveCelebrationSettings).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toContain("0 bis 59 Minuten");
    expect(minutes.attributes("aria-invalid")).toBe("true");
  });

  it("changes a proposal without taking it, then takes it as a whole", async () => {
    vi.mocked(saveCelebrationSettings).mockResolvedValue(settings());
    const wrapper = await mountSettings(
      settings({
        workGoals: null,
        suggestedWorkGoals: [{ weekday: "monday", minutes: 480 }],
      }),
    );
    const hours = wrapper.get('[name="goal-monday-hours"]');
    await hours.setValue("7");
    await hours.trigger("change");
    expect(saveCelebrationSettings).not.toHaveBeenCalled();
    await wrapper.get('[data-test="take-proposal"]').trigger("click");
    expect(saveCelebrationSettings).toHaveBeenCalledWith({
      workGoals: [{ weekday: "monday", minutes: 420 }],
    });
  });

  describe("the hint on the time goal (effort-goal)", () => {
    function hintsStore(acknowledged: HintId[] = []) {
      return createHintsStore({
        getHints: vi.fn(async () => ({ enabled: true, acknowledged })),
        saveHintsEnabled: vi.fn(),
        acknowledgeHint: vi.fn(),
        allowHintAgain: vi.fn(),
      });
    }

    async function mountWithHints(stored: Settings, acknowledged?: HintId[]) {
      vi.mocked(getCelebrationSettings).mockResolvedValue(stored);
      const store = hintsStore(acknowledged);
      await store.load();
      const wrapper = mount(CelebrationSettings, {
        attachTo: document.body,
        global: { provide: { [HINTS_STORE as symbol]: store } },
      });
      await flushPromises();
      return wrapper;
    }

    it("waits until someone sets about a goal, then stands below the list and the button", async () => {
      const wrapper = await mountWithHints(
        settings({
          workGoals: null,
          suggestedWorkGoals: [{ weekday: "monday", minutes: 480 }],
        }),
      );
      expect(wrapper.find("[data-hint]").exists()).toBe(false);

      await wrapper.get('[name="goal-monday-hours"]').trigger("focusin");
      const hint = wrapper.get("[data-hint]");
      expect(hint.attributes("data-hint-id")).toBe("effort-goal");
      expect(hint.text()).toContain("Ein Zeitziel liegt ganz bei dir");
      // Never above what is being set: after the days and "übernehmen".
      const take = wrapper.get('[data-test="take-proposal"]').element;
      expect(
        take.compareDocumentPosition(hint.element) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("comes with a weekday chosen just as well, without a proposal", async () => {
      const wrapper = await mountWithHints(settings({ workGoals: null }));
      await wrapper.get('[name="goal-tuesday"]').trigger("focusin");
      expect(wrapper.get("[data-hint]").attributes("data-hint-id")).toBe(
        "effort-goal",
      );
    });

    it("stays away once understood", async () => {
      const wrapper = await mountWithHints(settings(), ["effort-goal"]);
      await wrapper.get('[name="goal-monday-minutes"]').trigger("focusin");
      expect(wrapper.find("[data-hint]").exists()).toBe(false);
    });
  });
});
