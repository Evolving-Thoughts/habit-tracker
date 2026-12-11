import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCelebrationSettings,
  saveCelebrationSettings,
} from "../api/celebrations.api";
import type { CelebrationSettings as Settings } from "../types/celebrations";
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

  it("has only the switches; the work goal lives under Planen und Ziele", async () => {
    const wrapper = await mountSettings();
    expect(wrapper.find('[name^="goal-"]').exists()).toBe(false);
    expect(wrapper.findAll('[role="switch"]')).toHaveLength(3);
  });

  it("saves a switch at once", async () => {
    vi.mocked(saveCelebrationSettings).mockResolvedValue(
      settings({ dayDone: false }),
    );
    const wrapper = await mountSettings();
    await wrapper.get('[data-test="switch-dayDone"]').trigger("click");
    await flushPromises();
    expect(saveCelebrationSettings).toHaveBeenCalledWith({ dayDone: false });
    expect(
      wrapper.get('[data-test="switch-dayDone"]').attributes("aria-checked"),
    ).toBe("false");
    expect(wrapper.get('[role="status"]').text()).toBe("Gespeichert.");
  });
});
