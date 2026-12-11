import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Router } from "vue-router";
import type { ReminderNative } from "../native/reminder-plugin";
import { notifyDataChanged } from "./data-sync";
import {
  openablePath,
  REFRESH_DEBOUNCE_MS,
  startNativeReminders,
} from "./native-reminders";

let open: ((path: string) => void) | null = null;
const native: ReminderNative = {
  configure: vi.fn(async () => {}),
  refresh: vi.fn(async () => {}),
  getStatus: vi.fn(),
  requestNotificationPermission: vi.fn(),
  openNotificationSettings: vi.fn(),
  openExactAlarmSettings: vi.fn(),
  onOpen: vi.fn((handler) => {
    open = handler;
    return () => (open = null);
  }),
};
const router = { push: vi.fn(async () => {}) } as unknown as Router;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe("startNativeReminders", () => {
  it("hands the phone the account and asks it once after several changes", () => {
    const stop = startNativeReminders(native, "user-1", router);
    expect(native.configure).toHaveBeenCalledWith("user-1");
    notifyDataChanged();
    notifyDataChanged();
    vi.advanceTimersByTime(REFRESH_DEBOUNCE_MS);
    expect(native.refresh).toHaveBeenCalledOnce();
    stop();
    notifyDataChanged();
    vi.advanceTimersByTime(REFRESH_DEBOUNCE_MS);
    expect(native.refresh).toHaveBeenCalledOnce();
  });

  it("asks the phone at once when the app goes to the background", () => {
    const stop = startNativeReminders(native, "user-1", router);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(native.refresh).toHaveBeenCalledOnce();
    stop();
  });

  it("opens the view a tapped reminder names, and Heute for anything else", () => {
    const stop = startNativeReminders(native, "user-1", router);
    open?.("/fokus");
    expect(router.push).toHaveBeenLastCalledWith("/fokus");
    open?.("/das-beste?tag=2026-12-11");
    expect(router.push).toHaveBeenLastCalledWith("/das-beste?tag=2026-12-11");
    open?.("https://example.invalid");
    expect(router.push).toHaveBeenLastCalledWith("/heute");
    stop();
    expect(open).toBeNull();
  });

  it.each([
    ["/heute", "/heute"],
    ["/fokus", "/fokus"],
    ["/das-beste?tag=2026-12-11", "/das-beste?tag=2026-12-11"],
    ["/das-beste", "/das-beste"],
    ["/unbekannt?tag=2026-12-11", "/heute"],
    ["//example.invalid/heute", "/heute"],
    ["https://example.invalid/das-beste", "/heute"],
    ["das-beste", "/heute"],
    ["", "/heute"],
  ])("opens %j as %j", (path, expected) => {
    expect(openablePath(path)).toBe(expected);
  });
});
