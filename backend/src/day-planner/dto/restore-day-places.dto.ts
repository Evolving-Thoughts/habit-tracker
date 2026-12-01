import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class StoredPlaceDto {
  @IsIn(['todo', 'habit', 'event'])
  readonly type!: 'todo' | 'habit' | 'event';

  /** A todo's id, a habit occurrence's or a Google event's. */
  @IsInt()
  @Min(1)
  readonly id!: number;

  /** The place it had; null for never sorted. */
  @ValidateIf((place: StoredPlaceDto) => place.dayPosition !== null)
  @IsInt()
  readonly dayPosition!: number | null;
}

/** PUT /day-planner/places: places given back exactly as they stood. */
export class RestoreDayPlacesDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StoredPlaceDto)
  readonly places!: StoredPlaceDto[];
}
