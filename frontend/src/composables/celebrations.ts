import { shallowRef, type InjectionKey } from "vue";
import {
  claimCampaignMoment,
  claimMoments,
  getCelebrationsToday,
} from "../api/celebrations.api";
import type {
  CampaignReview,
  CelebrationsToday,
  DayOccasion,
} from "../types/celebrations";
import { listenDataChanged } from "./data-sync";

/**
 * The moments of The Earned-Moment Rule (docs/celebrations.md): a day done,
 * the day's work goal reached, a campaign completed. The server decides
 * what is due and marks it; this device shows a moment only after its
 * claim came back, so a moment comes once, on one device.
 */
export type Moment =
  | { kind: "day" }
  | { kind: "work-goal"; minutes: number; openToday: number }
  | { kind: "day-and-goal"; minutes: number }
  | { kind: "campaign"; review: CampaignReview };

/** What is on screen: nothing, or one moment with the ones waiting behind it. */
export type MomentView = { moment: Moment; next: Moment[] } | null;

/** The occasions the server says are due now. */
export function dueOccasions(today: CelebrationsToday): DayOccasion[] {
  const due: DayOccasion[] = [];
  if (today.day.kind === "due") due.push("day");
  if (today.workGoal.kind === "due") due.push("work-goal");
  return due;
}

/** The one moment for what this device claimed; day and goal together are one. */
export function momentOf(
  claimed: readonly DayOccasion[],
  today: CelebrationsToday,
): Moment | null {
  const day = claimed.includes("day");
  const goal = claimed.includes("work-goal") ? today.goal : null;
  if (day && goal) return { kind: "day-and-goal", minutes: goal.minutes };
  if (day) return { kind: "day" };
  if (goal)
    return {
      kind: "work-goal",
      minutes: goal.minutes,
      openToday: today.openToday,
    };
  return null;
}

export function enqueue(view: MomentView, moment: Moment): MomentView {
  return view
    ? { moment: view.moment, next: [...view.next, moment] }
    : { moment, next: [] };
}

export function dismiss(view: MomentView): MomentView {
  if (!view || !view.next.length) return null;
  const [moment, ...next] = view.next;
  return { moment, next };
}

/** A little after the goal will be reached, so the server agrees it is. */
export const GOAL_CHECK_DELAY_MS = 1_500;
/** Several writes in a row (a drag, a quick add) ask once. */
export const CHECK_DEBOUNCE_MS = 600;

/**
 * Looks for due moments while the app is in front: on start, after every
 * change (here or, through live sync, elsewhere), when the app comes back
 * and when a running stopwatch reaches the work goal. Never claims while
 * hidden: a moment nobody saw would be spent.
 */
export function createCelebrations() {
  const view = shallowRef<MomentView>(null);
  let checking: Promise<void> | null = null;
  let again = false;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let goalTimer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const visible = () => document.visibilityState !== "hidden";

  function show(moment: Moment): void {
    view.value = enqueue(view.value, moment);
  }

  function planGoalCheck(today: CelebrationsToday): void {
    clearTimeout(goalTimer);
    const remaining = today.goal?.remainingMilliseconds;
    if (remaining === null || remaining === undefined) return;
    if (today.workGoal.kind !== "open") return;
    goalTimer = setTimeout(() => void check(), remaining + GOAL_CHECK_DELAY_MS);
  }

  async function run(): Promise<void> {
    try {
      const today = await getCelebrationsToday();
      if (stopped) return;
      planGoalCheck(today);
      const due = dueOccasions(today);
      if (!due.length || !visible()) return;
      const answer = await claimMoments(due);
      if (stopped) return;
      const moment = momentOf(answer.claimed, answer.today);
      if (moment) show(moment);
    } catch {
      // A moment is a gift, not a duty: a failed read just waits for the next change.
    }
  }

  /** One check at a time; a change meanwhile asks once more afterwards. */
  function check(): Promise<void> {
    if (checking) {
      again = true;
      return checking;
    }
    checking = run().finally(() => {
      checking = null;
      if (again && !stopped) {
        again = false;
        void check();
      }
    });
    return checking;
  }

  function soon(): void {
    clearTimeout(debounce);
    debounce = setTimeout(() => void check(), CHECK_DEBOUNCE_MS);
  }

  const onVisibility = () => {
    if (visible()) soon();
  };

  /** A campaign was completed here: its moment, if it is the first time. */
  async function campaignCompleted(todoId: number): Promise<void> {
    try {
      const answer = await claimCampaignMoment(todoId);
      if (!stopped && answer.claimed)
        show({ kind: "campaign", review: answer.review });
    } catch {
      // Not a campaign after all (409), or offline: no moment.
    }
  }

  function start(): () => void {
    stopped = false;
    const stopListening = listenDataChanged(soon);
    document.addEventListener("visibilitychange", onVisibility);
    void check();
    return () => {
      stopped = true;
      clearTimeout(debounce);
      clearTimeout(goalTimer);
      stopListening();
      document.removeEventListener("visibilitychange", onVisibility);
      view.value = null;
    };
  }

  return {
    view,
    start,
    check,
    campaignCompleted,
    /** Show a moment directly (the campaign's look back, opened again). */
    show,
    close: () => (view.value = dismiss(view.value)),
  };
}

export type CelebrationsController = ReturnType<typeof createCelebrations>;

export const CELEBRATIONS: InjectionKey<CelebrationsController> =
  Symbol("celebrations");
