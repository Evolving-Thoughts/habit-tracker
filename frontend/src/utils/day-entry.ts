import type {
  DayPlannerGoal,
  DayPlannerItem,
  DayPlannerResponse,
} from "../types/day-planner";
import type { FocusBlockOverride } from "../types/focus-block";
import type { Cue } from "../types/cue";
import type { HistoryPlannedItem } from "../types/history";
import type {
  ChallengeQuestion,
  MonthChallenge,
} from "../types/month-challenge";
import type { Postponed } from "../types/postpone";
import type { StreakProgress } from "../types/streak";
import type { WeekPlanEntry, WeekPlanResponse } from "../types/week-plan";
import type { OrderRef } from "./day-order";

/*
 * One entry on a day, whichever read it came from: Heute's
 * (`GET /day-planner/today`, `todayRead`), the Plan's
 * (`GET /day-planner/plan`, also Heute's other days, `planRead`) or the
 * Kalender's planned rows (`GET /history`). The adapters below turn each
 * response into it; cards, moves, order, drags and Heute's agenda
 * (`today-agenda.ts`) work on the entry only. See docs/day-order.md.
 */

/** Colour and icon are keys from `campaign.ts`. */
export type EntryCampaign = {
  id: number;
  title: string;
  color: string | null;
  icon: string | null;
};

/** A daily's progress: its series by difficulty, its level, or nothing. */
export type EntryStreak = StreakProgress;

type Shared = {
  title: string;
  /** HH:mm of an appointment, timed daily or event; null with only the day. */
  timeOfDay: string | null;
  plannedDurationMinutes: number | null;
  /** The campaign it works towards; null for a loose entry. */
  campaign: EntryCampaign | null;
  /** Open and from an earlier day. */
  isOverdue: boolean;
  /** Heute's and the Kalender's reads carry these; the Plan's has none. */
  categoryName: string | null;
  categoryColor: string | null;
  why: string | null;
  /** Measured today; only Heute's read knows it. */
  workedMinutes: number;
};

/** What only Heute's read knows of a quest or run. */
type TodayFacts = {
  /** Its stored place in today's order; null while never sorted. */
  dayPosition?: number | null;
  /** The goal it counts towards, for the focus card. */
  goal?: DayPlannerGoal | null;
  /** Its own Fokus-Sperre choice (see focus-block.ts). */
  focusBlock?: FocusBlockOverride;
};

export type QuestEntry = Shared & {
  kind: "quest";
  todoId: number;
  status: "pending" | "completed";
  /** The day it is planned for; null in the Questlog. */
  date: string | null;
  /** The server's rule: an open quest can be measured. */
  timerEligible: boolean;
  /** How often it was put off (types/postpone.ts); null while never. */
  postponed?: Postponed | null;
} & TodayFacts;

/** A daily's stored run. */
export type RunEntry = Shared & {
  kind: "run";
  occurrenceId: number;
  habitId: number;
  status: "pending" | "completed" | "skipped" | "cancelled";
  /** The day it stands on; null for one left behind (the Plan). */
  date: string | null;
  /** The last day it may move to; null once it may not move. */
  moveUntil: string | null;
  timerEligible: boolean;
  /** Null where the read carries no series (the Kalender). */
  streak: EntryStreak | null;
  monthChallenge: boolean;
  /** When its Daily happens as a situation (routine-cue.ts); null for none. */
  cue: Cue | null;
} & TodayFacts;

/** A run the schedule only forecasts: nothing stored yet. */
export type ForecastEntry = Shared & {
  kind: "forecast";
  habitId: number;
  status: "pending";
  /** Its day; null for one left behind. */
  date: string | null;
  streak: EntryStreak | null;
  monthChallenge: boolean;
  cue: Cue | null;
};

/** A Google event: read only, it keeps its time but holds a place in the order. */
export type EventEntry = Shared & {
  kind: "event";
  eventId: number;
  /** Ticked off in the app (never in Google). */
  status: "pending" | "completed";
  date: string;
  start: string;
  end: string;
  /** Its stored place on Heute; the Plan's read sorts it on the server. */
  dayPosition: number | null;
};

export type DayEntry = QuestEntry | RunEntry | ForecastEntry | EventEntry;

/** The person's own open work: a quest or a stored run. */
export type ItemEntry = QuestEntry | RunEntry;

/** A day of the Plan's read: open entries in its order, then the resolved ones. */
export type EntryDay = { date: string; entries: DayEntry[] };

/** The Plan's read as entries (`planRead`). */
export type PlanRead = {
  startDate: string;
  endDate: string;
  today: string;
  days: EntryDay[];
  /** Open from an earlier day (Liegen geblieben), earliest first. */
  overdue: DayEntry[];
};

/**
 * Heute's read as entries (`todayRead`): the day's quests and runs in the
 * server's order (open ones from earlier days among them), then its Google
 * events; `arrangeToday` puts the events at their places in the order.
 */
export type TodayRead = {
  date: string;
  entries: DayEntry[];
  workedMinutes: number;
  questHours: DayPlannerResponse["questHours"];
  /** This month's running Monats-Challenge, for its run's line and evening place. */
  monthChallenge: MonthChallenge | null;
  /** A closed challenge on a Daily made for it, asking "in den Alltag übernehmen?". */
  challengeQuestion: ChallengeQuestion | null;
};

/**
 * The one key of an entry: its `data-focus-key`, its list key and its
 * write key. A forecast or event is told apart by its day, since the same
 * daily or event can stand on several days of the Plan.
 */
export function entryKey(entry: DayEntry): string {
  switch (entry.kind) {
    case "quest":
      return `todo-${entry.todoId}`;
    case "run":
      return `habit-${entry.occurrenceId}`;
    case "forecast":
      return `forecast-${entry.habitId}-${entry.date ?? "overdue"}`;
    case "event":
      return `event-${entry.eventId}-${entry.date}`;
  }
}

/**
 * How the server names an entry in a day's order (`PUT /day-planner/order`);
 * a forecast by its daily and its day.
 */
export function orderRef(entry: DayEntry): OrderRef {
  switch (entry.kind) {
    case "quest":
      return { type: "todo", id: entry.todoId };
    case "run":
      return { type: "habit", id: entry.occurrenceId };
    case "event":
      return { type: "event", id: entry.eventId };
    case "forecast":
      return { type: "forecast", id: entry.habitId, date: entry.date ?? "" };
  }
}

/** A quest or stored run, open or not: the person's own work. */
export function isItem(entry: DayEntry): entry is ItemEntry {
  return entry.kind === "quest" || entry.kind === "run";
}

/** An open quest or stored run: what ticks, moves and sorts. */
export function isOpenItem(entry: DayEntry): entry is ItemEntry {
  return (
    (entry.kind === "quest" || entry.kind === "run") &&
    entry.status === "pending"
  );
}

/**
 * The one window rule of a daily's run: it may lie on `date` from today
 * until its `moveUntil`; without one it stays where it is.
 */
export function withinWindow(
  run: { moveUntil: string | null },
  date: string,
  today: string,
): boolean {
  return date >= today && run.moveUntil !== null && date <= run.moveUntil;
}

/* The adapters */

const NOTHING_MORE = {
  categoryName: null,
  categoryColor: null,
  why: null,
  workedMinutes: 0,
};

/** An item of Heute's read. */
export function plannerEntry(item: DayPlannerItem): ItemEntry {
  const shared: Shared = {
    title: item.title,
    timeOfDay: item.timeOfDay,
    plannedDurationMinutes: item.plannedDurationMinutes,
    campaign: item.campaign,
    isOverdue: item.isOverdue,
    categoryName: item.categoryName,
    categoryColor: item.categoryColor,
    why: item.why,
    workedMinutes: item.workedMinutes,
  };
  const today: TodayFacts = {
    dayPosition: item.dayPosition ?? null,
    goal: item.goal,
    focusBlock: item.focusBlock,
  };
  if (item.type === "todo")
    return {
      ...shared,
      ...today,
      kind: "quest",
      todoId: item.todoId,
      status: item.status,
      date: item.scheduledDate,
      timerEligible: item.timerEligible,
      postponed: item.postponed ?? null,
    };
  return {
    ...shared,
    ...today,
    kind: "run",
    occurrenceId: item.occurrenceId,
    habitId: item.habitId,
    status: item.status,
    date: item.scheduledDate,
    moveUntil: item.moveUntil,
    timerEligible: item.timerEligible,
    streak: item.streak,
    monthChallenge: !!item.monthChallenge,
    cue: item.cue ?? null,
  };
}

/** A Google event of Heute's read, at `timeOfDay` on Berlin's clock. */
export function plannerEventEntry(
  event: DayPlannerResponse["externalEvents"][number],
  date: string,
  timeOfDay: string,
): EventEntry {
  return {
    ...NOTHING_MORE,
    kind: "event",
    eventId: event.id,
    title: event.title,
    status: event.done ? "completed" : "pending",
    date,
    start: event.start,
    end: event.end,
    timeOfDay,
    plannedDurationMinutes: null,
    campaign: null,
    isOverdue: false,
    dayPosition: event.dayPosition,
  };
}

const berlinClock = new Intl.DateTimeFormat("de-DE", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Berlin",
});

/**
 * Heute's whole read as entries: its items in the server's order, then its
 * Google events, each at its start on Berlin's clock.
 */
export function todayRead(planner: DayPlannerResponse): TodayRead {
  return {
    date: planner.date,
    entries: [
      ...planner.items.map(plannerEntry),
      ...planner.externalEvents.map((event) =>
        plannerEventEntry(
          event,
          planner.date,
          berlinClock.format(new Date(event.start)),
        ),
      ),
    ],
    workedMinutes: planner.workedMinutes,
    questHours: planner.questHours,
    monthChallenge: planner.monthChallenge ?? null,
    challengeQuestion: planner.challengeQuestion ?? null,
  };
}

/**
 * An entry of the Plan's read in the column of `date` (null: left behind).
 * A quest keeps its own day and can be measured while open (the server's
 * rule; the read carries no flag for quests); a run carries the flag.
 */
export function planEntry(entry: WeekPlanEntry, date: string | null): DayEntry {
  const shared: Shared = {
    ...NOTHING_MORE,
    title: entry.title,
    timeOfDay: entry.timeOfDay,
    plannedDurationMinutes: entry.plannedDurationMinutes,
    campaign: entry.campaign,
    isOverdue: entry.isOverdue,
  };
  if (entry.type === "todo")
    return {
      ...shared,
      kind: "quest",
      todoId: entry.todoId,
      status: entry.status,
      date: entry.scheduledDate,
      timerEligible: entry.status === "pending",
      postponed: entry.postponed ?? null,
    };
  if (entry.type === "event")
    return {
      ...shared,
      kind: "event",
      eventId: entry.eventId,
      status: entry.status,
      date: date ?? "",
      start: entry.start,
      end: entry.end,
      dayPosition: null,
    };
  if (entry.occurrenceId === null)
    return {
      ...shared,
      kind: "forecast",
      habitId: entry.habitId,
      status: "pending",
      date,
      streak: entry.streak,
      monthChallenge: !!entry.monthChallenge,
      cue: entry.cue ?? null,
    };
  return {
    ...shared,
    kind: "run",
    occurrenceId: entry.occurrenceId,
    habitId: entry.habitId,
    status: entry.status,
    date,
    moveUntil: entry.moveUntil,
    timerEligible: entry.timerEligible,
    streak: entry.streak,
    monthChallenge: !!entry.monthChallenge,
    cue: entry.cue ?? null,
  };
}

/** The Plan's whole read as entries: every day's, and what was left behind. */
export function planRead(plan: WeekPlanResponse): PlanRead {
  return {
    startDate: plan.startDate,
    endDate: plan.endDate,
    today: plan.today,
    days: plan.days.map((day) => ({
      date: day.date,
      entries: day.entries.map((entry) => planEntry(entry, day.date)),
    })),
    overdue: plan.overdue.map((entry) => planEntry(entry, null)),
  };
}

/**
 * A planned row of the Kalender, on the day it was scheduled for. Its read
 * carries no stopwatch flag, so the server's rule for the Plan applies: an
 * open quest, a stored run due by today. Null for a row without its quest
 * or daily.
 */
export function historyEntry(
  item: HistoryPlannedItem,
  today: string,
): DayEntry | null {
  const shared: Shared = {
    title: item.title,
    timeOfDay: item.timeOfDay,
    plannedDurationMinutes: item.plannedDurationMinutes,
    campaign: item.campaign,
    isOverdue: item.isOverdue,
    categoryName: item.categoryName,
    categoryColor: item.categoryColor,
    why: item.why,
    workedMinutes: 0,
  };
  if (item.type === "todo")
    return item.id === null
      ? null
      : {
          ...shared,
          kind: "quest",
          todoId: item.id,
          status: "pending",
          date: item.scheduledDate,
          timerEligible: true,
          postponed: item.postponed ?? null,
        };
  if (item.habitId === null) return null;
  if (item.id === null)
    return {
      ...shared,
      kind: "forecast",
      habitId: item.habitId,
      status: "pending",
      date: item.scheduledDate,
      streak: null,
      monthChallenge: false,
      cue: item.cue ?? null,
    };
  return {
    ...shared,
    kind: "run",
    occurrenceId: item.id,
    habitId: item.habitId,
    status: "pending",
    date: item.scheduledDate,
    moveUntil: item.moveUntil,
    timerEligible: item.date <= today,
    streak: null,
    monthChallenge: false,
    cue: item.cue ?? null,
  };
}

/**
 * The read with the Google event `eventId` ticked off or open again,
 * shown before the server answers: in Heute's read its event, in the
 * Plan's read every day it stands on.
 */
export function withEventDone<T extends TodayRead | PlanRead>(
  read: T,
  eventId: number,
  done: boolean,
): T {
  const status = done ? "completed" : "pending";
  const ticked = (entries: readonly DayEntry[]) =>
    entries.map((entry) =>
      entry.kind === "event" && entry.eventId === eventId
        ? { ...entry, status }
        : entry,
    );
  if ("entries" in read) return { ...read, entries: ticked(read.entries) };
  return {
    ...read,
    days: read.days.map((day) => ({ ...day, entries: ticked(day.entries) })),
  };
}

/* Drag data: the one place that writes and reads what a dragged card carries. */

/** What a dragged card names, read back by `dragOf`. */
export type DragRef =
  | { kind: "quest"; todoId: number }
  | { kind: "run"; occurrenceId: number }
  | { kind: "event"; eventId: number }
  | { kind: "forecast"; habitId: number; date: string; title: string };

/** Every card that drags carries its key here; lists sort by it. */
export const DRAGGABLE = "[data-sort-key]";

/**
 * Whether an entry drags: an open quest or stored run, a Google event on a
 * day from today on (its time stays), a forecast on a later day (its place
 * waits for its day). Done entries and the past stay put.
 */
export function drags(entry: DayEntry, today: string): boolean {
  if (entry.status !== "pending") return false;
  if (entry.kind === "event") return entry.date >= today;
  if (entry.kind === "forecast") return !!entry.date && entry.date > today;
  return true;
}

/**
 * The attributes a card carries for dragging (bound with `v-bind`): its
 * key (`DRAGGABLE`) and what it is; none for an entry that does not drag.
 */
export function dragData(
  entry: DayEntry,
  today: string,
): Record<string, string | number> {
  if (!drags(entry, today)) return {};
  const key = { "data-sort-key": entryKey(entry) };
  switch (entry.kind) {
    case "quest":
      return { ...key, "data-todo-id": entry.todoId };
    case "run":
      return { ...key, "data-run-id": entry.occurrenceId };
    case "event":
      return { ...key, "data-event-id": entry.eventId };
    case "forecast":
      return {
        ...key,
        "data-forecast-id": entry.habitId,
        "data-forecast-date": entry.date ?? "",
        "data-title": entry.title,
      };
  }
}

/** What a dragged card carries (`dragData`); null for anything else. */
export function dragOf(card: HTMLElement): DragRef | null {
  const { dataset } = card;
  const habitId = Number(dataset.forecastId);
  if (habitId)
    return {
      kind: "forecast",
      habitId,
      date: dataset.forecastDate ?? "",
      title: dataset.title ?? "",
    };
  const eventId = Number(dataset.eventId);
  if (eventId) return { kind: "event", eventId };
  const occurrenceId = Number(dataset.runId);
  if (occurrenceId) return { kind: "run", occurrenceId };
  const todoId = Number(dataset.todoId);
  return todoId ? { kind: "quest", todoId } : null;
}

/** Whether `entry` is the one a drag names. */
export function isDragged(entry: DayEntry, drag: DragRef): boolean {
  switch (drag.kind) {
    case "quest":
      return entry.kind === "quest" && entry.todoId === drag.todoId;
    case "run":
      return entry.kind === "run" && entry.occurrenceId === drag.occurrenceId;
    case "event":
      return entry.kind === "event" && entry.eventId === drag.eventId;
    case "forecast":
      return (
        entry.kind === "forecast" &&
        entry.habitId === drag.habitId &&
        entry.date === drag.date
      );
  }
}
