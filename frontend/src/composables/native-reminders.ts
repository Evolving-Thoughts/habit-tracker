import type { Router } from "vue-router";
import { listenDataChanged, listenTargetsChanged } from "./data-sync";
import type { ReminderNative } from "../native/reminder-plugin";
import { PATHS } from "../routes";

/** Several writes in a row (a drag, a quick add) ask the phone once. */
export const REFRESH_DEBOUNCE_MS = 1_000;

const OPENABLE = new Set<string>(Object.values(PATHS));

const ORIGIN = "http://app.invalid";

/**
 * Only the app's own views, with their query (`/das-beste?tag=…`); anything
 * else opens Heute.
 */
export function openablePath(path: string): string {
  if (!path.startsWith("/")) return PATHS.today;
  const url = new URL(path, ORIGIN);
  if (url.origin !== ORIGIN || !OPENABLE.has(url.pathname)) return PATHS.today;
  return `${url.pathname}${url.search}`;
}

/**
 * The page's side of the phone's reminders (docs/native-notifications.md)
 * while someone is signed in: hands the phone where to ask, asks it to
 * look again after every change (here or, through live sync, elsewhere)
 * and when the app goes to the background, and opens the view a tapped
 * reminder names. Returns the way to stop; signing out tells the phone to
 * forget (`native.configure(null)`), which the caller does.
 */
export function startNativeReminders(
  native: ReminderNative,
  account: string,
  router: Router,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => void native.refresh().catch(() => {}),
      REFRESH_DEBOUNCE_MS,
    );
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      clearTimeout(timer);
      void native.refresh().catch(() => {});
    }
  };

  void native.configure(account).catch(() => {});
  const stops = [
    listenDataChanged(refresh),
    listenTargetsChanged(refresh),
    native.onOpen((path) => void router.push(openablePath(path))),
  ];
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    for (const stop of stops) stop();
  };
}
