import { NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { lockUser } from '../common/user-unit-of-work';
import { HabitEntity } from './entities/habit.entity';

/**
 * One of the user's habits, read after locking the user row (the one lock
 * every change takes first). Throws `NotFoundException` for a habit the user
 * does not own.
 */
export async function lockedHabit(
  manager: EntityManager,
  userId: string,
  habitId: number,
): Promise<HabitEntity> {
  await lockUser(manager, userId);
  const habit = await manager
    .getRepository(HabitEntity)
    .findOneBy({ id: habitId, userId });
  if (!habit)
    throw new NotFoundException(`Habit with ID ${habitId} was not found`);
  return habit;
}
