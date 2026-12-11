import { EntityManager } from 'typeorm';
import { CalendarSettingsEntity } from './calendar.entities';

/** Without a stored row the default holds: dragged-in quests are mirrored. */
export async function syncsDraggedQuests(
  manager: EntityManager,
  userId: string,
): Promise<boolean> {
  const row = await manager
    .getRepository(CalendarSettingsEntity)
    .findOneBy({ userId });
  return row?.syncDraggedQuests ?? true;
}
