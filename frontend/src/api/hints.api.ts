import { request } from "./http";
import type { HintId, HintsResponse } from "../types/hints";

/** Hints from research (docs/hints.md). */
export function getHints(signal?: AbortSignal): Promise<HintsResponse> {
  return request<HintsResponse>("/hints", { signal });
}

/** "Hinweise zeigen" in Einstellungen. */
export function saveHintsEnabled(enabled: boolean): Promise<HintsResponse> {
  return request<HintsResponse>("/hint-settings", {
    method: "PUT",
    body: JSON.stringify({ enabled }),
  });
}

/** "Verstanden": never again, on any device. */
export function acknowledgeHint(id: HintId): Promise<HintsResponse> {
  return request<HintsResponse>(`/hints/${id}/acknowledgement`, {
    method: "PUT",
  });
}

/** "Wieder zeigen" in Einstellungen. */
export function allowHintAgain(id: HintId): Promise<HintsResponse> {
  return request<HintsResponse>(`/hints/${id}/acknowledgement`, {
    method: "DELETE",
  });
}
