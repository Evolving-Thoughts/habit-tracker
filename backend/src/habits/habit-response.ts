import { dayOf } from '../common/date/local-day';
import {
  effectiveDuration,
  HabitOccurrenceEntity,
} from '../habit-occurrences/entities/habit-occurrence.entity';
import {
  HabitResponseDto,
  ScheduleVersionResponse,
} from './dto/habit-response.dto';
import { HabitEntity } from './entities/habit.entity';
import { HabitScheduleVersionEntity } from './entities/habit-schedule-version.entity';
import type { HabitStanding } from './habit-standing';
import { activeVersion } from './scheduling/occurrence-lifecycle';
import { ruleResponse } from './scheduling/schedule-rules';

export function versionResponse(
  version: HabitScheduleVersionEntity,
): ScheduleVersionResponse {
  return {
    id: version.id,
    effectiveFrom: dayOf(version.effectiveAt),
    effectiveAt: version.effectiveAt.toISOString(),
    endsAt: version.endsAt?.toISOString() ?? null,
    cancelledAt: version.cancelledAt?.toISOString() ?? null,
    firstDueDate: version.firstDueDate,
    schedule: ruleResponse(version),
  };
}

/**
 * A habit as the API answers it at `at`: its fields, the schedule in force
 * and the one to come, its standing (`loadHabitStandings`) and, when the
 * caller knows it, the run a stopwatch can start on (`pending`).
 */
export function habitResponse(
  habit: HabitEntity,
  versions: HabitScheduleVersionEntity[],
  standing: HabitStanding,
  at: Date,
  pending?: HabitOccurrenceEntity,
): HabitResponseDto {
  const active = activeVersion(versions, at);
  const upcoming = versions.find(
    (version) => version.cancelledAt === null && version.effectiveAt > at,
  );
  return {
    id: habit.id,
    title: habit.title,
    categoryId: habit.categoryId ?? null,
    why: habit.why ?? null,
    campaignId: habit.campaignId ?? null,
    campaign: standing.campaign,
    inheritedWhy: standing.inheritedWhy,
    isActive: habit.isActive,
    plannedDurationMinutes: habit.plannedDurationMinutes,
    timeOfDay: habit.timeOfDay ?? null,
    cueHabitId: habit.cueHabitId ?? null,
    cueText: habit.cueText ?? null,
    cueHabit: standing.cueHabit,
    followers: standing.followers,
    focusBlock: habit.focusBlock ?? 'default',
    timerOccurrenceId: pending?.id ?? null,
    timerDurationMinutes: pending ? effectiveDuration(pending, habit) : null,
    currentSchedule: active ? versionResponse(active) : null,
    upcomingSchedule: upcoming ? versionResponse(upcoming) : null,
    progressMode: habit.progressMode ?? 'streak',
    difficulty: habit.difficulty ?? 'adventure',
    progressHistory: standing.progressHistory,
    streak: standing.streak,
    monthChallenge: standing.monthChallenge,
    inChallenge: standing.inChallenge,
  };
}
