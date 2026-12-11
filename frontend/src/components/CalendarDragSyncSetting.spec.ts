import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCalendarSettings,
  saveCalendarSettings,
} from "../api/calendar.api";
import CalendarDragSyncSetting from "./CalendarDragSyncSetting.vue";

vi.mock("../api/calendar.api", () => ({
  getCalendarSettings: vi.fn(),
  saveCalendarSettings: vi.fn(),
}));
enableAutoUnmount(afterEach);

describe("CalendarDragSyncSetting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCalendarSettings).mockResolvedValue({
      syncDraggedQuests: true,
    });
  });

  it("is on by default and says what it means", async () => {
    const wrapper = mount(CalendarDragSyncSetting);
    await flushPromises();
    expect(wrapper.get('[role="switch"]').attributes("aria-checked")).toBe(
      "true",
    );
    expect(wrapper.text()).toContain("Ins Logbuch gezogene Quests");
    expect(wrapper.text()).toContain(
      "Stehen auch im Google Kalender. Aus: nur im Logbuch",
    );
  });

  it("switches the mirror off and says it was saved", async () => {
    vi.mocked(saveCalendarSettings).mockResolvedValue({
      syncDraggedQuests: false,
    });
    const wrapper = mount(CalendarDragSyncSetting);
    await flushPromises();
    const toggle = wrapper.get('[role="switch"]');
    await toggle.trigger("click");
    await flushPromises();
    expect(saveCalendarSettings).toHaveBeenCalledWith(false);
    expect(toggle.attributes("aria-checked")).toBe("false");
    expect(wrapper.text()).toContain("Gespeichert.");
  });

  it("keeps the switch and names the reason when saving fails", async () => {
    vi.mocked(saveCalendarSettings).mockRejectedValue(
      new Error("Keine Verbindung."),
    );
    const wrapper = mount(CalendarDragSyncSetting);
    await flushPromises();
    await wrapper.get('[role="switch"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="switch"]').attributes("aria-checked")).toBe(
      "true",
    );
    expect(wrapper.get('[role="alert"]').text()).toBe("Keine Verbindung.");
  });
});
