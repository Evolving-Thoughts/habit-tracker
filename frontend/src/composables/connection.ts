import { readonly, ref } from "vue";

/**
 * Whether the server can be reached, once for the whole app: the browser's
 * `online`/`offline` events, and every request (`api/http.ts`): one that
 * cannot reach the server says offline, any answer says online again. The
 * app shows it in one place (`ConnectionNotice`) instead of a string of
 * failed loads, and reloads once it is back.
 */
const online = ref(typeof navigator === "undefined" ? true : navigator.onLine);
let listening = false;

/** A request reached the server (true) or could not (false). */
export function reportConnection(reached: boolean): void {
  online.value = reached;
}

/** The app's connection state, read-only; starts the browser's events once. */
export function useConnection() {
  if (!listening && typeof window !== "undefined") {
    listening = true;
    window.addEventListener("online", () => reportConnection(true));
    window.addEventListener("offline", () => reportConnection(false));
  }
  return { online: readonly(online) };
}
