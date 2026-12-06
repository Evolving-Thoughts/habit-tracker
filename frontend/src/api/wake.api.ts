import { CLIENT_ID, request } from "./http";

/**
 * This phone wants a wake-up when data changes elsewhere (docs/phone-wake.md).
 * The page's own id goes along, so its own writes do not wake it.
 */
export function registerWakeToken(token: string): Promise<void> {
  return request<void>("/wake/token", {
    method: "PUT",
    body: JSON.stringify({ token, clientId: CLIENT_ID }),
  });
}
