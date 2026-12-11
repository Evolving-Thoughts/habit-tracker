import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsPlannedMinutes } from '../common/validation/field-rules';
import { FocusBlockRequestDto } from '../focus-blocks/focus-block.dto';
export class StartTimerDto {
  @IsIn(['todo', 'occurrence'])
  kind!: 'todo' | 'occurrence';
  @IsInt()
  @Min(1)
  targetId!: number;
  @IsOptional()
  @IsUUID()
  replaceTimerId?: string;
  /**
   * A Soll for this stopwatch alone: so many minutes from now, on top of
   * what is already logged for the target ("Nur 5 Minuten",
   * docs/postponed-quests.md). The target's planned minutes stay.
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  targetMinutes?: number;
  /**
   * Sent by the Fokus-Modus: Soft or Locked for the Fokus-Sperre that
   * starts with the stopwatch when the rule calls for one
   * (docs/focus-block.md). Without it the default from Einstellungen.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => FocusBlockRequestDto)
  focusBlock?: FocusBlockRequestDto;
}
/** POST /timers/:id/resume; the Fokus-Modus may send `focusBlock` as on start. */
export class ResumeTimerDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => FocusBlockRequestDto)
  focusBlock?: FocusBlockRequestDto;
}
export class ChangeTimerDurationDto {
  @IsPlannedMinutes()
  durationMinutes!: number;
}
/** PATCH /timers/:id/start: the running stretch started at `startedAt`. */
export class MoveTimerStartDto {
  @IsDateString()
  startedAt!: string;
}
