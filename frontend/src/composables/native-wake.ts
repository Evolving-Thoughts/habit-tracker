import type { WakeNative } from "../native/wake-plugin";

/**
 * The page's side of waking the phone (docs/phone-wake.md) while someone
 * is signed in: hands the server this phone's token, again whenever
 * Firebase renews it. Every app start hands it over anew, so a failed
 * attempt (offline, the phone still held by another account) costs only
 * the wake-ups until then; the phone's own 15-minute pass stays. Signing
 * out ends the session, and with it the token on the server.
 */
export function startNativeWake(
  native: WakeNative,
  register: (token: string) => Promise<void>,
): () => void {
  let stopped = false;
  const hand = (token: string | null) => {
    if (stopped || !token) return;
    void register(token).catch(() => {});
  };
  void native.token().then(hand, () => {});
  const stopListening = native.onToken(hand);
  return () => {
    stopped = true;
    stopListening();
  };
}
