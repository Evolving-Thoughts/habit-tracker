import { atTimeOfDay, dayOf, weekdayOf } from '../common/date/local-day';
import { reminderWindow } from '../day-bests/day-best-rules';
import { CHALLENGE_REMINDER_WINDOW_MINUTES } from '../month-challenges/challenge-rules';
import { reminderWindowAt, type ReminderWindow } from '../push/reminder-window';
import type { WorkHoursRange } from '../nudges/nudge-rules';
import type { WorkInterval } from '../work-logs/work-time';

/**
 * The phone's reminders (docs/native-notifications.md): what is planned for
 * today and still wanted right now. The phone only schedules what this
 * says and asks again when an alarm fires, so every rule lives here.
 *
 * Each reminder is in one of two states: `planned` with the window it may
 * show in (from `dueAt` until `expiresAt`), or `none` with the reason why
 * not. The phone remembers which `key` it has shown, so a reminder shows at
 * most once; a key changes when the moment does (a new Soll), which arms
 * it again.
 */

export type ReminderKind =
  'timer' | 'day-best' | 'challenge' | 'work-start' | 'work-goal';

export type NoReminder =
  /** Switched off, or nothing to remind of (no Soll, no work hours today). */
  | 'off'
  /** A day off: „Heute frei“ or an Auszeit. */
  | 'day-off'
  /** What it reminds of already happened (the line, the run, a stopwatch). */
  | 'settled'
  /** Its window passed; it is not caught up. */
  | 'missed';

export type ReminderPlan =
  | { kind: 'none'; reason: NoReminder }
  | { kind: 'planned'; dueAt: Date; expiresAt: Date };

/** How late the Soll may still be announced (a phone in Doze wakes late). */
export const TIMER_WINDOW_MINUTES = 10;
/** The work-start reminder comes this long after the work hours began. */
export const WORK_START_DELAY_MINUTES = 15;
/** After this long it is not worth showing any more. */
export const WORK_START_WINDOW_MINUTES = 60;

const MINUTE_MS = 60_000;

function planned(window: ReminderWindow | null, now: Date): ReminderPlan {
  if (!window) return { kind: 'none', reason: 'off' };
  if (now >= window.expiresAt) return { kind: 'none', reason: 'missed' };
  return { kind: 'planned', ...window };
}

/**
 * A running stopwatch with a Soll: due when it reaches it (`reachesAt`
 * while on its way, `reachedAt` once the server marked it).
 */
export function timerPlan(
  now: Date,
  timer: {
    running: boolean;
    reachesAt: Date | null;
    reachedAt: Date | null;
  } | null,
): ReminderPlan {
  if (!timer?.running) return { kind: 'none', reason: 'off' };
  const dueAt = timer.reachesAt ?? timer.reachedAt;
  if (!dueAt) return { kind: 'none', reason: 'off' };
  return planned(
    {
      dueAt,
      expiresAt: new Date(dueAt.getTime() + TIMER_WINDOW_MINUTES * MINUTE_MS),
    },
    now,
  );
}

/** „Das Beste des Tages“: an hour after the card time, while the day has no line. */
export function dayBestPlan(
  now: Date,
  state: { reminderEnabled: boolean; cardMinutes: number; hasEntry: boolean },
): ReminderPlan {
  if (!state.reminderEnabled) return { kind: 'none', reason: 'off' };
  if (state.hasEntry) return { kind: 'none', reason: 'settled' };
  return planned(reminderWindow(dayOf(now), state.cardMinutes), now);
}

/**
 * The Monats-Challenge: at its reminder time, while today's run is open
 * (not done, not in an Auszeit). `reminderMinutes` null: no challenge with
 * a reminder runs today.
 */
export function challengePlan(
  now: Date,
  state: { reminderMinutes: number | null; runOpen: boolean },
): ReminderPlan {
  if (state.reminderMinutes === null) return { kind: 'none', reason: 'off' };
  if (!state.runOpen) return { kind: 'none', reason: 'settled' };
  return planned(
    reminderWindowAt(
      dayOf(now),
      state.reminderMinutes,
      CHALLENGE_REMINDER_WINDOW_MINUTES,
    ),
    now,
  );
}

export type WorkStartState = {
  enabled: boolean;
  workHours: readonly WorkHoursRange[];
  /** „Heute frei“ taken or an Auszeit covering today. */
  dayOff: boolean;
  stopwatchRunning: boolean;
  /** Today's logged stretches. */
  logs: readonly WorkInterval[];
};

/**
 * Arbeitsbeginn ohne Stoppuhr: 15 minutes into today's work hours, while
 * nothing was measured since they began (no stopwatch running, no stretch
 * logged that ends after the start). Shows for an hour at most and never
 * past the end of the work hours.
 */
export function workStartPlan(now: Date, state: WorkStartState): ReminderPlan {
  const day = dayOf(now);
  const range = state.workHours.find((r) => r.weekday === weekdayOf(day));
  if (!state.enabled || !range) return { kind: 'none', reason: 'off' };
  if (state.dayOff) return { kind: 'none', reason: 'day-off' };
  const start = atTimeOfDay(day, range.from);
  const end = atTimeOfDay(day, range.to);
  const dueAt = new Date(
    start.getTime() + WORK_START_DELAY_MINUTES * MINUTE_MS,
  );
  if (dueAt >= end) return { kind: 'none', reason: 'off' };
  const measured =
    state.stopwatchRunning ||
    state.logs.some((log) => log.endedAt.getTime() > start.getTime());
  if (measured) return { kind: 'none', reason: 'settled' };
  const latest = dueAt.getTime() + WORK_START_WINDOW_MINUTES * MINUTE_MS;
  return planned(
    { dueAt, expiresAt: new Date(Math.min(latest, end.getTime())) },
    now,
  );
}

/** How long after the goal was reached it is still worth saying. */
export const WORK_GOAL_WINDOW_MINUTES = 60;

/**
 * Arbeitsziel erreicht (docs/celebrations.md): when today's measured time
 * reaches the goal, also while the stopwatch is only on its way there
 * (`reachesAt`). Settled once the app showed its moment; quiet on a free
 * day and without a goal.
 */
export function workGoalPlan(
  now: Date,
  state: {
    enabled: boolean;
    dayOff: boolean;
    goal: { reachedAt: Date | null; reachesAt: Date | null } | null;
    celebrated: boolean;
  },
): ReminderPlan {
  if (!state.enabled) return { kind: 'none', reason: 'off' };
  if (state.dayOff) return { kind: 'none', reason: 'day-off' };
  if (state.celebrated) return { kind: 'none', reason: 'settled' };
  const dueAt = state.goal?.reachedAt ?? state.goal?.reachesAt ?? null;
  if (!dueAt) return { kind: 'none', reason: 'off' };
  return planned(
    {
      dueAt,
      expiresAt: new Date(
        dueAt.getTime() + WORK_GOAL_WINDOW_MINUTES * MINUTE_MS,
      ),
    },
    now,
  );
}

/** "4 Std.", "1 Std. 30 Min.", "45 Min.", as the app writes a duration. */
export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} Min.`;
  return rest ? `${hours} Std. ${rest} Min.` : `${hours} Std.`;
}

/** The key the phone remembers a shown reminder by. */
export function reminderKey(
  kind: ReminderKind,
  day: string,
  dueAt: Date,
  id?: string,
): string {
  return kind === 'timer' ? `timer:${id}:${dueAt.getTime()}` : `${kind}:${day}`;
}
