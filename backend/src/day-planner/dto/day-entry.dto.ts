import type { FocusBlockOverride } from '../../focus-blocks/focus-block-rules';
import type { Cue } from '../../habits/cue';
import type { HabitScheduleType } from '../../habits/enums/habit-schedule-type.enum';
import type { Streak } from '../../habits/streaks';
import type { CampaignColor } from '../../todos/campaign-style';
import type { Postponed } from '../../todos/postpone-count';
import type { Campaign } from '../../todos/todo-ancestry';

/*
 * The one wire shape of a day entry (`dayEntryDto` in entry-wire.ts): every
 * fact a card shows, whichever read carries it. Heute's items add what only
 * today knows, the Plan sends it as it is, the Kalender's planned rows take
 * its facts under their own names.
 */

/** A Daily's series as its cards show it; the last days are the Dailies page's alone. */
export type CardStreakDto = Omit<Streak, 'recentDays'>;

/** What every entry says on its card. */
export type DayEntryFactsDto = {
  title: string;
  /** HH:mm of an appointment, a timed habit or an event's start. */
  timeOfDay: string | null;
  plannedDurationMinutes: number | null;
  /** Open and from an earlier day. */
  isOverdue: boolean;
  /** Its stored place in the order of its day; null while never sorted. */
  dayPosition: number | null;
  categoryName: string | null;
  /** The category's chosen colour; null while its name picks one. */
  categoryColor: CampaignColor | null;
  /** The reason to show: its own, else the inherited one. */
  why: string | null;
  /** The campaign it works towards; null for a loose entry. */
  campaign: Campaign | null;
};

export type TodoEntryDto = DayEntryFactsDto & {
  type: 'todo';
  todoId: number;
  /** The quest it is a step of in a Questreihe; null for one on its own. */
  parentId: number | null;
  status: 'pending' | 'completed';
  /** The day it is planned for, before today when overdue; a done one without a day: the day it was done. */
  scheduledDate: string;
  completedAt: string | null;
  /** A stopwatch may run on it now (`stopwatchRefusal`): while it is open. */
  timerEligible: boolean;
  /** Fokus-Sperre: the quest's own choice (focus-block-rules.ts). */
  focusBlock: FocusBlockOverride;
  /** How often it was put off (postpone-count.ts); null while never. */
  postponed: Postponed | null;
};

export type RunEntryDto = DayEntryFactsDto & {
  type: 'habit';
  habitId: number;
  /** The stored run; null for a run the schedule only forecasts. */
  occurrenceId: number | null;
  status: 'pending' | 'completed' | 'skipped';
  /** Open: the day it is due (its slot's or the one it was moved to); resolved: its slot's. */
  scheduledDate: string;
  /** Last day an open stored run may move to; null for a forecast or once resolved. */
  moveUntil: string | null;
  scheduleType: HabitScheduleType;
  /** A stopwatch may run on it now (`runRefusal`); never on a forecast. */
  timerEligible: boolean;
  /** The daily's series (see habits/streaks.ts). */
  streak: CardStreakDto;
  /** A run of the Daily carrying the running Monats-Challenge, in its month. */
  monthChallenge: boolean;
  /** Fokus-Sperre: the daily's own choice (focus-block-rules.ts). */
  focusBlock: FocusBlockOverride;
  /** When the Daily happens as a situation (routine-cues.md); null for none. */
  cue: Cue | null;
};

/**
 * An event of the person's Google calendars on a day: read-only, it keeps
 * its time, but takes a place in the order of the day like an appointment.
 */
export type EventEntryDto = DayEntryFactsDto & {
  type: 'event';
  /** The event's row, kept across syncs (`externalEvents[].id` of Heute). */
  eventId: number;
  /** Ticked off in a day's list (only in the app, never in Google). */
  status: 'pending' | 'completed';
  start: string;
  end: string;
};

export type DayEntryDto = TodoEntryDto | RunEntryDto | EventEntryDto;
