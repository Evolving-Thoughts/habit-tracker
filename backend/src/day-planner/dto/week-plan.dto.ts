import { Type } from 'class-transformer';
import { IsInt, IsString, Max, Min } from 'class-validator';
import { IsDay } from '../../common/validation/field-rules';
import type {
  DayEntryDto,
  EventEntryDto,
  RunEntryDto,
  TodoEntryDto,
} from './day-entry.dto';
import { MAX_PLAN_DAYS } from '../week-plan';

/** GET /day-planner/plan?from=YYYY-MM-DD&days=N: `days` columns from `from`. */
export class PlanQueryDto {
  @IsString()
  @IsDay()
  readonly from!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PLAN_DAYS)
  readonly days!: number;
}

/** The Plan sends every entry as it is (`dayEntryDto`). */
export type WeekPlanTodoEntryDto = TodoEntryDto;
export type WeekPlanHabitEntryDto = RunEntryDto;
export type WeekPlanEventEntryDto = EventEntryDto;
export type WeekPlanEntryDto = DayEntryDto;

export type WeekPlanDayDto = {
  date: string;
  /** Open entries in the order of the day, then resolved ones in that order. */
  entries: WeekPlanEntryDto[];
};

export type WeekPlanResponseDto = {
  /** The first day asked for. */
  startDate: string;
  endDate: string;
  today: string;
  /** One column per day from `startDate` to `endDate`. */
  days: WeekPlanDayDto[];
  /**
   * What is open from an earlier day (Liegen geblieben), earliest first,
   * whatever days were asked for: the same quests and runs as Heute's
   * Nachholen.
   */
  overdue: WeekPlanEntryDto[];
};
