import type { Timer } from "../types/timer";
import type {
  Campaign,
  HistoryDayWork,
  HistoryItem,
  HistoryPlannedItem,
  HistoryWorkLog,
} from "../types/history";
import {
  APP_TIME_ZONE,
  addDays,
  formatTimeForGermanDisplay,
  fromLocalInput,
  getCurrentDateInTimeZone,
} from "./date";
import { formatDuration } from "./today-agenda";

export { formatDuration };

/**
 * The day calendar (`DayCalendar.vue`): one column per day where what is
 * planned and what was measured (the Logbuch) share one hour axis. Positions
 * are minutes after midnight on the Berlin wall clock, which is what the
 * hour lines are labelled with.
 */
const DAY_MINUTES = 24 * 60;
/** How long an appointment without a duration takes on the axis. */
const DEFAULT_APPOINTMENT_MINUTES = 30;
/** One hour of the axis, in rem. */
export const HOUR_REM = 4;
/** No block is drawn smaller than a tap target (2.75rem) and its 1px margins. */
export const MIN_BLOCK_MINUTES = ((2.75 + 0.125) / HOUR_REM) * 60;
/** A completion is a moment, not a stretch: a mark of 1.5rem and its margins. */
export const DONE_MARK_MINUTES = ((1.5 + 0.125) / HOUR_REM) * 60;
/**
 * One line of a Logbuch label (the title at 0.8125rem and line height 1.2,
 * with a little air), in rem. A shorter stretch is still drawn this high, so
 * its name stays readable; its campaign stripe keeps the real length.
 */
export const LOG_LINE_REM = 1.375;
/** Stretches shorter than this are drawn one line high: about 21 minutes. */
export const LOG_LINE_MINUTES = (LOG_LINE_REM / HOUR_REM) * 60;
/** Title and times on two lines need 2rem of the axis: half an hour. */
export const LOG_FULL_MINUTES = (2 / HOUR_REM) * 60;
/**
 * How a Logbuch block labels itself, by its length:
 * - "full": title and times on two lines (and the campaign chip, if it fits);
 * - "line": one line, "Titel · 25 Min.", inside its real height;
 * - "chip": one line drawn higher than the stretch, the stripe its real length.
 */
export type LogLabelMode = "full" | "line" | "chip";
export function logLabelMode(minutes: number): LogLabelMode {
  if (minutes < LOG_LINE_MINUTES) return "chip";
  return minutes < LOG_FULL_MINUTES ? "line" : "full";
}
/**
 * The axis runs from early morning to midnight; an entry before six pulls
 * it back to that entry's full hour.
 */
export const DEFAULT_HOURS = { from: 6, to: 24 } as const;
/** A dragged edge of a Logbuch block snaps to this many minutes. */
export const SNAP_MINUTES = 5;

export type AxisBlock = {
  key: string;
  start: number;
  end: number;
  /** Minutes the block takes on the axis at least; the lane's own by default. */
  minLength?: number;
};
export type Placed<T> = T & { column: number; columns: number };

export type PlanBlock = AxisBlock & {
  title: string;
  /** "09:30" or "09:30–10:15"; for a completion the time it was ticked off. */
  time: string;
  /** "done" marks the moment something without a planned time was ticked off. */
  source: "appointment" | "event" | "done";
  /**
   * An own open quest's appointment: its block drags in the calendar to
   * move the time or, by its bottom edge, change its Soll (docs/timebox.md).
   */
  todoId?: number;
};

/** Where a block ends as drawn: a short one still takes its least room. */
export function drawnEnd(
  block: AxisBlock,
  minLength = MIN_BLOCK_MINUTES,
): number {
  return Math.max(block.end, block.start + (block.minLength ?? minLength));
}
/**
 * A stretch of the Logbuch. `live` is the stopwatch's running stretch: it
 * ends now and grows, its start drags (moving the stopwatch's start), its
 * end does not.
 */
export type LogBlock = AxisBlock & { log: HistoryWorkLog; live?: boolean };
/** Everything of a day on its one column: the plan and the Logbuch. */
export type CalendarBlock =
  | (PlanBlock & { kind: "plan" })
  | (LogBlock & { kind: "log" });

type PlannedDay = {
  date: string;
  items: HistoryItem[];
  planned?: HistoryPlannedItem[];
  work?: HistoryDayWork;
  external?: { id: number; title: string; start: string; end: string }[];
};

const clockMinutes = (time: string): number => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
};

/** Where an instant lies on the axis of `date`: 0 before it, 1440 after it. */
export function minuteOfDay(instant: string, date: string): number {
  const day = getCurrentDateInTimeZone(APP_TIME_ZONE, new Date(instant));
  if (day < date) return 0;
  if (day > date) return DAY_MINUTES;
  return clockMinutes(formatTimeForGermanDisplay(instant));
}

/** "2 Std. 15 Min." in a narrow space: "2:15 h". */
export function compactDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")} h`;
}

/** "09:10–09:35" of a stretch, with its real times even across midnight. */
export function logTimes(log: HistoryWorkLog): string {
  return `${formatTimeForGermanDisplay(log.startedAt)}–${formatTimeForGermanDisplay(log.endedAt)}`;
}

/** The whole stretch in words, for screen readers. */
export function logLabel(log: HistoryWorkLog): string {
  const parts = [
    log.title,
    `${formatTimeForGermanDisplay(log.startedAt)} bis ${formatTimeForGermanDisplay(log.endedAt)}`,
    formatDuration(log.minutes),
    log.campaign ? `Kampagne ${log.campaign.title}` : "ohne Kampagne",
  ];
  return parts.join(", ");
}

/**
 * The day's appointments, timed dailies and calendar events, and the moments
 * the rest was ticked off. Skipped runs did not happen. A completion with a
 * planned time stands as its appointment; one without stands as a small mark
 * at the time it was done, so a quest ticked off at 05:37 is on the axis.
 */
export function planBlocks(day: PlannedDay): PlanBlock[] {
  const timed = (
    key: string,
    title: string,
    timeOfDay: string,
    minutes: number | null,
  ): PlanBlock => {
    const start = clockMinutes(timeOfDay);
    return {
      key,
      title,
      time: timeOfDay.slice(0, 5),
      source: "appointment",
      start,
      end: Math.min(DAY_MINUTES, start + (minutes ?? DEFAULT_APPOINTMENT_MINUTES)),
    };
  };
  const measured = new Set((day.work?.logs ?? []).map((log) =>
    log.todoId !== null ? `todo-${log.todoId}` : `habit-${log.occurrenceId}`,
  ));
  const items = day.items.filter((item) => !measured.has(`${item.type}-${item.id}`));
  return [
    ...items.flatMap((item) =>
      item.timeOfDay && item.status === "completed"
        ? [
            timed(
              `item:${item.type}-${item.id}`,
              item.title,
              item.timeOfDay,
              item.plannedDurationMinutes,
            ),
          ]
        : [],
    ),
    ...(day.planned ?? []).flatMap((item) =>
      item.timeOfDay
        ? [
            {
              ...timed(
                `planned:${item.key}`,
                item.title,
                item.timeOfDay,
                item.plannedDurationMinutes,
              ),
              ...(item.type === "todo" && item.id !== null
                ? { todoId: item.id }
                : {}),
            },
          ]
        : [],
    ),
    ...(day.external ?? []).map((event) => ({
      key: `event:${event.id}`,
      title: event.title,
      time: `${formatTimeForGermanDisplay(event.start)}–${formatTimeForGermanDisplay(event.end)}`,
      source: "event" as const,
      start: minuteOfDay(event.start, day.date),
      end: minuteOfDay(event.end, day.date),
    })),
    ...doneMarks({ ...day, items }),
  ];
}

/**
 * Completions without a planned time, as marks at the time they were ticked
 * off. Marks close together stack below each other instead of sharing the
 * lane's width, so each keeps a readable title; the time stays in the label.
 */
function doneMarks(day: PlannedDay): PlanBlock[] {
  const marks = day.items
    .flatMap((item) =>
      item.status === "completed" && !item.timeOfDay && item.resolvedAt
        ? [{ item, at: minuteOfDay(item.resolvedAt, day.date) }]
        : [],
    )
    .sort((a, b) => a.at - b.at);
  let free = -Infinity;
  return marks.map(({ item, at }) => {
    const start = Math.max(at, free);
    free = start + DONE_MARK_MINUTES;
    return {
      key: `done:${item.type}-${item.id}`,
      title: item.title,
      time: formatTimeForGermanDisplay(item.resolvedAt!),
      source: "done" as const,
      start,
      end: start,
      minLength: DONE_MARK_MINUTES,
    };
  });
}

/**
 * The day's stretches, cut to the day. Each takes at least one line of room,
 * so short stretches next to each other stand side by side, each with its
 * readable label, instead of on top of each other.
 */
export function logBlocks(work: HistoryDayWork, date: string): LogBlock[] {
  return (work.logs ?? []).map((log) => {
    const start = minuteOfDay(log.startedAt, date);
    // The repeated hour in autumn can make the wall clock run backwards.
    const end = Math.max(start, minuteOfDay(log.endedAt, date));
    return { key: `log:${log.id}`, log, start, end, minLength: LOG_LINE_MINUTES };
  });
}

/**
 * The stopwatch's running stretch, as the Logbuch shows it until a log
 * takes its place: from `runningSince` to `now`, under the stopwatch's
 * title. `replaces` is the log the stretch already holds (a block resumed
 * within a minute), which the Logbuch then leaves out. Null unless running.
 */
export type LiveStretch = {
  timerId: string;
  log: HistoryWorkLog;
  replaces: number | null;
};
export function liveStretch(
  timer: Timer | null,
  now: Date,
  campaign: Campaign | null,
): LiveStretch | null {
  if (!timer || timer.state !== "running" || !timer.runningSince) return null;
  const started = Date.parse(timer.runningSince);
  if (Number.isNaN(started)) return null;
  const ended = Math.max(started, now.getTime());
  return {
    timerId: timer.id,
    replaces: timer.runningLogId,
    log: {
      id: timer.runningLogId ?? -1,
      title: timer.title,
      startedAt: timer.runningSince,
      endedAt: new Date(ended).toISOString(),
      minutes: Math.round((ended - started) / 60_000),
      source: "timer",
      todoId: timer.kind === "todo" ? timer.targetId : null,
      occurrenceId: timer.kind === "occurrence" ? timer.targetId : null,
      habitId: null,
      campaign,
    },
  };
}

/**
 * The running stretch on the axis of `date`, up to `latest` (now on today,
 * midnight on a day it began before). Null on a day before it began.
 */
export function liveBlock(
  stretch: LiveStretch,
  date: string,
  latest: number,
): LogBlock | null {
  const start = minuteOfDay(stretch.log.startedAt, date);
  if (start >= DAY_MINUTES) return null;
  return {
    key: "live",
    log: stretch.log,
    start,
    end: Math.max(start, Math.min(latest, DAY_MINUTES)),
    minLength: LOG_LINE_MINUTES,
    live: true,
  };
}

/** The running stretch in words, for screen readers. */
export function liveLabel(log: HistoryWorkLog): string {
  return [
    log.title,
    `läuft seit ${formatTimeForGermanDisplay(log.startedAt)}`,
    formatDuration(log.minutes),
    log.campaign ? `Kampagne ${log.campaign.title}` : "ohne Kampagne",
  ].join(", ");
}

/**
 * Places blocks that share time side by side. Each block takes at least
 * `minLength` minutes of room, so a short one never hides under its
 * neighbour; blocks that touch through a chain share the same columns.
 */
export function layoutLane<T extends AxisBlock>(
  blocks: T[],
  minLength = MIN_BLOCK_MINUTES,
): Placed<T>[] {
  const sorted = [...blocks].sort(
    (a, b) => a.start - b.start || b.end - a.end || a.key.localeCompare(b.key),
  );
  const placed: Placed<T>[] = [];
  let group: Placed<T>[] = [];
  let columnEnds: number[] = [];
  let groupEnd = -Infinity;
  const close = () => {
    for (const block of group) block.columns = columnEnds.length;
  };
  for (const block of sorted) {
    const reach = drawnEnd(block, minLength);
    if (block.start >= groupEnd) {
      close();
      group = [];
      columnEnds = [];
    }
    let column = columnEnds.findIndex((end) => end <= block.start);
    if (column === -1) column = columnEnds.length;
    columnEnds[column] = reach;
    const item = { ...block, column, columns: 1 };
    group.push(item);
    placed.push(item);
    groupEnd = Math.max(groupEnd, reach);
  }
  close();
  return placed;
}

/**
 * The hours the axis shows: from early morning (6) to midnight, starting
 * earlier at the full hour of an earlier planned item, stretch or
 * completion. The column scrolls, so the whole day fits without squeezing.
 */
export function axisHours(
  blocks: AxisBlock[],
  minLength = MIN_BLOCK_MINUTES,
): { from: number; to: number } {
  const starts = blocks.map((block) => block.start);
  const ends = blocks.map((block) => drawnEnd(block, minLength));
  return {
    from: Math.max(
      0,
      Math.min(DEFAULT_HOURS.from, Math.floor(Math.min(...starts) / 60)),
    ),
    to: Math.min(
      24,
      Math.max(DEFAULT_HOURS.to, Math.ceil(Math.max(...ends) / 60)),
    ),
  };
}

/** The day's plan and Logbuch on one column, overlapping blocks side by side. */
export function calendarBlocks(
  plan: PlanBlock[],
  logs: LogBlock[],
): Placed<CalendarBlock>[] {
  return layoutLane<CalendarBlock>([
    ...plan.map((block) => ({ ...block, kind: "plan" as const })),
    ...logs.map((block) => ({ ...block, kind: "log" as const })),
  ]);
}

/** "09:05" for minutes after midnight; 1440 is "24:00". */
export function clockLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The instant of a Berlin wall time on `date`; 1440 is the next midnight. */
export function wallTime(date: string, minutes: number): string | null {
  const day = minutes >= DAY_MINUTES ? addDays(date, 1) : date;
  return fromLocalInput(`${day}T${clockLabel(minutes % DAY_MINUTES)}`);
}

/**
 * Where a dragged edge of a Logbuch block may go: on the 5-minute grid,
 * never past the other edge (a block keeps at least one step), never before
 * midnight and never after `latest` (now, on today: nothing is measured in
 * the future).
 */
export function resizedEdge(
  edge: "start" | "end",
  proposed: number,
  block: { start: number; end: number },
  latest: number,
): number {
  const snapped = Math.round(proposed / SNAP_MINUTES) * SNAP_MINUTES;
  if (edge === "start")
    return Math.max(0, Math.min(snapped, block.end - SNAP_MINUTES));
  const ceiling = Math.min(DAY_MINUTES, latest);
  return Math.max(block.start + SNAP_MINUTES, Math.min(snapped, ceiling));
}
