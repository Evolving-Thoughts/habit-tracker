import { listenNative, nativeBridge } from "./bridge";

/**
 * The Android plugin `Nudges` (frontend/android, docs/nudges.md): the
 * notification permission the nudges need, and „Heute frei“ tapped on a
 * nudge, which opens the app with its question. In a browser
 * `nudgeNative()` is null.
 */
export type NudgeNative = {
  /** Whether the phone lets the app show notifications. */
  getStatus(): Promise<{ notificationsGranted: boolean }>;
  /** Android's own question (Android 13 and newer). */
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  /** „Heute frei“ on a nudge: ask whether to take the day off. */
  onDayOff(handler: () => void): () => void;
};

const PLUGIN = "Nudges";

/** The plugin on Android; null in a browser or an app without it. */
export function nudgeNative(): NudgeNative | null {
  const cap = nativeBridge(PLUGIN);
  if (!cap?.nativePromise) return null;
  const call = <T>(method: string) =>
    cap.nativePromise!(PLUGIN, method, {}) as Promise<T>;
  return {
    getStatus: () => call<{ notificationsGranted: boolean }>("getStatus"),
    requestNotificationPermission: () =>
      call<{ granted: boolean }>("requestNotificationPermission"),
    onDayOff: (handler) => listenNative(cap, PLUGIN, "dayOff", handler),
  };
}
