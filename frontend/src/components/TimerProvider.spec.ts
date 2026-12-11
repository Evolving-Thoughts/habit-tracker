import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TimerProvider from "./TimerProvider.vue";
import {
  getCurrentTimer,
  timerAction,
  changeTimerTarget,
  type TimerResponse,
} from "../api/timers.api";
import { updateTodoCompletion } from "../api/day-planner.api";
import { getFocusBlock } from "../api/focus-block.api";
import { getTodoHierarchy } from "../api/todo-hierarchy.api";
import { getQuestHours } from "../api/quest-hours.api";
import { getWeekReview } from "../api/week-review.api";
import { getMonthChallenges } from "../api/month-challenges.api";
import { resetActionSounds } from "../composables/action-sounds";
import { updateSoundEffects } from "../composables/useSoundEffects";
import type { FocusBlockState } from "../types/focus-block";
import type { QuestHoursResponse } from "../types/quest-hours";
import { provideTestTicks } from "../test/ticks";
import { reportConnection } from "../composables/connection";
vi.mock("../api/timers.api", () => ({
  getCurrentTimer: vi.fn(),
  startTimer: vi.fn(),
  timerAction: vi.fn(),
  changeTimerTarget: vi.fn(),
}));
vi.mock("../api/day-planner.api", () => ({
  updateTodoCompletion: vi.fn(),
  updateOccurrenceStatus: vi.fn(),
}));
vi.mock("../api/focus-block.api", () => ({
  getFocusBlock: vi.fn(),
  saveFocusSettings: vi.fn(),
  addFocusEntry: vi.fn(),
  removeFocusEntry: vi.fn(),
  startFocusBlock: vi.fn(),
  endFocusBlock: vi.fn(),
}));
vi.mock("../api/quest-hours.api", () => ({ getQuestHours: vi.fn() }));
vi.mock("../api/todo-hierarchy.api", () => ({ getTodoHierarchy: vi.fn() }));
vi.mock("../api/week-review.api", () => ({ getWeekReview: vi.fn() }));
vi.mock("../api/month-challenges.api", () => ({ getMonthChallenges: vi.fn() }));
const ticks = provideTestTicks();
enableAutoUnmount(afterEach);
const response = (
  state: "running" | "paused" = "running",
  elapsedMilliseconds = 65_000,
  targetMinutes: number | null = 2,
): TimerResponse => ({
  serverNow: "2026-10-03T10:00:00Z",
  timer: {
    id: "a",
    kind: "todo",
    targetId: 1,
    title: "Schreiben",
    state,
    elapsedMilliseconds,
    targetMinutes,
    targetReachedAt: null,
    runningSince: null,
    runningLogId: null,
  },
});
const none: TimerResponse = { serverNow: response().serverNow, timer: null };
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(performance, "now").mockReturnValue(1000);
  vi.mocked(getCurrentTimer).mockResolvedValue(response());
  vi.mocked(timerAction).mockResolvedValue(response("paused"));
  vi.mocked(changeTimerTarget).mockResolvedValue(response("paused"));
});
afterEach(() => vi.restoreAllMocks());
describe("global Timer bar", () => {
  it("leaves the connection error to the app's notice while offline", async () => {
    const w = mount(TimerProvider);
    await flushPromises();
    vi.mocked(getCurrentTimer).mockRejectedValue(new TypeError("Failed to fetch"));
    reportConnection(false);
    window.dispatchEvent(new Event("focus"));
    await flushPromises();
    expect(w.find(".timer-bar__error").exists()).toBe(false);
    reportConnection(true);
    window.dispatchEvent(new Event("focus"));
    await flushPromises();
    expect(w.find(".timer-bar__error").exists()).toBe(true);
    vi.mocked(getCurrentTimer).mockReset();
  });
  it("shows the time worked against the target and leaves when paused", async () => {
    const w = mount(TimerProvider);
    await flushPromises();
    expect(w.get('[aria-label="Gearbeitete Zeit"]').text()).toBe("01:05");
    expect(w.get(".timer-bar__target").text()).toBe("von 2 Min.");
    expect(w.text()).toContain("Stoppuhr läuft");
    await w.get('button[aria-label="Stoppuhr pausieren"]').trigger("click");
    await flushPromises();
    // A paused stopwatch waits at its quest, not on every page.
    expect(timerAction).toHaveBeenLastCalledWith("a", "pause");
    expect(w.find("aside").exists()).toBe(false);
  });
  it("shows no bar for a paused stopwatch", async () => {
    vi.mocked(getCurrentTimer).mockResolvedValueOnce(response("paused"));
    const w = mount(TimerProvider);
    await flushPromises();
    expect(w.find("aside").exists()).toBe(false);
  });
  it("ends without asking", async () => {
    const w = mount(TimerProvider);
    await flushPromises();
    vi.mocked(timerAction).mockResolvedValue(none);
    await w.get('button[aria-label="Stoppuhr beenden"]').trigger("click");
    await flushPromises();
    // The work is logged either way, so ending needs no confirmation.
    expect(timerAction).toHaveBeenLastCalledWith("a", "stop");
    expect(w.find("aside").exists()).toBe(false);
  });
  it("opens the Fokus-Modus from a tap on the bar, but not from its buttons", async () => {
    window.location.hash = "#/heute";
    const w = mount(TimerProvider);
    await flushPromises();
    expect(w.get("a.timer-bar__text").attributes("href")).toBe("#/fokus");
    vi.mocked(timerAction).mockResolvedValue(response("running"));
    await w.get('button[aria-label="Stoppuhr pausieren"]').trigger("click");
    await flushPromises();
    expect(window.location.hash).toBe("#/heute");
    await w.get('[aria-label="Gearbeitete Zeit"]').trigger("click");
    expect(window.location.hash).toBe("#/fokus");
    window.location.hash = "";
  });
  it("shows no target for a quest without planned minutes", async () => {
    vi.mocked(getCurrentTimer).mockResolvedValue(
      response("running", 5_000, null),
    );
    const w = mount(TimerProvider);
    await flushPromises();
    expect(w.find(".timer-bar__target").exists()).toBe(false);
    expect(w.text()).not.toContain("Soll erreicht");
  });
  it("says when the target is reached and keeps counting", async () => {
    vi.mocked(getCurrentTimer).mockResolvedValue(response("running", 119_000));
    const w = mount(TimerProvider);
    await flushPromises();
    expect(w.find(".timer-bar__hint").exists()).toBe(false);
    vi.mocked(performance.now).mockReturnValue(4000);
    await vi.waitFor(() => expect(w.text()).toContain("Soll erreicht"), {
      timeout: 2000,
    });
    expect(w.get('[role="status"]').text()).toContain(
      "Die Stoppuhr läuft weiter",
    );
    expect(w.get('[aria-label="Gearbeitete Zeit"]').text()).toBe("02:02");
    expect(updateTodoCompletion).not.toHaveBeenCalled();
  });
  it("announces a reached Soll once on every view, also as a system notification", async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const postMessage = vi.fn();
    vi.stubGlobal("Notification", { permission: "granted" });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: () =>
          Promise.resolve({
            getNotifications: () => Promise.resolve([]),
            showNotification,
            active: { postMessage },
          }),
      },
    });
    vi.mocked(getCurrentTimer).mockResolvedValue(response("running", 119_000));
    // Without the bar, as in the Fokus-Modus.
    const w = mount(TimerProvider, { props: { hideBar: true } });
    await flushPromises();
    expect(w.find(".notice-toast__body").exists()).toBe(false);
    vi.mocked(performance.now).mockReturnValue(4000);
    await vi.waitFor(
      () =>
        expect(w.get(".notice-toast__body").text()).toContain(
          "Soll erreicht: Schreiben · 2 Min. Die Stoppuhr läuft weiter.",
        ),
      { timeout: 2000 },
    );
    await flushPromises();
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(showNotification).toHaveBeenCalledWith(
      "Soll erreicht",
      expect.objectContaining({ tag: "habit-timer-a" }),
    );
    expect(postMessage).toHaveBeenCalledWith({
      type: "timer-notified",
      timerId: "a",
    });
    await w.get(".notice-toast__body button").trigger("click");
    expect(w.find(".notice-toast__body").exists()).toBe(false);
    // The next answers about the same stopwatch announce nothing again.
    vi.mocked(performance.now).mockReturnValue(9000);
    await flushPromises();
    expect(showNotification).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });
  it("announces nothing for a stopwatch that was past its Soll when it appeared", async () => {
    vi.mocked(getCurrentTimer).mockResolvedValue(response("running", 180_000));
    const w = mount(TimerProvider);
    await flushPromises();
    vi.mocked(performance.now).mockReturnValue(4000);
    await flushPromises();
    expect(w.text()).toContain("Soll erreicht");
    expect(w.find(".notice-toast__body").exists()).toBe(false);
  });
  it("validates and saves a new target, also while running", async () => {
    const w = mount(TimerProvider);
    await flushPromises();
    await w.get('button[aria-label="Soll ändern"]').trigger("click");
    await flushPromises();
    expect(
      w.get<HTMLInputElement>('input[name="timerMinutes"]').element.value,
    ).toBe("2");
    await w.get('input[name="timerMinutes"]').setValue("0");
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(changeTimerTarget).not.toHaveBeenCalled();
    expect(w.get('[role="alert"]').text()).toContain("1 bis 10080");
    await w.get('input[name="timerMinutes"]').setValue("3");
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(changeTimerTarget).toHaveBeenCalledWith("a", 3);
    expect(w.find("dialog").exists()).toBe(false);
  });
  it("completes the quest from the bar at any time", async () => {
    const w = mount(TimerProvider);
    await flushPromises();
    vi.mocked(getCurrentTimer).mockResolvedValue(none);
    await w.get('button[aria-label="Schreiben erledigen"]').trigger("click");
    await flushPromises();
    expect(updateTodoCompletion).toHaveBeenCalledWith(1, true);
    expect(w.find("aside").exists()).toBe(false);
    expect(ticks.controller.undo.value?.label).toBe("„Schreiben“ erledigt");
  });
  it("ticks from the bar as a ring does: a campaign asks first", async () => {
    vi.mocked(getTodoHierarchy).mockResolvedValue([
      { id: 1, parentId: null, progress: { todoCount: 2, doneCount: 1 } },
    ] as never);
    const w = mount(TimerProvider);
    await flushPromises();
    await w.get('button[aria-label="Schreiben erledigen"]').trigger("click");
    await flushPromises();
    expect(ticks.controller.question.value).toEqual({
      title: "Schreiben",
      open: 1,
    });
    expect(updateTodoCompletion).not.toHaveBeenCalled();
    ticks.controller.answerCampaign(true);
    await flushPromises();
    expect(updateTodoCompletion).toHaveBeenCalledWith(1, true);
    expect(ticks.controller.undo.value?.label).toBe("„Schreiben“ abgeschlossen");
  });
  it("keeps Soll ändern, erledigen and beenden in the bar's menu for a phone", async () => {
    vi.mocked(timerAction).mockResolvedValue(none);
    vi.mocked(updateTodoCompletion).mockResolvedValue(undefined);
    const w = mount(TimerProvider);
    await flushPromises();
    // Wide screens show the round buttons; the phone hides them by CSS.
    expect(w.findAll(".timer-bar__wide")).toHaveLength(3);
    const more = w.get('[aria-label="Weitere Aktionen der Stoppuhr"]');
    expect(more.attributes("aria-haspopup")).toBe("menu");
    await more.trigger("click");
    await flushPromises();
    expect(
      w
        .findAll(".timer-bar__more [role=menuitem]")
        .map((item) => item.attributes("aria-label") ?? item.text()),
    ).toEqual(["Soll ändern", "Schreiben erledigen", "Stoppuhr beenden"]);
    await w
      .get('.timer-bar__more [role=menuitem][aria-label="Stoppuhr beenden"]')
      .trigger("click");
    await flushPromises();
    expect(timerAction).toHaveBeenCalledWith("a", "stop");
  });
  it("hides the bar where a view shows the stopwatch itself, but keeps its dialogs", async () => {
    const w = mount(TimerProvider, { props: { hideBar: true } });
    await flushPromises();
    expect(w.find("aside").exists()).toBe(false);
  });
  it("publishes the docked bar's height for the page, the plus button and the toasts", async () => {
    const observers: { callback: () => void; disconnected: boolean }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        entry = { callback: () => undefined as void, disconnected: false };
        constructor(callback: () => void) {
          this.entry.callback = callback;
          observers.push(this.entry);
        }
        observe() {}
        disconnect() {
          this.entry.disconnected = true;
        }
      },
    );
    let height = 64;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => ({ height }) as DOMRect,
    );
    const root = document.documentElement;
    const w = mount(TimerProvider);
    await flushPromises();
    // Docked at the bottom (no wide tier in jsdom): never a top sticker.
    const bar = w.get("aside");
    expect(bar.attributes("data-docked")).toBeDefined();
    expect(bar.attributes("data-sticky-top")).toBeUndefined();
    expect(root.style.getPropertyValue("--timer-bar-height")).toBe("64px");
    // Two lines of error text make it taller; the observer reports it.
    height = 96.4;
    observers.at(-1)!.callback();
    expect(root.style.getPropertyValue("--timer-bar-height")).toBe("97px");
    // No stopwatch, no bar: no room kept.
    vi.mocked(timerAction).mockResolvedValue(none);
    await w.get('button[aria-label="Stoppuhr beenden"]').trigger("click");
    await flushPromises();
    expect(w.find("aside").exists()).toBe(false);
    expect(root.style.getPropertyValue("--timer-bar-height")).toBe("0px");
    expect(observers.at(-1)!.disconnected).toBe(true);
    w.unmount();
    expect(root.style.getPropertyValue("--timer-bar-height")).toBe("");
    vi.unstubAllGlobals();
  });
  it("keeps no room where a view hides the bar", async () => {
    const w = mount(TimerProvider, { props: { hideBar: true } });
    await flushPromises();
    expect(w.find("aside").exists()).toBe(false);
    expect(
      document.documentElement.style.getPropertyValue("--timer-bar-height"),
    ).toBe("0px");
  });
  it("sticks to the top in the wide tier and keeps no room at the bottom", async () => {
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: query.includes("56rem"),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      height: 80,
    } as DOMRect);
    const w = mount(TimerProvider);
    await flushPromises();
    const bar = w.get("aside");
    expect(bar.attributes("data-sticky-top")).toBeDefined();
    expect(bar.attributes("data-docked")).toBeUndefined();
    expect(
      document.documentElement.style.getPropertyValue("--timer-bar-height"),
    ).toBe("0px");
    vi.unstubAllGlobals();
  });
  it("reads the quest hours and the Fokus-Sperre once at app start with a running stopwatch", async () => {
    updateSoundEffects({ enabled: true });
    resetActionSounds();
    localStorage.clear();
    // Both answers take their time, so the stopwatch's answer arrives first.
    const held: (() => void)[] = [];
    const later = <T>(value: T) =>
      new Promise<T>((resolve) => held.push(() => resolve(value)));
    vi.mocked(getFocusBlock).mockImplementation(() =>
      later({
        version: "v1",
        serverNow: response().serverNow,
        settings: {
          enabled: false,
          trigger: "stopwatch",
          thresholdMinutes: 15,
          mode: "soft",
          listMode: "blocklist",
        },
        block: null,
        lists: { block: [], allow: [] },
        fixedDomains: [],
      } satisfies FocusBlockState),
    );
    vi.mocked(getQuestHours).mockImplementation(() =>
      later({
        startDate: "",
        weeklyTargetMinutes: null,
        questMinutes: 0,
      } as QuestHoursResponse),
    );
    vi.mocked(getWeekReview).mockImplementation(() => new Promise(() => {}));
    vi.mocked(getMonthChallenges).mockImplementation(
      () => new Promise(() => {}),
    );
    const w = mount(TimerProvider);
    await flushPromises();
    expect(w.text()).toContain("Stoppuhr läuft");
    for (const release of held.splice(0)) release();
    await flushPromises();
    expect(getCurrentTimer).toHaveBeenCalledTimes(1);
    expect(getQuestHours).toHaveBeenCalledTimes(1);
    expect(getFocusBlock).toHaveBeenCalledTimes(1);
    updateSoundEffects({ enabled: false });
    resetActionSounds();
  });
  it("polls and removes intervals/listeners after unmount", async () => {
    vi.useFakeTimers();
    const w = mount(TimerProvider);
    await flushPromises();
    await vi.advanceTimersByTimeAsync(3000);
    expect(getCurrentTimer).toHaveBeenCalledTimes(2);
    w.unmount();
    await vi.advanceTimersByTimeAsync(6000);
    window.dispatchEvent(new Event("focus"));
    expect(getCurrentTimer).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
