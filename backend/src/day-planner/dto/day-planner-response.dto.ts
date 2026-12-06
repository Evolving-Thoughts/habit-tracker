import type { WorkGoalToday } from '../../celebrations/celebration.dto';
import type { QuestHoursToday } from '../../quest-hours/quest-hours.dto';
import type {
  ChallengeQuestion,
  MonthChallengeResponse,
} from '../../month-challenges/month-challenge.dto';
import type { RunEntryDto, TodoEntryDto } from './day-entry.dto';
import type {
  CampaignDate,
  CampaignQuestion,
} from '../../todos/campaign-dates';

/** The goal an item serves: a todo's parent, or the goal counting a habit. */
export type DayPlannerGoalDto = {
  title: string;
  /** Habit goals only: completed runs, target and the period's last day. */
  completed: number | null;
  target: number | null;
  periodEnd: string | null;
};

/** What only Heute says of a quest or run beside its card (`todayItems`). */
type TodayFactsDto = {
  goal: DayPlannerGoalDto | null;
  /** Minutes logged on this item today. */
  workedMinutes: number;
};

export type DayPlannerTodoItemDto = TodoEntryDto & TodayFactsDto;

/** A run of today: always stored (`answerAsOfNow`). */
export type DayPlannerHabitItemDto = RunEntryDto & {
  occurrenceId: number;
} & TodayFactsDto;

export type DayPlannerItemDto = DayPlannerTodoItemDto | DayPlannerHabitItemDto;

export type DayPlannerExternalEventDto = {
  id: number;
  title: string;
  start: string;
  end: string;
  /**
   * Its place in the order of the day, counted like the items'
   * `dayPosition`; null while it was never sorted (it then stands by the
   * clock among the appointments).
   */
  dayPosition: number | null;
  /** Ticked off in the list (only in the app, never in Google). */
  done: boolean;
};

export class DayPlannerResponseDto {
  readonly date: string;
  /**
   * Appointments and timed habits by clock, then everything else in the
   * order of the day (see day-order.ts).
   */
  readonly items: DayPlannerItemDto[];
  /** Read-only events of the main Google calendar. */
  readonly externalEvents: DayPlannerExternalEventDto[];
  /** All time logged today; overlapping logs count once. */
  readonly workedMinutes: number;
  /** Quest minutes today and this week, against the overall weekly goal. */
  readonly questHours: QuestHoursToday;
  /** Today's work goal (docs/celebrations.md); null without one today. */
  readonly workGoal: WorkGoalToday | null;
  /** This month's running Monats-Challenge with its progress, for its card. */
  readonly monthChallenge: MonthChallengeResponse | null;
  /** The oldest closed challenge asking "in den Alltag übernehmen?". */
  readonly challengeQuestion: ChallengeQuestion | null;
  /** Campaign target dates that fall on today (campaign-target-date.md). */
  readonly campaignDates: CampaignDate[];
  /** The open campaign whose target date passed longest ago. */
  readonly campaignQuestion: CampaignQuestion | null;

  constructor(properties: {
    date: string;
    items: DayPlannerItemDto[];
    externalEvents?: DayPlannerExternalEventDto[];
    workedMinutes?: number;
    questHours?: QuestHoursToday;
    workGoal?: WorkGoalToday | null;
    monthChallenge?: MonthChallengeResponse | null;
    challengeQuestion?: ChallengeQuestion | null;
    campaignDates?: CampaignDate[];
    campaignQuestion?: CampaignQuestion | null;
  }) {
    this.date = properties.date;
    this.items = properties.items;
    this.externalEvents = properties.externalEvents ?? [];
    this.workedMinutes = properties.workedMinutes ?? 0;
    this.questHours = properties.questHours ?? {
      todayMinutes: 0,
      weekMinutes: 0,
      weeklyTargetMinutes: null,
    };
    this.workGoal = properties.workGoal ?? null;
    this.monthChallenge = properties.monthChallenge ?? null;
    this.challengeQuestion = properties.challengeQuestion ?? null;
    this.campaignDates = properties.campaignDates ?? [];
    this.campaignQuestion = properties.campaignQuestion ?? null;
  }
}
