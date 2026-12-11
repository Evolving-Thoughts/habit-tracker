import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getNudgeSettings, saveNudgeSettings } from "../api/nudges.api";
import type { NudgeSettings as Settings } from "../types/nudges";
import NudgeSettings from "./NudgeSettings.vue";

vi.mock("../api/nudges.api", () => ({
  getNudgeSettings: vi.fn(),
  saveNudgeSettings: vi.fn(),
}));
enableAutoUnmount(afterEach);

const monday = { weekday: "monday", from: "09:00", to: "17:00" } as const;
const settings = (over: Partial<Settings> = {}): Settings => ({
  workHours: [],
  nudgeHours: null,
  enabled: true,
  firstNudgeShown: false,
  workStartReminder: true,
  ...over,
});

async function render() {
  const wrapper = mount(NudgeSettings);
  await flushPromises();
  return wrapper;
}

const day = (wrapper: Awaited<ReturnType<typeof render>>, name: string) =>
  wrapper.get(`[data-test="day-${name}"]`);

describe("NudgeSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getNudgeSettings).mockResolvedValue(settings());
  });

  it("has seven free days and no switch before any hours exist", async () => {
    const wrapper = await render();
    expect(wrapper.text()).toContain(
      "Sobald du Zeiten einträgst, sind die Erinnerungen an.",
    );
    expect(wrapper.find('[role="switch"]').exists()).toBe(false);
    expect(wrapper.findAll('[data-test^="day-"]')).toHaveLength(7);
    expect(wrapper.find('[aria-label="Montag frei machen"]').exists()).toBe(
      false,
    );
  });

  it("shows the Arbeitszeit while it has no hours of its own, without „übernehmen“", async () => {
    vi.mocked(getNudgeSettings).mockResolvedValue(
      settings({ workHours: [monday] }),
    );
    const wrapper = await render();
    const from = day(wrapper, "monday").get('input[aria-label="Montag von"]');
    expect((from.element as HTMLInputElement).value).toBe("09:00");
    expect(wrapper.find('[data-test="take-work-hours"]').exists()).toBe(false);
    expect(wrapper.get('[role="switch"]').attributes("aria-checked")).toBe(
      "true",
    );
  });

  it("stores its own hours once a day is freed, and takes the Arbeitszeit back", async () => {
    vi.mocked(getNudgeSettings).mockResolvedValue(
      settings({ workHours: [monday] }),
    );
    vi.mocked(saveNudgeSettings)
      .mockResolvedValueOnce(settings({ workHours: [monday], nudgeHours: [] }))
      .mockResolvedValueOnce(settings({ workHours: [monday] }));
    const wrapper = await render();
    await wrapper.get('[aria-label="Montag frei machen"]').trigger("click");
    await flushPromises();
    expect(saveNudgeSettings).toHaveBeenCalledWith({ nudgeHours: [] });

    await wrapper.get('[data-test="take-work-hours"]').trigger("click");
    await flushPromises();
    expect(saveNudgeSettings).toHaveBeenLastCalledWith({ nudgeHours: null });
    const from = day(wrapper, "monday").get('input[aria-label="Montag von"]');
    expect((from.element as HTMLInputElement).value).toBe("09:00");
  });

  it("says „Erinnerungen an 1 Tag“ in its group's summary", async () => {
    const { provideSettingSummaries } = await import(
      "../composables/useSettingSummary"
    );
    vi.mocked(getNudgeSettings).mockResolvedValue(
      settings({ nudgeHours: [monday] }),
    );
    let partOf: ((part: "nudges") => string | null) | undefined;
    const { defineComponent, h } = await import("vue");
    const Host = defineComponent({
      setup() {
        partOf = provideSettingSummaries().partOf;
        return () => h(NudgeSettings);
      },
    });
    mount(Host);
    await flushPromises();
    expect(partOf!("nudges")).toBe("Erinnerungen an 1 Tag");
  });
});
