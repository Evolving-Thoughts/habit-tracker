import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import {
  IsTimeOfDay,
  TIME_OF_DAY_MESSAGE,
} from '../common/validation/field-rules';
import { Weekday } from '../habits/enums/weekday.enum';
import type { FocusTarget, WorkHoursRange } from './nudge-rules';

export class WorkHoursRangeDto implements WorkHoursRange {
  @IsEnum(Weekday)
  readonly weekday!: Weekday;

  @IsTimeOfDay({ message: TIME_OF_DAY_MESSAGE })
  readonly from!: string;

  @IsTimeOfDay({ message: TIME_OF_DAY_MESSAGE })
  readonly to!: string;
}

/** PUT /nudge-settings: the Arbeitszeiten and the switch in Einstellungen. */
export class SaveNudgeSettingsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => WorkHoursRangeDto)
  readonly workHours?: WorkHoursRangeDto[];

  @IsOptional()
  @IsBoolean()
  readonly enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly workStartReminder?: boolean;
}

export type NudgeSettingsResponse = {
  /** One range per weekday at most, Monday first; none means no nudges. */
  workHours: WorkHoursRange[];
  /** "Erinnerungen bei Ablenkung"; on by default, nudges need work hours too. */
  enabled: boolean;
  /** The very first nudge was shown; only it offers "Erinnerungen ausschalten". */
  firstNudgeShown: boolean;
  /** The phone's reminder 15 minutes into the work hours with nothing measured. */
  workStartReminder: boolean;
};

/**
 * GET /nudges/state: what the phone needs to decide on a nudge. Never
 * which apps run; the phone keeps that to itself.
 */
export type NudgeStateResponse = {
  serverNow: string;
  /** Switched on and work hours set. */
  active: boolean;
  /** Now lies within today's work hours (Berlin). */
  withinWorkHours: boolean;
  /** "Heute frei" was taken today. */
  dayOff: boolean;
  /** Logged time today plus the running stopwatch, any device. */
  workedMinutes: number;
  /** A stopwatch runs (not paused), started anywhere. */
  stopwatchRunning: boolean;
  /** The open (running or paused) stopwatch, which a new start replaces. */
  openTimerId: string | null;
  /** Today's focus card ("X" in the nudges); null when the day is empty. */
  focus: FocusTarget | null;
  firstNudgeShown: boolean;
};
