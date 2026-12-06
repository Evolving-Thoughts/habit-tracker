import type { TimerResponse } from "../types/timer";
import { type ItemEntry, type TodayRead } from "./day-entry";
import { arrangeToday, plannedClock } from "./today-agenda";

/*
 * The copy of Heute the Android widgets show (docs/widgets.md), also
 * without a network: the day's open quests and runs in the order Heute
 * shows them, the focus first, then what is done; and the stopwatch.
 * Read by WidgetCopy.parse in frontend/android/.../widgets.
 */

/** "quest:<todoId>" or "run:<occurrenceId>": what a tick in the widget writes. */
export type WidgetRowKey = `quest:${number}` | `run:${number}`;

export type WidgetRow = {
  key: WidgetRowKey;
  title: string;
  /** HH:mm of an appointment or timed daily; null with only the day. */
  time: string | null;
  done: boolean;
};

export type WidgetStopwatch = {
  id: string;
  title: string;
  state: "running" | "paused";
  /** Worked as of `at` (ms on the phone's clock). */
  elapsedMs: number;
  at: number;
};

export type WidgetCopy = {
  account: string;
  date: string;
  /** When the server's answer arrived, ms on the phone's clock. */
  takenAt: number;
  rows: WidgetRow[];
  stopwatch: WidgetStopwatch | null;
};

/** More would not fit a home screen; Heute holds the rest. */
export const WIDGET_ROW_LIMIT = 30;

function rowOf(item: ItemEntry, time: string | null): WidgetRow {
  return {
    key:
      item.kind === "quest" ? `quest:${item.todoId}` : `run:${item.occurrenceId}`,
    title: item.title,
    time,
    done: item.status === "completed",
  };
}

/**
 * Builds the copy from Heute's read and the stopwatch, as of `takenAt`
 * with `nowMinutes` minutes since midnight in Berlin (the focus depends
 * on the clock). Carried-over quests stay out unless the stopwatch holds
 * one; skipped runs and calendar events, which the widget cannot tick,
 * stay out too.
 */
export function widgetCopy(
  account: string,
  read: TodayRead,
  timer: TimerResponse,
  takenAt: number,
  nowMinutes: number,
): WidgetCopy {
  const current = timer.timer;
  const timedKey = current
    ? `${current.kind === "todo" ? "todo" : "habit"}-${current.targetId}`
    : null;
  const agenda = arrangeToday(read, nowMinutes, timedKey);
  const open: WidgetRow[] = [];
  if (agenda.focus)
    open.push(rowOf(agenda.focus, plannedClock(agenda.focus)?.time ?? null));
  for (const entry of agenda.list) {
    if (entry.entry.kind === "event") continue;
    open.push(rowOf(entry.entry, entry.time));
  }
  const done = agenda.resolved
    .filter((item) => item.status === "completed")
    .map((item) => rowOf(item, plannedClock(item)?.time ?? null));
  return {
    account,
    date: read.date,
    takenAt,
    rows: [...open, ...done].slice(0, WIDGET_ROW_LIMIT),
    stopwatch: current
      ? {
          id: current.id,
          title: current.title,
          state: current.state,
          elapsedMs: current.elapsedMilliseconds,
          at: takenAt,
        }
      : null,
  };
}
