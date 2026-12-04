import type { RouteLocationRaw, Router } from "vue-router";
import { getToday } from "../api/day-planner.api";
import { getCurrentTimer } from "../api/timers.api";
import type { WidgetNative, WidgetPlace } from "../native/widget-plugin";
import { NEW_QUERY, NEW_QUEST, PATHS } from "../routes";
import type { TimerResponse } from "../types/timer";
import { todayRead, type TodayRead } from "../utils/day-entry";
import { nowInBerlin } from "../utils/today-agenda";
import { widgetCopy } from "../utils/widget-copy";
import { listenDataChanged, listenTargetsChanged } from "./data-sync";

/** Several writes in a row (a drag, a quick add) read the day once. */
export const WIDGET_DEBOUNCE_MS = 1_000;

const ROUTES: Record<WidgetPlace, RouteLocationRaw> = {
  heute: PATHS.today,
  "neue-quest": { path: PATHS.today, query: { [NEW_QUERY]: NEW_QUEST } },
  fokus: PATHS.focus,
};

/**
 * The page's side of the home-screen widgets (docs/widgets.md) while
 * someone is signed in: hands the phone who it is, reads Heute and the
 * stopwatch after every change (here or, through live sync, elsewhere)
 * and hands the copy over, again when the app goes to the background, and
 * opens the place a widget or shortcut names. Returns the way to stop;
 * signing out tells the phone to forget (`native.configure(null)`), which
 * the caller does.
 */
export function startNativeWidgets(
  native: WidgetNative,
  account: string,
  router: Router,
): () => void {
  let last: { read: TodayRead; timer: TimerResponse; takenAt: number } | null =
    null;
  let reading = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hand = () => {
    if (!last || stopped) return;
    const copy = widgetCopy(
      account,
      last.read,
      last.timer,
      last.takenAt,
      nowInBerlin(),
    );
    void native.update(copy).catch(() => {});
  };
  const read = async () => {
    const mine = ++reading;
    try {
      const [planner, current] = await Promise.all([
        getToday(),
        getCurrentTimer(),
      ]);
      // Only the latest read may hand over; an older answer is stale.
      if (stopped || mine !== reading) return;
      last = { read: todayRead(planner), timer: current, takenAt: Date.now() };
      hand();
    } catch {
      // Offline or signed out meanwhile: the widgets keep the last copy.
    }
  };
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void read(), WIDGET_DEBOUNCE_MS);
  };
  const onVisibility = () => {
    if (document.visibilityState !== "hidden") return;
    clearTimeout(timer);
    // What is up now may have moved on since the last read.
    hand();
    void read();
  };

  void native
    .configure(account)
    .catch(() => {})
    .then(read);
  const stops = [
    listenDataChanged(soon),
    listenTargetsChanged(soon),
    native.onOpen((place) => void router.push(ROUTES[place])),
  ];
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    for (const stop of stops) stop();
  };
}
