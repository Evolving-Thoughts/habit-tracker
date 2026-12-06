import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ReminderNative,
  ReminderNativeStatus,
} from "../native/reminder-plugin";

let native: ReminderNative | null = null;
vi.mock("../native/reminder-plugin", () => ({
  reminderNative: () => native,
}));
import NotificationAsk, { ASKED_KEY } from "./NotificationAsk.vue";

enableAutoUnmount(afterEach);

function phone(
  notifications: ReminderNativeStatus["notifications"],
): ReminderNative {
  const status = { notifications, exactAlarms: true };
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

const card = (wrapper: ReturnType<typeof mount>) =>
  wrapper.find('[data-test="notification-ask"]');

beforeEach(() => {
  localStorage.clear();
  native = null;
});

describe("NotificationAsk", () => {
  it("asks once on a phone that can still ask, then hands over to Android", async () => {
    native = phone("prompt");
    const wrapper = mount(NotificationAsk);
    await flushPromises();
    expect(card(wrapper).text()).toContain("Darf die App dich erinnern?");

    await wrapper.get("button").trigger("click");
    await flushPromises();
    expect(native.requestNotificationPermission).toHaveBeenCalledOnce();
    expect(card(wrapper).exists()).toBe(false);
    expect(localStorage.getItem(ASKED_KEY)).toBe("1");
  });

  it("respects „Nicht jetzt“ and does not ask again", async () => {
    native = phone("prompt");
    const wrapper = mount(NotificationAsk);
    await flushPromises();
    await wrapper.findAll("button")[1]!.trigger("click");
    expect(card(wrapper).exists()).toBe(false);
    expect(native.requestNotificationPermission).not.toHaveBeenCalled();

    const again = mount(NotificationAsk);
    await flushPromises();
    expect(card(again).exists()).toBe(false);
  });

  it.each(["granted", "denied"] as const)(
    "stays away when notifications are %s",
    async (notifications) => {
      native = phone(notifications);
      const wrapper = mount(NotificationAsk);
      await flushPromises();
      expect(card(wrapper).exists()).toBe(false);
    },
  );

  it("shows nothing in a browser", async () => {
    const wrapper = mount(NotificationAsk);
    await flushPromises();
    expect(card(wrapper).exists()).toBe(false);
  });
});
