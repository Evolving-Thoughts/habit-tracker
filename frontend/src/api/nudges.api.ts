import { request } from "./http";
import type { NudgeSettings, NudgeState } from "../types/nudges";

/** Erinnerungen bei Ablenkung (docs/nudges.md). */
export function getNudgeSettings(signal?: AbortSignal): Promise<NudgeSettings> {
  return request<NudgeSettings>("/nudge-settings", { signal });
}

/** The Arbeitszeiten and the switch in Einstellungen. */
export function saveNudgeSettings(
  change: Partial<
    Pick<
      NudgeSettings,
      "workHours" | "nudgeHours" | "enabled" | "workStartReminder"
    >
  >,
): Promise<NudgeSettings> {
  return request<NudgeSettings>("/nudge-settings", {
    method: "PUT",
    body: JSON.stringify(change),
  });
}

/** What the phone polls; the „Heute frei“ question reads its focus quest. */
export function getNudgeState(signal?: AbortSignal): Promise<NudgeState> {
  return request<NudgeState>("/nudges/state", { signal });
}

/** „Ja, heute frei“: no nudge until tomorrow. */
export function takeDayOff(): Promise<NudgeState> {
  return request<NudgeState>("/nudges/day-off", { method: "POST" });
}
