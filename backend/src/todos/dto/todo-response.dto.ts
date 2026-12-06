import type {
  CampaignColor,
  CampaignIcon,
  CampaignTargetKind,
} from '../campaign-style';
import type { Campaign } from '../todo-ancestry';
import type { InheritedWhy } from '../todo-hierarchy';
import type { FocusBlockOverride } from '../../focus-blocks/focus-block-rules';
import type { Postponed } from '../postpone-count';

export type TodoResponseDtoProperties = {
  id: number;
  parentId?: number | null;
  categoryId?: number | null;
  why?: string | null;
  inheritedWhy?: InheritedWhy | null;
  /** The campaign it works towards (see todo-ancestry); null for a loose todo. */
  campaign?: Campaign | null;
  /** It is a campaign itself (`TodoAncestry.isCampaign`). */
  isCampaign?: boolean;
  periodStart?: string | null;
  periodEnd?: string | null;
  goalHabitId?: number | null;
  goalTarget?: number | null;
  weeklyTargetMinutes?: number | null;
  color?: CampaignColor | null;
  icon?: CampaignIcon | null;
  targetDate?: string | null;
  targetKind?: CampaignTargetKind | null;
  createdOn: string;
  title: string;
  completed: boolean;
  completedAt: string | null;
  scheduledDate: string | null;
  timeOfDay: string | null;
  plannedDurationMinutes: number | null;
  focusBlock?: FocusBlockOverride;
  /** Whether a timer may be started for this todo (`stopwatchRefusal` in timers/stopwatch-target.ts). */
  timerEligible: boolean;
  blocked: boolean;
  setAsideAt: string | null;
  postponed?: Postponed | null;
};

export class TodoResponseDto {
  readonly id: number;
  readonly parentId: number | null;
  readonly categoryId: number | null;
  readonly periodStart: string | null;
  readonly periodEnd: string | null;
  readonly goalHabitId: number | null;
  readonly goalTarget: number | null;
  /** Campaign only: weekly goal of quest minutes, colour and icon keys. */
  readonly weeklyTargetMinutes: number | null;
  readonly color: CampaignColor | null;
  readonly icon: CampaignIcon | null;
  /** Campaign only: the day it works towards and its kind (campaign-target-date.md). */
  readonly targetDate: string | null;
  readonly targetKind: CampaignTargetKind | null;
  /** The app day (Europe/Berlin) it was created on. */
  readonly createdOn: string;
  /** The todo's own reason. */
  readonly why: string | null;
  /** What it takes over from an ancestor while it has none of its own. */
  readonly inheritedWhy: InheritedWhy | null;
  /** The topmost todo above it, as on Heute and in the Plan. */
  readonly campaign: Campaign | null;
  /**
   * A campaign itself: top-level with quests below it or a weekly goal,
   * colour or icon (`TodoAncestry.isCampaign`).
   */
  readonly isCampaign: boolean;
  readonly title: string;
  readonly completed: boolean;
  readonly completedAt: string | null;
  /** The planned day; null while the todo is in the backlog. */
  readonly scheduledDate: string | null;
  /** HH:mm of an appointment; null for a todo that only has its day. */
  readonly timeOfDay: string | null;
  readonly plannedDurationMinutes: number | null;
  /** Fokus-Sperre: the default rule, always or never. */
  readonly focusBlock: FocusBlockOverride;
  readonly timerEligible: boolean;
  /** Kampagnen-Board (campaign-board.md): the "Geblockt" marker. */
  readonly blocked: boolean;
  /** When it was last put back out of "In Arbeit". */
  readonly setAsideAt: string | null;
  /** How often it was put off (postpone-count.ts); null while never. */
  readonly postponed: Postponed | null;

  constructor(properties: TodoResponseDtoProperties) {
    this.id = properties.id;
    this.parentId = properties.parentId ?? null;
    this.categoryId = properties.categoryId ?? null;
    this.periodStart = properties.periodStart ?? null;
    this.periodEnd = properties.periodEnd ?? null;
    this.goalHabitId = properties.goalHabitId ?? null;
    this.goalTarget = properties.goalTarget ?? null;
    this.weeklyTargetMinutes = properties.weeklyTargetMinutes ?? null;
    this.color = properties.color ?? null;
    this.icon = properties.icon ?? null;
    this.targetDate = properties.targetDate ?? null;
    this.targetKind = properties.targetKind ?? null;
    this.createdOn = properties.createdOn;
    this.why = properties.why ?? null;
    this.inheritedWhy = properties.inheritedWhy ?? null;
    this.campaign = properties.campaign ?? null;
    this.isCampaign = properties.isCampaign ?? false;
    this.title = properties.title;
    this.completed = properties.completed;
    this.completedAt = properties.completedAt;
    this.scheduledDate = properties.scheduledDate;
    this.timeOfDay = properties.timeOfDay;
    this.plannedDurationMinutes = properties.plannedDurationMinutes;
    this.focusBlock = properties.focusBlock ?? 'default';
    this.timerEligible = properties.timerEligible;
    this.blocked = properties.blocked;
    this.setAsideAt = properties.setAsideAt;
    this.postponed = properties.postponed ?? null;
  }
}
