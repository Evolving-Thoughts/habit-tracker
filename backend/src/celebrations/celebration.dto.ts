import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Weekday } from '../habits/enums/weekday.enum';
import { WorkHoursRangeDto } from '../nudges/nudge.dto';
import type { WorkHoursRange } from '../nudges/nudge-rules';
import type { CampaignColor, CampaignIcon } from '../todos/campaign-style';
import {
  DAY_OCCASIONS,
  MAX_WORK_GOAL_MINUTES,
  type DayOccasion,
  type MomentState,
  type WorkGoal,
} from './celebration-rules';

export class WorkGoalDto implements WorkGoal {
  @IsEnum(Weekday)
  readonly weekday!: Weekday;

  @IsInt()
  @Min(1)
  @Max(MAX_WORK_GOAL_MINUTES)
  readonly minutes!: number;

  @IsOptional()
  @IsBoolean()
  readonly custom?: boolean;
}

/** PUT /celebrations/settings: any of the switches and the goals. */
export class SaveCelebrationSettingsDto {
  @IsOptional()
  @IsBoolean()
  readonly dayDone?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly workGoalReached?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly campaignDone?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly workGoalNotification?: boolean;

  /** From today on; an empty list keeps every day free. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => WorkGoalDto)
  readonly workGoals?: WorkGoalDto[];
}

/**
 * PUT /work-plan: Einstellungen › Planen und Ziele saves the Arbeitszeit
 * and the goals of the week together, so neither is ever stored without
 * the other. The goals hold from today on, like PUT /celebrations/settings.
 */
export class SaveWorkPlanDto {
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => WorkHoursRangeDto)
  readonly workHours!: WorkHoursRangeDto[];

  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => WorkGoalDto)
  readonly workGoals!: WorkGoalDto[];
}

export type WorkPlanResponse = {
  /** The Arbeitszeit, Monday first. */
  workHours: WorkHoursRange[];
  /** The goals as they hold today, Monday first; null while never set up. */
  workGoals: WorkGoal[] | null;
};

export type CelebrationSettingsResponse = {
  dayDone: boolean;
  workGoalReached: boolean;
  campaignDone: boolean;
  /** The phone says when the goal is reached while the app is closed. */
  workGoalNotification: boolean;
  /** Monday first; null while never set up. */
  workGoals: WorkGoal[] | null;
  /** The first proposal, from the work hours (docs/nudges.md); empty without any. */
  suggestedWorkGoals: WorkGoal[];
};

/** Today's work goal as Heute and the moments read it. */
export type WorkGoalToday = {
  minutes: number;
  /** Logged today plus the running stretch, at the answer's moment. */
  workedMinutes: number;
  /** While the stopwatch runs towards it: how long until it is reached. */
  remainingMilliseconds: number | null;
};

/** GET /celebrations/today: where both occasions of today stand. */
export type CelebrationsTodayResponse = {
  date: string;
  day: MomentState;
  workGoal: MomentState;
  goal: WorkGoalToday | null;
  /** Open quests and runs planned for today (for the work goal's sentence). */
  openToday: number;
};

/** POST /celebrations/claim: the moments a device is about to show. */
export class ClaimMomentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DAY_OCCASIONS.length)
  @ArrayUnique()
  @IsIn(DAY_OCCASIONS, { each: true })
  readonly occasions!: DayOccasion[];
}

/**
 * Only what was due and is now marked comes back in `claimed`: that device
 * shows it, every other device (or a second tap) gets nothing.
 */
export type ClaimMomentsResponse = {
  claimed: DayOccasion[];
  today: CelebrationsTodayResponse;
};

/** The look back on a completed campaign: the signature card. */
export type CampaignReviewResponse = {
  campaign: {
    id: number;
    title: string;
    why: string | null;
    color: CampaignColor | null;
    icon: CampaignIcon | null;
  };
  /** Every quest minute measured for it, as its tile counts them. */
  totalMinutes: number;
  /** From the day it was created to the day it was completed. */
  startDate: string;
  endDate: string;
  /** Quests below it that are done (never itself). */
  questsDone: number;
};

/** POST /celebrations/campaigns/:id: claims its moment, once per campaign. */
export type CampaignMomentResponse = {
  claimed: boolean;
  review: CampaignReviewResponse;
};
