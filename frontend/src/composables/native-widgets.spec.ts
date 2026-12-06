import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Router } from "vue-router";
import { getToday } from "../api/day-planner.api";
import { getCurrentTimer } from "../api/timers.api";
import type { WidgetNative, WidgetPlace } from "../native/widget-plugin";
import type { WidgetCopy } from "../utils/widget-copy";
import { aDayPlanner, aPlannerTodo } from "../test/builders";
import { notifyDataChanged } from "./data-sync";
import { WIDGET_DEBOUNCE_MS, startNativeWidgets } from "./native-widgets";

vi.mock("../api/day-planner.api", () => ({ getToday: vi.fn() }));
vi.mock("../api/timers.api", () => ({ getCurrentTimer: vi.fn() }));

let open: ((place: WidgetPlace) => void) | null = null;
const native = {
  configure: vi.fn(async (_account: string | null) => {}),
  update: vi.fn(async (_copy: WidgetCopy) => {}),
  onOpen: vi.fn((handler: (place: WidgetPlace) => void) => {
    open = handler;
    return () => (open = null);
  }),
} satisfies WidgetNative;
const router = { push: vi.fn(async () => {}) } as unknown as Router;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-02T06:00:00Z"));
  vi.clearAllMocks();
  vi.mocked(getToday).mockResolvedValue(
    aDayPlanner({ items: [aPlannerTodo({ todoId: 4, title: "Steuer" })] }),
  );
  vi.mocked(getCurrentTimer).mockResolvedValue({
    serverNow: "2026-10-02T06:00:00Z",
    timer: null,
  });
});
afterEach(() => vi.useRealTimers());

describe("startNativeWidgets", () => {
  it("hands the phone the account, then the copy of Heute", async () => {
    const stop = startNativeWidgets(native, "user-1", router);
    await flushPromises();
    expect(native.configure).toHaveBeenCalledWith("user-1");
    expect(native.update).toHaveBeenCalledWith({
      account: "user-1",
      date: "2026-10-02",
      takenAt: Date.parse("2026-10-02T06:00:00Z"),
      rows: [{ key: "quest:4", title: "Steuer", time: null, done: false }],
      stopwatch: null,
    });
    stop();
  });

  it("reads the day once after several changes, and not after stopping", async () => {
    const stop = startNativeWidgets(native, "user-1", router);
    await flushPromises();
    vi.mocked(getToday).mockClear();
    notifyDataChanged();
    notifyDataChanged();
    vi.advanceTimersByTime(WIDGET_DEBOUNCE_MS);
    await flushPromises();
    expect(getToday).toHaveBeenCalledOnce();
    expect(native.update).toHaveBeenCalledTimes(2);
    stop();
    notifyDataChanged();
    vi.advanceTimersByTime(WIDGET_DEBOUNCE_MS);
    await flushPromises();
    expect(getToday).toHaveBeenCalledOnce();
  });

  it("hands the copy over at once when the app goes to the background", async () => {
    const stop = startNativeWidgets(native, "user-1", router);
    await flushPromises();
    native.update.mockClear();
    vi.mocked(getToday).mockReturnValue(new Promise(() => {}));
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(native.update).toHaveBeenCalledOnce();
    stop();
  });

  it("keeps the last copy when the server cannot be reached", async () => {
    vi.mocked(getToday).mockRejectedValue(new TypeError("offline"));
    const stop = startNativeWidgets(native, "user-1", router);
    await flushPromises();
    expect(native.update).not.toHaveBeenCalled();
    stop();
  });

  it("hands over only the latest read", async () => {
    const stop = startNativeWidgets(native, "user-1", router);
    await flushPromises();
    native.update.mockClear();
    let answerOld!: (value: ReturnType<typeof aDayPlanner>) => void;
    vi.mocked(getToday)
      .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
      .mockResolvedValueOnce(aDayPlanner({ items: [] }));
    notifyDataChanged();
    vi.advanceTimersByTime(WIDGET_DEBOUNCE_MS);
    notifyDataChanged();
    vi.advanceTimersByTime(WIDGET_DEBOUNCE_MS);
    await flushPromises();
    answerOld(aDayPlanner({ items: [aPlannerTodo()] }));
    await flushPromises();
    expect(native.update).toHaveBeenCalledOnce();
    expect(native.update.mock.calls[0]![0].rows).toEqual([]);
    stop();
  });

  it("opens the place a widget or shortcut names", () => {
    const stop = startNativeWidgets(native, "user-1", router);
    open?.("neue-quest");
    expect(router.push).toHaveBeenLastCalledWith({
      path: "/heute",
      query: { neu: "quest" },
    });
    open?.("fokus");
    expect(router.push).toHaveBeenLastCalledWith("/fokus");
    stop();
    expect(open).toBeNull();
  });
});
