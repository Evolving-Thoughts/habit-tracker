import { apiBaseUrl } from "../api/http";
import type { WidgetCopy } from "../utils/widget-copy";
import { listenNativeData, nativeBridge } from "./bridge";

/**
 * The Android plugin `Widgets` (frontend/android/.../widgets,
 * docs/widgets.md): the home-screen widgets show the copy of Heute the page
 * hands over and send their ticks to the server themselves. In a browser
 * `widgetNative()` is null.
 */

/** Where a widget or an app shortcut opens the app. */
export type WidgetPlace = "heute" | "neue-quest" | "fokus";

const PLACES = new Set<string>(["heute", "neue-quest", "fokus"]);

export type WidgetNative = {
  /** Signed in as `account`; null when signed out (the widgets forget all). */
  configure(account: string | null): Promise<void>;
  update(copy: WidgetCopy): Promise<void>;
  onOpen(handler: (place: WidgetPlace) => void): () => void;
};

const PLUGIN = "Widgets";

export function widgetNative(): WidgetNative | null {
  const cap = nativeBridge(PLUGIN);
  if (!cap?.nativePromise) return null;
  const call = (method: string, options: object = {}) =>
    cap.nativePromise!(PLUGIN, method, options) as Promise<void>;
  return {
    configure: (account) =>
      call(
        "configure",
        account
          ? {
              account,
              apiBase: new URL(apiBaseUrl, window.location.href).toString(),
              origin: window.location.origin,
            }
          : {},
      ),
    update: (copy) => call("update", { copy }),
    onOpen: (handler) =>
      listenNativeData<{ place?: unknown }>(cap, PLUGIN, "open", (data) => {
        if (typeof data?.place === "string" && PLACES.has(data.place))
          handler(data.place as WidgetPlace);
      }),
  };
}
