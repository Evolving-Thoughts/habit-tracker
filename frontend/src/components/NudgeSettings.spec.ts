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

describe("NudgeSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getNudgeSettings).mockResolvedValue(settings());
  });

  it("explains it and has no switch before work hours exist", async () => {
    const wrapper = await render();
    expect(wrapper.text()).toContain(
      "Sobald du Arbeitszeiten einträgst, sind die Erinnerungen an.",
    );
    expect(wrapper.text()).toContain(
      "Das klappt auf dem Android-Handy, wenn dort die Fokus-Sperre eingerichtet ist, und zählt nur Apps, keine Websites.",
    );
    expect(wrapper.find('[role="switch"]').exists()).toBe(false);
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(7);
    expect(wrapper.findAll('input[name$="-from"]')).toHaveLength(0);
  });

  it("adds a weekday with 09:00–17:00 and shows its range", async () => {
    vi.mocked(saveNudgeSettings).mockResolvedValue(
      settings({ workHours: [monday] }),
    );
    const wrapper = await render();
    await wrapper.get('input[name="workday-monday"]').setValue(true);
    await flushPromises();
    expect(saveNudgeSettings).toHaveBeenCalledWith({ workHours: [monday] });
    expect(
      (
        wrapper.get('input[name="workday-monday-from"]')
          .element as HTMLInputElement
      ).value,
    ).toBe("09:00");
    expect(wrapper.get('[role="switch"]').attributes("aria-checked")).toBe(
      "true",
    );
    expect(wrapper.text()).toContain("Gespeichert.");
  });

  it("gives a new day the hours of the day before it", async () => {
    const early = { weekday: "monday", from: "08:00", to: "12:00" } as const;
    vi.mocked(getNudgeSettings).mockResolvedValue(
      settings({ workHours: [early] }),
    );
    vi.mocked(saveNudgeSettings).mockResolvedValue(settings());
    const wrapper = await render();
    await wrapper.get('input[name="workday-wednesday"]').setValue(true);
    expect(saveNudgeSettings).toHaveBeenCalledWith({
      workHours: [early, { ...early, weekday: "wednesday" }],
    });
  });

  it("saves a changed time and refuses an end before the start", async () => {
    vi.mocked(getNudgeSettings).mockResolvedValue(
      settings({ workHours: [monday] }),
    );
    vi.mocked(saveNudgeSettings).mockResolvedValue(
      settings({ workHours: [{ ...monday, to: "18:30" }] }),
    );
    const wrapper = await render();
    const to = wrapper.get('input[name="workday-monday-to"]');
    await to.setValue("18:30");
    await to.trigger("change");
    await flushPromises();
    expect(saveNudgeSettings).toHaveBeenCalledWith({
      workHours: [{ ...monday, to: "18:30" }],
    });

    vi.mocked(saveNudgeSettings).mockClear();
    await to.setValue("08:00");
    await to.trigger("change");
    expect(saveNudgeSettings).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Das Ende liegt vor dem Beginn.");
    expect(to.attributes("aria-invalid")).toBe("true");
  });

  it("removes a weekday and switches the nudges off", async () => {
    vi.mocked(getNudgeSettings).mockResolvedValue(
      settings({ workHours: [monday] }),
    );
    vi.mocked(saveNudgeSettings).mockResolvedValue(
      settings({ workHours: [monday], enabled: false }),
    );
    const wrapper = await render();
    await wrapper.get('[role="switch"]').trigger("click");
    await flushPromises();
    expect(saveNudgeSettings).toHaveBeenCalledWith({ enabled: false });
    expect(wrapper.get('[role="switch"]').attributes("aria-checked")).toBe(
      "false",
    );

    await wrapper.get('input[name="workday-monday"]').setValue(false);
    expect(saveNudgeSettings).toHaveBeenLastCalledWith({ workHours: [] });
  });
});
