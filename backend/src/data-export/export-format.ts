import {
  DAY_OCCASIONS,
  MAX_WORK_GOAL_MINUTES,
} from '../celebrations/celebration-rules';
import { DAY_BEST_MAX_LENGTH } from '../day-bests/day-best.entities';
import {
  FOCUS_BLOCK_MODES,
  FOCUS_BLOCK_OVERRIDES,
  FOCUS_ENTRY_KINDS,
  FOCUS_LIST_MODES,
  FOCUS_LISTS,
  FOCUS_TRIGGERS,
} from '../focus-blocks/focus-block-rules';
import { HabitOccurrenceStatus } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { HabitScheduleType } from '../habits/enums/habit-schedule-type.enum';
import { MissedOccurrencePolicy } from '../habits/enums/missed-occurrence-policy.enum';
import { Weekday } from '../habits/enums/weekday.enum';
import {
  DIFFICULTIES,
  PROGRESS_MODES,
  PROGRESS_REASONS,
} from '../habits/progress/progress-rules';
import { ADOPTIONS } from '../month-challenges/challenge-rules';
import {
  CAMPAIGN_COLORS,
  CAMPAIGN_ICONS,
  CAMPAIGN_TARGET_KINDS,
} from '../todos/campaign-style';
import {
  bool,
  day,
  id,
  instant,
  integer,
  list,
  notes,
  nullable,
  object,
  oneOf,
  optional,
  type RowOf,
  text,
  time,
} from './export-fields';

/**
 * The export file (docs/data-export.md). Every table is a list of rows in
 * the shape below; `id`s only tie the rows of one file together and never
 * reach the database. Nothing here names a user: the importing account
 * owns whatever it takes in.
 */
export const EXPORT_FORMAT = 'habit-tracker-export';
export const EXPORT_FORMAT_VERSION = 3;
/** Older versions the import still reads (export-upgrade.ts). */
export const READABLE_FORMAT_VERSIONS = [1, 2, EXPORT_FORMAT_VERSION] as const;

const SKIPPED_BY = ['person', 'scheduler', 'pause'] as const;
const CANCELLATION_REASONS = [
  'schedule_changed',
  'already_completed_today',
  'weekly_target_reached',
] as const;
const WORK_LOG_SOURCES = ['timer', 'manual'] as const;
const minutesOfDay = () => integer(0, 1439);

export const TABLES = {
  categories: {
    id: id(),
    name: text(60, { empty: false }),
    weeklyTarget: nullable(integer(0)),
    color: nullable(oneOf(CAMPAIGN_COLORS)),
    createdAt: instant(),
    updatedAt: instant(),
  },
  todos: {
    id: id(),
    parentId: nullable(id()),
    categoryId: nullable(id()),
    title: text(200, { empty: false }),
    why: nullable(text(1000)),
    notes: notes(),
    periodStart: nullable(day()),
    periodEnd: nullable(day()),
    goalHabitId: nullable(id()),
    goalTarget: nullable(integer(0)),
    weeklyTargetMinutes: nullable(integer(1, 6000)),
    color: nullable(oneOf(CAMPAIGN_COLORS)),
    icon: nullable(oneOf(CAMPAIGN_ICONS)),
    targetDate: nullable(day()),
    targetKind: nullable(oneOf(CAMPAIGN_TARGET_KINDS)),
    completed: bool(),
    completedAt: nullable(instant()),
    scheduledDate: nullable(day()),
    timeOfDay: nullable(time()),
    dayPosition: nullable(integer()),
    backlogPosition: nullable(integer()),
    siblingPosition: nullable(integer()),
    plannedDurationMinutes: nullable(integer(0)),
    setAsideAt: nullable(instant()),
    startedAt: nullable(instant()),
    blocked: bool(),
    postponedCount: integer(0),
    postponedSince: nullable(day()),
    postponedThrough: nullable(day()),
    postponeAskedAt: nullable(integer()),
    focusBlock: oneOf(FOCUS_BLOCK_OVERRIDES),
    timeboxed: bool(),
    createdAt: instant(),
    updatedAt: instant(),
    deletedAt: nullable(instant()),
  },
  goalSnapshots: {
    rootTodoId: id(),
    date: day(),
    doneCount: integer(0),
    totalCount: integer(0),
    doneMinutes: integer(0),
    totalMinutes: integer(0),
  },
  habits: {
    id: id(),
    categoryId: nullable(id()),
    campaignId: nullable(id()),
    cueHabitId: nullable(id()),
    cueText: nullable(text(80)),
    title: text(200, { empty: false }),
    why: nullable(text(1000)),
    plannedDurationMinutes: nullable(integer(0)),
    timeOfDay: nullable(time()),
    focusBlock: oneOf(FOCUS_BLOCK_OVERRIDES),
    progressMode: oneOf(PROGRESS_MODES),
    difficulty: oneOf(DIFFICULTIES),
    isActive: bool(),
    pausedAt: nullable(instant()),
    retiredAt: nullable(instant()),
    createdAt: instant(),
    updatedAt: instant(),
    deletedAt: nullable(instant()),
  },
  habitScheduleVersions: {
    id: id(),
    habitId: id(),
    type: oneOf(Object.values(HabitScheduleType)),
    effectiveAt: instant(),
    endsAt: nullable(instant()),
    cancelledAt: nullable(instant()),
    firstDueDate: nullable(day()),
    intervalDays: nullable(integer(1)),
    weekdays: nullable(list(oneOf(Object.values(Weekday)), 7)),
    weeklyTarget: nullable(integer(1)),
    missedOccurrencePolicy: oneOf(Object.values(MissedOccurrencePolicy)),
    createdAt: instant(),
  },
  habitProgressChanges: {
    habitId: id(),
    mode: oneOf(PROGRESS_MODES),
    difficulty: oneOf(DIFFICULTIES),
    changedAt: instant(),
    reason: oneOf(PROGRESS_REASONS),
  },
  habitForecastPlaces: {
    habitId: id(),
    date: day(),
    dayPosition: integer(),
  },
  habitOccurrences: {
    id: id(),
    habitId: id(),
    scheduleVersionId: id(),
    scheduledDate: day(),
    movedToDate: nullable(day()),
    dayPosition: nullable(integer()),
    plannedDurationMinutes: nullable(integer(0)),
    status: oneOf(Object.values(HabitOccurrenceStatus)),
    resolvedAt: nullable(instant()),
    resolvedDate: nullable(day()),
    cancellationReason: nullable(oneOf(CANCELLATION_REASONS)),
    skippedBy: nullable(oneOf(SKIPPED_BY)),
    notes: notes(),
    createdAt: instant(),
    updatedAt: instant(),
  },
  workLogs: {
    todoId: nullable(id()),
    occurrenceId: nullable(id()),
    title: text(200),
    startedAt: instant(),
    endedAt: instant(),
    source: oneOf(WORK_LOG_SOURCES),
    createdAt: instant(),
    updatedAt: instant(),
  },
  reflections: {
    date: day(),
    text: text(10000),
    createdAt: instant(),
    updatedAt: instant(),
  },
  dayBests: {
    date: day(),
    text: text(DAY_BEST_MAX_LENGTH, { empty: false }),
    createdAt: instant(),
    updatedAt: instant(),
  },
  weekReviews: {
    week: day(),
    wentWell: nullable(text(10000)),
    wentBadly: nullable(text(10000)),
    changeNext: nullable(text(10000)),
    createdAt: instant(),
    updatedAt: instant(),
  },
  monthChallenges: {
    habitId: nullable(id()),
    month: day(),
    startDate: day(),
    title: text(200),
    reminderMinutes: nullable(minutesOfDay()),
    remindedOn: nullable(day()),
    doneCount: nullable(integer(0)),
    dueCount: nullable(integer(0)),
    createdAt: instant(),
    endedAt: nullable(instant()),
    createdHabit: bool(),
    adoption: nullable(oneOf(ADOPTIONS)),
  },
  absences: {
    startDate: day(),
    endDate: day(),
    habitIds: list(id(), 10_000),
    createdAt: instant(),
  },
  weeklyQuestTargets: {
    validFrom: day(),
    minutes: nullable(integer(1, 6000)),
  },
  focusBlockEntries: {
    list: oneOf(FOCUS_LISTS),
    kind: oneOf(FOCUS_ENTRY_KINDS),
    value: text(255, { empty: false }),
    label: nullable(text(200)),
    createdAt: instant(),
  },
  workGoals: {
    validFrom: day(),
    goals: list(
      object({
        weekday: oneOf(Object.values(Weekday)),
        minutes: integer(1, MAX_WORK_GOAL_MINUTES),
        custom: optional(bool()),
      }),
      7,
    ),
  },
  celebratedDays: {
    date: day(),
    occasion: oneOf(DAY_OCCASIONS),
    shownAt: instant(),
  },
  celebratedCampaigns: {
    campaignId: id(),
    shownAt: instant(),
  },
  hintAcknowledgements: {
    hintId: text(40, { empty: false }),
    acknowledgedAt: instant(),
  },
} as const;

export const SETTINGS = {
  nudge: {
    enabled: bool(),
    workHours: list(
      object({
        weekday: oneOf(Object.values(Weekday)),
        from: time(),
        to: time(),
      }),
      50,
    ),
    nudgeHours: nullable(
      list(
        object({
          weekday: oneOf(Object.values(Weekday)),
          from: time(),
          to: time(),
        }),
        50,
      ),
    ),
    firstNudgeShown: bool(),
    workStartReminder: bool(),
  },
  postpone: {
    askOnPostpone: bool(),
    firstQuestionShown: bool(),
  },
  focusBlock: {
    enabled: bool(),
    trigger: oneOf(FOCUS_TRIGGERS),
    thresholdMinutes: integer(1, 600),
    mode: oneOf(FOCUS_BLOCK_MODES),
    listMode: oneOf(FOCUS_LIST_MODES),
  },
  dayBest: {
    cardMinutes: minutesOfDay(),
    reminderEnabled: bool(),
    remindedOn: nullable(day()),
  },
  celebration: {
    dayDone: bool(),
    workGoalReached: bool(),
    campaignDone: bool(),
    workGoalNotification: bool(),
  },
  hint: {
    enabled: bool(),
  },
  calendar: {
    syncDraggedQuests: bool(),
  },
} as const;

export type TableName = keyof typeof TABLES;
export type SettingName = keyof typeof SETTINGS;
export const TABLE_NAMES = Object.keys(TABLES) as TableName[];
export const SETTING_NAMES = Object.keys(SETTINGS) as SettingName[];

export type ExportRow<T extends TableName> = RowOf<(typeof TABLES)[T]>;
export type ExportSetting<S extends SettingName> = RowOf<(typeof SETTINGS)[S]>;

export type ExportData = { [T in TableName]: ExportRow<T>[] } & {
  settings: { [S in SettingName]: ExportSetting<S> | null };
};

export type ExportDocument = {
  format: typeof EXPORT_FORMAT;
  /** Always the current version: older files are upgraded on reading. */
  formatVersion: typeof EXPORT_FORMAT_VERSION;
  exportedAt: string;
  data: ExportData;
};

/**
 * What the preview counts, by the names the person knows. The rows that
 * only belong to another (schedule versions, progress changes, forecast
 * places, goal snapshots, celebrated campaigns) go and come with their
 * Daily or quest; the marks of spent moments and read hints come along
 * like settings.
 */
export const COUNTED_KINDS = [
  'todos',
  'habits',
  'habitOccurrences',
  'workLogs',
  'categories',
  'reflections',
  'dayBests',
  'weekReviews',
  'monthChallenges',
  'absences',
  'weeklyQuestTargets',
  'focusBlockEntries',
  'workGoals',
] as const satisfies readonly TableName[];
export type CountedKind = (typeof COUNTED_KINDS)[number];
