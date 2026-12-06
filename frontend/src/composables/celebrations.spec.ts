import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CelebrationsToday, MomentState } from "../types/celebrations";

const api = vi.hoisted(() => ({
  getCelebrationsToday: vi.fn(),
  claimMoments: vi.fn(),
  claimCampaignMoment: vi.fn(),
}));
vi.mock("../api/celebrations.api", () => api);

import {
  createCelebrations,
  dismiss,
  dueOccasions,
  enqueue,
  momentOf,
} from "./celebrations";

const today = (
  day: MomentState,
  workGoal: MomentState = { kind: "off", reason: "switched-off" },
  extra: Partial<CelebrationsToday> = {},
): CelebrationsToday => ({
  date: "2026-12-04",
  day,
  workGoal,
  goal: null,
  openToday: 0,
  ...extra,
});
const goal = { minutes: 240, workedMinutes: 241, remainingMilliseconds: null };

describe("dueOccasions", () => {
  it("asks only for what the server says is due", () => {
    expect(dueOccasions(today({ kind: "due" }, { kind: "due" }))).toEqual([
      "day",
      "work-goal",
    ]);
    expect(dueOccasions(today({ kind: "shown" }, { kind: "open" }))).toEqual(
      [],
    );
    expect(
      dueOccasions(today({ kind: "off", reason: "day-off" }, { kind: "due" })),
    ).toEqual(["work-goal"]);
  });
});

describe("momentOf", () => {
  const state = today(
    { kind: "shown" },
    { kind: "shown" },
    { goal, openToday: 2 },
  );

  it("makes one moment of day and goal together", () => {
    expect(momentOf(["day", "work-goal"], state)).toEqual({
      kind: "day-and-goal",
      minutes: 240,
    });
  });

  it("shows only what this device claimed", () => {
    expect(momentOf(["day"], state)).toEqual({ kind: "day" });
    expect(momentOf(["work-goal"], state)).toEqual({
      kind: "work-goal",
      minutes: 240,
      openToday: 2,
    });
    expect(momentOf([], state)).toBeNull();
  });
});

describe("enqueue and dismiss", () => {
  it("shows one moment at a time, the next after Weiter", () => {
    let view = enqueue(null, { kind: "day" });
    view = enqueue(view, { kind: "work-goal", minutes: 60, openToday: 0 });
    expect(view?.moment.kind).toBe("day");
    view = dismiss(view);
    expect(view?.moment.kind).toBe("work-goal");
    expect(dismiss(view)).toBeNull();
  });
});

describe("createCelebrations", () => {
  let hidden = false;
  beforeEach(() => {
    hidden = false;
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
      hidden ? "hidden" : "visible",
    );
    Object.values(api).forEach((mock) => mock.mockReset());
  });
  afterEach(() => vi.restoreAllMocks());

  it("shows the moment the claim returned", async () => {
    api.getCelebrationsToday.mockResolvedValue(today({ kind: "due" }));
    api.claimMoments.mockResolvedValue({
      claimed: ["day"],
      today: today({ kind: "shown" }),
    });
    const celebrations = createCelebrations();
    await celebrations.check();
    expect(api.claimMoments).toHaveBeenCalledWith(["day"]);
    expect(celebrations.view.value?.moment).toEqual({ kind: "day" });
    celebrations.close();
    expect(celebrations.view.value).toBeNull();
  });

  it("shows nothing when another device claimed it first", async () => {
    api.getCelebrationsToday.mockResolvedValue(today({ kind: "due" }));
    api.claimMoments.mockResolvedValue({
      claimed: [],
      today: today({ kind: "shown" }),
    });
    const celebrations = createCelebrations();
    await celebrations.check();
    expect(celebrations.view.value).toBeNull();
  });

  it("never claims while the app is hidden", async () => {
    hidden = true;
    api.getCelebrationsToday.mockResolvedValue(today({ kind: "due" }));
    const celebrations = createCelebrations();
    await celebrations.check();
    expect(api.claimMoments).not.toHaveBeenCalled();
    expect(celebrations.view.value).toBeNull();
  });

  it("does not ask again for a day already shown (a tick undone and done again)", async () => {
    api.getCelebrationsToday.mockResolvedValue(today({ kind: "shown" }));
    const celebrations = createCelebrations();
    await celebrations.check();
    expect(api.claimMoments).not.toHaveBeenCalled();
  });

  it("checks again once the running stopwatch reaches the goal", async () => {
    vi.useFakeTimers();
    try {
      api.getCelebrationsToday.mockResolvedValueOnce(
        today(
          { kind: "open" },
          { kind: "open" },
          {
            goal: {
              minutes: 240,
              workedMinutes: 230,
              remainingMilliseconds: 600_000,
            },
          },
        ),
      );
      api.getCelebrationsToday.mockResolvedValue(
        today({ kind: "open" }, { kind: "due" }, { goal }),
      );
      api.claimMoments.mockResolvedValue({
        claimed: ["work-goal"],
        today: today({ kind: "open" }, { kind: "shown" }, { goal }),
      });
      const celebrations = createCelebrations();
      await celebrations.check();
      expect(api.claimMoments).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(601_500);
      expect(celebrations.view.value?.moment).toEqual({
        kind: "work-goal",
        minutes: 240,
        openToday: 0,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a campaign's moment only the first time", async () => {
    const review = {
      campaign: { id: 7, title: "Buch", why: null, color: null, icon: null },
      totalMinutes: 600,
      startDate: "2026-11-01",
      endDate: "2026-12-04",
      questsDone: 5,
    };
    api.claimCampaignMoment
      .mockResolvedValueOnce({ claimed: true, review })
      .mockResolvedValueOnce({ claimed: false, review });
    const celebrations = createCelebrations();
    await celebrations.campaignCompleted(7);
    await celebrations.campaignCompleted(7);
    expect(celebrations.view.value).toEqual({
      moment: { kind: "campaign", review },
      next: [],
    });
  });
});
