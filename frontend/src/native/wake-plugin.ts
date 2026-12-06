import { listenNativeData, nativeBridge } from "./bridge";

/**
 * The Android plugin `Wake` (frontend/android/.../wake, docs/phone-wake.md):
 * this phone's Firebase token, so the server can wake it when data changes
 * elsewhere. Null in a browser, and a null token on a build without
 * Firebase: the phone then catches up on its own every 15 minutes.
 */
export type WakeNative = {
  token(): Promise<string | null>;
  /** Firebase renewed the token while the app is open. */
  onToken(handler: (token: string) => void): () => void;
};

const PLUGIN = "Wake";

export function wakeNative(): WakeNative | null {
  const cap = nativeBridge(PLUGIN);
  if (!cap?.nativePromise) return null;
  return {
    token: async () => {
      const result = (await cap.nativePromise!(PLUGIN, "token", {})) as {
        token?: unknown;
      } | null;
      return typeof result?.token === "string" && result.token
        ? result.token
        : null;
    },
    onToken: (handler) =>
      listenNativeData<{ token?: unknown }>(cap, PLUGIN, "token", (data) => {
        if (typeof data?.token === "string" && data.token) handler(data.token);
      }),
  };
}
