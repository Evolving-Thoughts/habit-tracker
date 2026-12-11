import type { ReminderKind } from './reminder-rules';

/** One reminder the phone schedules (docs/native-notifications.md). */
export type ScheduledReminder = {
  /** Shown at most once per key; a new moment (a new Soll) has a new key. */
  key: string;
  kind: ReminderKind;
  dueAt: string;
  expiresAt: string;
  title: string;
  body: string;
  /**
   * Where a tap opens the app: a path of the router, perhaps with a query
   * (`/heute`, `/fokus`, `/das-beste?tag=2026-12-11`).
   */
  open: string;
};

/**
 * GET /reminders/schedule: today's reminders that are still wanted now,
 * those due later and those due already, in the order they come.
 */
export type ReminderScheduleResponse = {
  serverNow: string;
  reminders: ScheduledReminder[];
};
