/**
 * Test data: one builder per API response, each with full valid defaults
 * and overrides by partial. A new DTO field gets its default here once,
 * not in every spec. Only specs import this folder; it is never bundled.
 */
import type {
  DayPlannerHabitItem,
  DayPlannerResponse,
  DayPlannerTodoItem,
} from "../types/day-planner";
import type { HabitResponse } from "../types/habit";
import type { MonthChallenge } from "../types/month-challenge";
import type { HistoryItem, HistoryPlannedItem } from "../types/history";
import type { TodoResponse } from "../types/todo";
import type { HierarchyTodo, TodoProgress } from "../types/todo-hierarchy";
import type {
  WeekPlanEventEntry,
  WeekPlanHabitEntry,
  WeekPlanTodoEntry,
} from "../types/week-plan";

/** A Daily without a series yet. */
const NO_STREAK = { current: 0, best: 0, unit: "runs" as const };

/** A quest as `GET /todos/:id` answers it: open, loose, without a day. */
export function aTodo(overrides: Partial<TodoResponse> = {}): TodoResponse {
  const id = overrides.id ?? 1;
  return {
    id,
    title: `Quest ${id}`,
    parentId: null,
    categoryId: null,
    why: null,
    inheritedWhy: null,
    campaign: null,
    isCampaign: false,
    completed: false,
    completedAt: null,
    scheduledDate: null,
    timeOfDay: null,
    plannedDurationMinutes: null,
    timerEligible: true,
    blocked: false,
    setAsideAt: null,
    periodStart: null,
    periodEnd: null,
    goalHabitId: null,
    goalTarget: null,
    weeklyTargetMinutes: null,
    color: null,
    icon: null,
    targetDate: null,
    targetKind: null,
    createdOn: "2026-10-01",
    ...overrides,
  };
}

/** Progress of a quest without quests below it. */
export const NO_PROGRESS: TodoProgress = {
  mode: "count",
  completed: 0,
  total: 0,
  percentage: 0,
  knownDurationMinutes: 0,
  todoCount: 0,
  doneCount: 0,
};

/**
 * A quest as `GET /todos/hierarchy` answers it, nobody working on it. A
 * top-level quest with a colour (or one other quests name as parent) counts
 * as a campaign; pass `campaign` where a view reads it.
 */
export function aHierarchyTodo(
  overrides: Partial<HierarchyTodo> = {},
): HierarchyTodo {
  return {
    ...aTodo(overrides),
    inProgress: false,
    progress: NO_PROGRESS,
    ...overrides,
  };
}

/** A Daily as `GET /habits/:id` answers it: active, without a schedule. */
export function aHabit(overrides: Partial<HabitResponse> = {}): HabitResponse {
  return {
    id: 10,
    title: "Joggen",
    categoryId: null,
    why: null,
    campaignId: null,
    campaign: null,
    inheritedWhy: null,
    cueHabitId: null,
    cueText: null,
    cueHabit: null,
    followers: [],
    isActive: true,
    plannedDurationMinutes: null,
    timeOfDay: null,
    timerOccurrenceId: null,
    timerDurationMinutes: null,
    currentSchedule: null,
    upcomingSchedule: null,
    streak: NO_STREAK,
    inChallenge: null,
    ...overrides,
  };
}

/** A Monats-Challenge on Sport, running on its 12th day of November 2026. */
export function aMonthChallenge(
  overrides: Partial<MonthChallenge> = {},
): MonthChallenge {
  return {
    id: 1,
    month: "2026-11",
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    habitId: 7,
    title: "Sport",
    reminderTime: "19:00",
    status: "running",
    endedAt: null,
    day: 12,
    days: 30,
    done: 11,
    missed: 1,
    remaining: 18,
    total: 30,
    percent: 36,
    todayRun: "done",
    todayOccurrenceId: null,
    createdHabit: false,
    adoption: null,
    needsAnswer: false,
    ...overrides,
  };
}

const PLANNER_CONTEXT = {
  categoryName: null,
  categoryColor: null,
  timeOfDay: null,
  why: null,
  goal: null,
  campaign: null,
  workedMinutes: 0,
};

/** A quest on Heute (`GET /day-planner/today`): open, 30 minutes Soll. */
export function aPlannerTodo(
  overrides: Partial<DayPlannerTodoItem> = {},
): DayPlannerTodoItem {
  return {
    ...PLANNER_CONTEXT,
    type: "todo",
    todoId: 1,
    title: "NestJS lernen",
    status: "pending",
    scheduledDate: "2026-10-02",
    completedAt: null,
    plannedDurationMinutes: 30,
    isOverdue: false,
    timerEligible: true,
    ...overrides,
  };
}

/** A Daily's run on Heute: open, on its own day, without a Soll. */
export function aPlannerHabit(
  overrides: Partial<DayPlannerHabitItem> = {},
): DayPlannerHabitItem {
  return {
    ...PLANNER_CONTEXT,
    type: "habit",
    occurrenceId: 20,
    habitId: 10,
    cue: null,
    title: "Joggen",
    status: "pending",
    scheduledDate: "2026-10-02",
    plannedDurationMinutes: null,
    moveUntil: null,
    scheduleType: "interval",
    isOverdue: false,
    timerEligible: true,
    streak: NO_STREAK,
    ...overrides,
  };
}

/** Heute without measured quest time and without a weekly goal. */
export const NO_QUEST_HOURS = {
  todayMinutes: 0,
  weekMinutes: 0,
  weeklyTargetMinutes: null,
};

/** Heute of 2 October 2026 with the given items and nothing else. */
export function aDayPlanner(
  overrides: Partial<DayPlannerResponse> = {},
): DayPlannerResponse {
  return {
    date: "2026-10-02",
    items: [],
    externalEvents: [],
    workedMinutes: 0,
    questHours: NO_QUEST_HOURS,
    workGoal: null,
    challengeQuestion: null,
    campaignDates: [],
    campaignQuestion: null,
    ...overrides,
  };
}

const WEEK_ENTRY_CONTEXT = {
  timeOfDay: null,
  plannedDurationMinutes: null,
  campaign: null,
  isOverdue: false,
  dayPosition: null,
  categoryName: null,
  categoryColor: null,
  why: null,
};

/** A quest on the Plan (`GET /day-planner/plan`), titled after its id. */
export function aWeekTodoEntry(
  overrides: Partial<WeekPlanTodoEntry> = {},
): WeekPlanTodoEntry {
  const todoId = overrides.todoId ?? 1;
  return {
    ...WEEK_ENTRY_CONTEXT,
    type: "todo",
    todoId,
    title: `Quest ${todoId}`,
    status: "pending",
    scheduledDate: "2026-11-17",
    completedAt: null,
    timerEligible: true,
    ...overrides,
  };
}

/** A stored, open run of a Daily on the Plan that may not move. */
export function aWeekHabitEntry(
  overrides: Partial<WeekPlanHabitEntry> = {},
): WeekPlanHabitEntry {
  return {
    ...WEEK_ENTRY_CONTEXT,
    type: "habit",
    habitId: 5,
    occurrenceId: 9,
    title: "Laufen",
    status: "pending",
    scheduledDate: "2026-11-17",
    moveUntil: null,
    scheduleType: "interval",
    timerEligible: false,
    streak: NO_STREAK,
    cue: null,
    ...overrides,
  };
}

/** A Google event on the Plan, 10 to 11 o'clock UTC on 18 November 2026. */
export function aWeekEventEntry(
  overrides: Partial<WeekPlanEventEntry> = {},
): WeekPlanEventEntry {
  const eventId = overrides.eventId ?? 1;
  return {
    ...WEEK_ENTRY_CONTEXT,
    type: "event",
    eventId,
    title: `Termin ${eventId}`,
    status: "pending",
    start: "2026-11-18T10:00:00Z",
    end: "2026-11-18T11:00:00Z",
    ...overrides,
  };
}

const HISTORY_CONTEXT = {
  categoryName: null,
  categoryColor: null,
  why: null,
  campaign: null,
  timeOfDay: null,
  cue: null,
  plannedDurationMinutes: null,
};

/** A quest done on 7 October 2026, its planned day, as the Kalender reads it. */
export function aHistoryItem(overrides: Partial<HistoryItem> = {}): HistoryItem {
  const id = overrides.id ?? 1;
  return {
    ...HISTORY_CONTEXT,
    type: "todo",
    id,
    habitId: null,
    title: `Quest ${id}`,
    status: "completed",
    date: "2026-10-07",
    scheduledDate: "2026-10-07",
    resolvedAt: null,
    deleted: false,
    ...overrides,
  };
}

/** An open quest planned for 28 November 2026, as the Kalender reads it. */
export function aPlannedItem(
  overrides: Partial<HistoryPlannedItem> = {},
): HistoryPlannedItem {
  const id = overrides.id ?? 1;
  return {
    ...HISTORY_CONTEXT,
    key: `todo-${id}`,
    type: "todo",
    id,
    habitId: null,
    title: `Quest ${id}`,
    date: "2026-11-28",
    scheduledDate: "2026-11-28",
    isOverdue: false,
    moveUntil: null,
    timerEligible: true,
    streak: null,
    monthChallenge: false,
    ...overrides,
  };
}
