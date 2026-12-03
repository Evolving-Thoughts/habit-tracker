import { apiBaseUrl } from "../api/http";
import { listenNativeData, nativeBridge } from "./bridge";

/**
 * The Android plugin `Reminders` (frontend/android/.../reminders,
 * docs/native-notifications.md): the phone plans the app's reminders from
 * the server's `GET /reminders/schedule` and shows them as notifications.
 * In a browser `reminderNative()` is null; the browser keeps Web Push.
 */

/**
 * granted; prompt (Android can still ask); denied (blocked, only Android's
 * settings can allow it).
 */
export type NotificationPermission = "granted" | "prompt" | "denied";

export type ReminderNativeStatus = {
  notifications: NotificationPermission;
  /** Android lets the app wake the phone on the minute (the Soll). */
  exactAlarms: boolean;
};

export type ReminderNative = {
  /** Signed in as `account`; null when signed out (the phone forgets all). */
  configure(account: string | null): Promise<void>;
  /** Ask the server again now, after a change. */
  refresh(): Promise<void>;
  getStatus(): Promise<ReminderNativeStatus>;
  /** Android's own question (Android 13 and newer) when it can still ask. */
  requestNotificationPermission(): Promise<ReminderNativeStatus>;
  openNotificationSettings(): Promise<void>;
  openExactAlarmSettings(): Promise<void>;
  /** A reminder was tapped: open this path of the app. */
  onOpen(handler: (path: string) => void): () => void;
};

const PLUGIN = "Reminders";

/** The plugin on Android; null in a browser or an app without it. */
export function reminderNative(): ReminderNative | null {
  const cap = nativeBridge(PLUGIN);
  if (!cap?.nativePromise) return null;
  const call = <T>(method: string, options: object = {}) =>
    cap.nativePromise!(PLUGIN, method, options) as Promise<T>;
  return {
    configure: (account) =>
      call<void>(
        "configure",
        account
          ? {
              account,
              scheduleUrl: new URL(
                `${apiBaseUrl}/reminders/schedule`,
                window.location.href,
              ).toString(),
            }
          : {},
      ),
    refresh: () => call<void>("refresh"),
    getStatus: () => call<ReminderNativeStatus>("getStatus"),
    requestNotificationPermission: () =>
      call<ReminderNativeStatus>("requestNotificationPermission"),
    openNotificationSettings: () => call<void>("openNotificationSettings"),
    openExactAlarmSettings: () => call<void>("openExactAlarmSettings"),
    onOpen: (handler) =>
      listenNativeData<{ path?: unknown }>(cap, PLUGIN, "open", (data) => {
        if (typeof data?.path === "string") handler(data.path);
      }),
  };
}
