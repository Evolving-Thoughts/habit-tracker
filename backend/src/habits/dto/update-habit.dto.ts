import {
  FOCUS_BLOCK_OVERRIDES,
  type FocusBlockOverride,
} from '../../focus-blocks/focus-block-rules';
import {
  IsBoolean,
  IsString,
  IsOptional,
  IsInt,
  Min,
  IsIn,
} from 'class-validator';
import {
  IsPlannedMinutes,
  IsTimeOfDay,
  IsHabitTitle,
  IsWhy,
  OptionalNotNull,
} from '../../common/validation/field-rules';
import {
  PROGRESS_MODES,
  STREAK_LEVELS,
  type ProgressMode,
  type StreakLevel,
} from '../progress/progress-rules';

export class UpdateHabitDto {
  @IsOptional()
  @IsPlannedMinutes()
  readonly plannedDurationMinutes?: number | null;

  @IsOptional()
  @IsString()
  @IsTimeOfDay()
  readonly timeOfDay?: string | null;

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

  @OptionalNotNull()
  @IsHabitTitle()
  readonly title?: string;

  @OptionalNotNull()
  @IsBoolean()
  readonly isActive?: boolean;

  /** Fokus-Sperre for this entry: the default rule, always or never. */
  @OptionalNotNull()
  @IsIn(FOCUS_BLOCK_OVERRIDES)
  readonly focusBlock?: FocusBlockOverride;

  /** Always allowed; leaving the series while it is held ends it. */
  @OptionalNotNull()
  @IsIn(PROGRESS_MODES)
  readonly progressMode?: ProgressMode;

  /**
   * Down always; Locker → Normal after 14 days without a missed unit;
   * Streng only with `newSeries` (docs/dranbleiben.md › Changing level).
   */
  @OptionalNotNull()
  @IsIn(STREAK_LEVELS)
  readonly streakLevel?: StreakLevel;

  /** Starts a new Streng series (with `streakLevel: 'strict'` or on Streng). */
  @OptionalNotNull()
  @IsBoolean()
  readonly newSeries?: boolean;
}
