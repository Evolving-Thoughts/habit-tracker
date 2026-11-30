import {
  FOCUS_BLOCK_OVERRIDES,
  type FocusBlockOverride,
} from '../../focus-blocks/focus-block-rules';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsString,
  IsOptional,
  IsInt,
  Min,
  ValidateNested,
  IsIn,
} from 'class-validator';
import {
  IsCalendarDay,
  IsPlannedMinutes,
  IsTimeOfDay,
  IsCueText,
  IsHabitTitle,
  IsWhy,
  OptionalNotNull,
} from '../../common/validation/field-rules';
import { ScheduleDto } from './schedule.dto';
import {
  PROGRESS_MODES,
  DIFFICULTIES,
  type ProgressMode,
  type Difficulty,
} from '../progress/progress-rules';

export class CreateHabitDto {
  @IsOptional()
  @IsPlannedMinutes()
  readonly plannedDurationMinutes?: number | null;

  @IsOptional()
  @IsString()
  @IsTimeOfDay()
  readonly timeOfDay?: string | null;

  /** The Daily this one follows; a value clears `timeOfDay` and `cueText`. */
  @IsOptional()
  @IsInt()
  @Min(1)
  readonly cueHabitId?: number | null;

  /** Own words for when it happens; a value clears `timeOfDay` and `cueHabitId`. */
  @IsCueText()
  readonly cueText?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  readonly categoryId?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  readonly campaignId?: number | null;

  @IsWhy()
  readonly why?: string | null;

  @IsHabitTitle()
  readonly title!: string;

  @OptionalNotNull()
  @IsCalendarDay()
  readonly startDate?: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => ScheduleDto)
  readonly schedule!: ScheduleDto;

  /** Fokus-Sperre for this entry: the default rule, always or never. */
  @OptionalNotNull()
  @IsIn(FOCUS_BLOCK_OVERRIDES)
  readonly focusBlock?: FocusBlockOverride;

  /** What its cards show; the series by default. */
  @OptionalNotNull()
  @IsIn(PROGRESS_MODES)
  readonly progressMode?: ProgressMode;

  /** The series' difficulty; Abenteuer by default. */
  @OptionalNotNull()
  @IsIn(DIFFICULTIES)
  readonly difficulty?: Difficulty;
}
