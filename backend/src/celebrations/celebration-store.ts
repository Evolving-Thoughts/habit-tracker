import { EntityManager } from 'typeorm';
import type { CelebrationSettingsResponse } from './celebration.dto';
import {
  CelebratedDayEntity,
  CelebrationSettingsEntity,
} from './celebration.entities';
import type { DayOccasion } from './celebration-rules';

export type Switches = Omit<
  CelebrationSettingsResponse,
  'workGoals' | 'suggestedWorkGoals'
>;

const ALL_ON: Switches = {
  dayDone: true,
  workGoalReached: true,
  campaignDone: true,
  workGoalNotification: true,
};

/** The switches of a person; all on until changed. */
export async function celebrationSwitches(
  manager: EntityManager,
  userId: string,
): Promise<Switches> {
  const row = await manager.findOneBy(CelebrationSettingsEntity, { userId });
  if (!row) return ALL_ON;
  const { dayDone, workGoalReached, campaignDone, workGoalNotification } = row;
  return { dayDone, workGoalReached, campaignDone, workGoalNotification };
}

/** Which occasions of `day` already had their moment. */
export async function celebratedOn(
  manager: EntityManager,
  userId: string,
  day: string,
): Promise<Set<DayOccasion>> {
  const rows = await manager.findBy(CelebratedDayEntity, { userId, date: day });
  return new Set(rows.map((row) => row.occasion));
}
