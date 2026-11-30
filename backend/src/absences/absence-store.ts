import { EntityManager, In } from 'typeorm';
import type { DateRange } from '../common/date/local-day';
import { AbsenceHabitEntity } from './absence.entities';

/** The Auszeiten of each of the habits, as day ranges. */
export async function loadAbsenceRanges(
  manager: EntityManager,
  habitIds: number[],
): Promise<Map<number, DateRange[]>> {
  const result = new Map<number, DateRange[]>();
  if (!habitIds.length) return result;
  const links = await manager.getRepository(AbsenceHabitEntity).find({
    where: { habitId: In(habitIds) },
    relations: { absence: true },
  });
  for (const { habitId, absence } of links) {
    if (!absence) continue;
    const range = { startDate: absence.startDate, endDate: absence.endDate };
    const list = result.get(habitId);
    if (list) list.push(range);
    else result.set(habitId, [range]);
  }
  return result;
}

/** Whether the habit is in an Auszeit on `day`. */
export async function isAway(
  manager: EntityManager,
  habitId: number,
  day: string,
): Promise<boolean> {
  const ranges = (await loadAbsenceRanges(manager, [habitId])).get(habitId);
  return (ranges ?? []).some(
    (range) => range.startDate <= day && day <= range.endDate,
  );
}
