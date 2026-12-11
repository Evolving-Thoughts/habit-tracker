import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ReminderNative,
  ReminderNativeStatus,
} from "../native/reminder-plugin";
import type { NudgeSettings } from "../types/nudges";

let native: ReminderNative;
vi.mock("../native/reminder-plugin", () => ({
  reminderNative: () => native,
}));
vi.mock("../api/nudges.api", () => ({
  getNudgeSettings: vi.fn(),
  saveNudgeSettings: vi.fn(),
}));
import { getNudgeSettings, saveNudgeSettings } from "../api/nudges.api";
import NativeNotificationSettings from "./NativeNotificationSettings.vue";

enableAutoUnmount(afterEach);

const settings = (over: Partial<NudgeSettings> = {}): NudgeSettings => ({
  workHours: [{ weekday: "monday", from: "09:00", to: "17:00" }],
  nudgeHours: null,
  enabled: true,
  firstNudgeShown: false,
  workStartReminder: true,
  ...over,
});

function phone(status: ReminderNativeStatus): ReminderNative {
  return {
    configure: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
    getStatus: vi.fn(async () => status),
    requestNotificationPermission: vi.fn(async () => ({
      notifications: "granted" as const,
      exactAlarms: true,
    })),
    openNotificationSettings: vi.fn(async () => {}),
    openExactAlarmSettings: vi.fn(async () => {}),
    onOpen: vi.fn(() => () => {}),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getNudgeSettings).mockResolvedValue(settings());
});

async function mounted(status: ReminderNativeStatus) {
  native = phone(status);
  const wrapper = mount(NativeNotificationSettings);
  await flushPromises();
  return wrapper;
}

describe("NativeNotificationSettings", () => {
  it("says it is allowed and offers nothing more with exact alarms", async () => {
    const wrapper = await mounted({
      notifications: "granted",
      exactAlarms: true,
    });
    expect(wrapper.find('[data-test="native-granted"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="native-exact"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="native-blocked"]').exists()).toBe(false);
  });

  it("asks Android when it still can", async () => {
    const wrapper = await mounted({
      notifications: "prompt",
      exactAlarms: true,
    });
    await wrapper.get('[data-test="native-allow"]').trigger("click");
    await flushPromises();
    expect(native.requestNotificationPermission).toHaveBeenCalledOnce();
    expect(wrapper.find('[data-test="native-granted"]').exists()).toBe(true);
  });

  it("explains the way through Android's settings once blocked", async () => {
    const wrapper = await mounted({
      notifications: "denied",
      exactAlarms: true,
    });
    const hint = wrapper.get('[data-test="native-blocked"]');
    expect(hint.text()).toContain("„App-Info“ › „Benachrichtigungen“");
    await hint.get("button").trigger("click");
    expect(native.openNotificationSettings).toHaveBeenCalledOnce();
  });

  it("offers „Wecker und Erinnerungen“ when the Soll could come late", async () => {
    const wrapper = await mounted({
      notifications: "granted",
      exactAlarms: false,
    });
    await wrapper.get('[data-test="native-exact"] button').trigger("click");
    expect(native.openExactAlarmSettings).toHaveBeenCalledOnce();
  });

  it("switches the work-start reminder off and asks the phone to plan again", async () => {
    vi.mocked(saveNudgeSettings).mockResolvedValue(
      settings({ workStartReminder: false }),
    );
    const wrapper = await mounted({
      notifications: "granted",
      exactAlarms: true,
    });
    const toggle = wrapper.get('[data-test="work-start-toggle"]');
    expect(toggle.attributes("aria-checked")).toBe("true");
    await toggle.trigger("click");
    await flushPromises();
    expect(saveNudgeSettings).toHaveBeenCalledWith({
      workStartReminder: false,
    });
    expect(toggle.attributes("aria-checked")).toBe("false");
    expect(native.refresh).toHaveBeenCalled();
  });

  it("keeps a failed save on screen", async () => {
    vi.mocked(saveNudgeSettings).mockRejectedValue(new Error("Offline."));
    const wrapper = await mounted({
      notifications: "granted",
      exactAlarms: true,
    });
    await wrapper.get('[data-test="work-start-toggle"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe("Offline.");
  });

  it("points to the work hours when there are none", async () => {
    vi.mocked(getNudgeSettings).mockResolvedValue(settings({ workHours: [] }));
    const wrapper = await mounted({
      notifications: "granted",
      exactAlarms: true,
    });
    const link = wrapper.get('a[href$="abschnitt=arbeitszeit"]');
    expect(link.text()).toContain("Braucht eine Arbeitszeit");
    expect(link.text()).toContain("Planen und Ziele");
  });
});
