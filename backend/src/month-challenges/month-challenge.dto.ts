import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  IsTimeOfDay,
  OptionalNotNull,
  TIME_OF_DAY_MESSAGE,
} from '../common/validation/field-rules';
import { CreateHabitDto } from '../habits/dto/create-habit.dto';
import {
  ADOPTIONS,
  type Adoption,
  type ChallengeStatus,
} from './challenge-rules';

/**
 * POST /month-challenges: a Daily for this month or the next, either one
 * that exists (`habitId`) or a new one created with it (`newHabit`, the
 * fields of POST /habits; without `startDate` it starts where the challenge
 * begins counting). Without `reminderTime` the reminder comes at 19:00;
 * null switches it off.
 */
export class CreateMonthChallengeDto {
  @OptionalNotNull()
  @IsInt()
  @Min(1)
  readonly habitId?: number;

  @OptionalNotNull()
  @ValidateNested()
  @Type(() => CreateHabitDto)
  readonly newHabit?: CreateHabitDto;

  /** "YYYY-MM": this month or the next one. */
  @IsString()
  @Matches(/^\d{4}-\d{2}$/, { message: 'Der Monat muss als JJJJ-MM kommen.' })
  readonly month!: string;

  // Null passes too: no reminder.
  @IsOptional()
  @IsString()
  @IsTimeOfDay({ message: TIME_OF_DAY_MESSAGE })
  readonly reminderTime?: string | null;
}

/** PATCH /month-challenges/:id: the reminder time; null switches it off. */
export class UpdateMonthChallengeDto {
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @IsTimeOfDay({ message: TIME_OF_DAY_MESSAGE })
  readonly reminderTime!: string | null;
}

/** POST /month-challenges/:id/adoption: the answer to "in den Alltag übernehmen?". */
export class ChallengeAdoptionDto {
  @IsIn(ADOPTIONS, { message: 'Die Antwort ist „kept“ oder „retired“.' })
  readonly adoption!: Adoption;
}

export type MonthChallengeResponse = {
  id: number;
  /** "YYYY-MM". */
  month: string;
  /** The first counted day: the month's first, or the day it began. */
  startDate: string;
  /** The month's last day. */
  endDate: string;
  /** The Daily; null once it was deleted. */
  habitId: number | null;
  /** The Daily's title, kept after it was deleted. */
  title: string;
  /** The daily reminder, "HH:MM" in Berlin; null for none. */
  reminderTime: string | null;
  status: ChallengeStatus;
  /** When it was ended early (by hand, or because its Daily was deleted). */
  endedAt: string | null;
  /** Today's day of the challenge, 1 on its first; null outside its days. */
  day: number | null;
  /** How many days it counts, from `startDate` to `endDate`. */
  days: number;
  /** Due runs done so far, or in all once closed. */
  done: number;
  /** Due runs that can no longer be done. */
  missed: number;
  /** Due runs still possible; 0 once closed. */
  remaining: number;
  /** All due runs: done + missed + remaining. */
  total: number;
  /** Whole percent of `total` done, rounded down. */
  percent: number;
  /** Today's run while it runs: open (to be done today), done, or none due. */
  todayRun: 'open' | 'done' | 'none';
  /** The open run of today, for its check and ▶. */
  todayOccurrenceId: number | null;
  /** The Daily was created for the challenge (only then it asks). */
  createdHabit: boolean;
  /** The answer to "in den Alltag übernehmen?"; null while not given. */
  adoption: Adoption | null;
  /** Closed, its Daily created for it and still there, not answered yet. */
  needsAnswer: boolean;
};

/**
 * The oldest closed challenge still waiting for "in den Alltag
 * übernehmen?", for Heute's question card.
 */
export type ChallengeQuestion = {
  id: number;
  title: string;
  /** "YYYY-MM". */
  month: string;
  /** Due runs done ... */
  done: number;
  /** ... of this many decided ones. */
  due: number;
  /** Whole percent of `due` done, rounded down. */
  percent: number;
};

/** GET /month-challenges. */
export type MonthChallengesResponse = {
  /** The Berlin day the server counts as today. */
  today: string;
  /** This month's challenge, running or ended. */
  current: MonthChallengeResponse | null;
  /** Next month's, prepared ahead. */
  next: MonthChallengeResponse | null;
  /** Earlier months, newest first. */
  past: MonthChallengeResponse[];
};
