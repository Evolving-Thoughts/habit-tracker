import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  Min,
} from 'class-validator';
import {
  IsCalendarDay,
  OptionalNotNull,
} from '../common/validation/field-rules';

/** POST /absences: from–to days; without `habitIds` all active Dailies. */
export class CreateAbsenceDto {
  @IsCalendarDay()
  readonly from!: string;

  @IsCalendarDay()
  readonly to!: string;

  @OptionalNotNull()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  readonly habitIds?: number[];
}

/** PATCH /absences/:id: a new last day, e.g. yesterday to end it early. */
export class UpdateAbsenceDto {
  @IsCalendarDay()
  readonly to!: string;
}

export type AbsenceResponse = {
  id: number;
  /** The first day (YYYY-MM-DD). */
  from: string;
  /** The last day, inclusive. */
  to: string;
  habitIds: number[];
};
