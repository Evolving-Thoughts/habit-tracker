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
  IsCueText,
  IsHabitTitle,
  IsWhy,
  OptionalNotNull,
} from '../../common/validation/field-rules';
import {
  PROGRESS_MODES,
  DIFFICULTIES,
  type ProgressMode,
  type Difficulty,
} from '../progress/progress-rules';

export class UpdateHabitDto {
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
   * Down always; Entspannt → Abenteuer after 14 days without a missed unit;
   * Hardcore only with `newSeries` (docs/dranbleiben.md › Changing difficulty).
   */
  @OptionalNotNull()
  @IsIn(DIFFICULTIES)
  readonly difficulty?: Difficulty;

  /** Starts a new Hardcore series (with `difficulty: 'hardcore'` or on Hardcore). */
  @OptionalNotNull()
  @IsBoolean()
  readonly newSeries?: boolean;
}
