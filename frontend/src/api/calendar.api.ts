import { request } from "./http";
import type { CalendarSettings } from "../types/calendar-settings";

export type ReadCalendar = {
  id: string;
  title: string;
  primary: boolean;
};

export type CalendarStatus = {
  configured: boolean;
  connected: boolean;
  revoked: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  needsConsent?: boolean;
  calendars?: ReadCalendar[];
};

export function getCalendarStatus(): Promise<CalendarStatus> {
  return request<CalendarStatus>("/calendar/google");
}

export function startCalendarConnection(): Promise<{ url: string }> {
  return request<{ url: string }>("/calendar/google/connect", {
    method: "POST",
  });
}

export function syncCalendar(): Promise<void> {
  return request<void>("/calendar/google/sync", { method: "POST" });
}

export function getCalendarSettings(
  signal?: AbortSignal,
): Promise<CalendarSettings> {
  return request<CalendarSettings>("/calendar/settings", { signal });
}

export function saveCalendarSettings(
  syncDraggedQuests: boolean,
): Promise<CalendarSettings> {
  return request<CalendarSettings>("/calendar/settings", {
    method: "PUT",
    body: JSON.stringify({ syncDraggedQuests }),
  });
}

export function disconnectCalendar(): Promise<void> {
  return request<void>("/calendar/google", { method: "DELETE" });
}
