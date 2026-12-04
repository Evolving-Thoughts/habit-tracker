import { EntityManager } from 'typeorm';
import type { CampaignTargetKind } from './campaign-style';
import { TodoEntity } from './entities/todo.entity';

/** A campaign's target date on a calendar day (campaign-target-date.md). */
export type CampaignDate = {
  id: number;
  title: string;
  kind: CampaignTargetKind;
};

/** The question on Heute after a campaign's target date went by unfinished. */
export type CampaignQuestion = {
  id: number;
  title: string;
  targetDate: string;
};

/**
 * The user's live campaigns whose target date falls on `firstDay`..`lastDay`,
 * open or completed (a completed one is history), by date. A target date
 * only exists on a todo without parent, so no hierarchy check is needed.
 */
export async function campaignDatesBetween(
  manager: EntityManager,
  userId: string,
  firstDay: string,
  lastDay: string,
): Promise<(CampaignDate & { date: string })[]> {
  const rows = await manager
    .getRepository(TodoEntity)
    .createQueryBuilder('todo')
    .select(['todo.id', 'todo.title', 'todo.targetDate', 'todo.targetKind'])
    .where('"todo"."userId" = :userId', { userId })
    .andWhere('"todo"."targetDate" BETWEEN :firstDay AND :lastDay', {
      firstDay,
      lastDay,
    })
    .orderBy('"todo"."targetDate"', 'ASC')
    .addOrderBy('"todo"."id"', 'ASC')
    .getMany();
  return rows.map((todo) => ({
    id: todo.id,
    title: todo.title,
    kind: todo.targetKind!,
    date: todo.targetDate!,
  }));
}

/**
 * The open campaign whose target date passed longest ago, or null. It
 * needs no stored answer: moving the date or completing the campaign ends it.
 */
export async function campaignQuestion(
  manager: EntityManager,
  userId: string,
  today: string,
): Promise<CampaignQuestion | null> {
  const todo = await manager
    .getRepository(TodoEntity)
    .createQueryBuilder('todo')
    .select(['todo.id', 'todo.title', 'todo.targetDate'])
    .where('"todo"."userId" = :userId', { userId })
    .andWhere('"todo"."completed" = false')
    .andWhere('"todo"."targetDate" < :today', { today })
    .orderBy('"todo"."targetDate"', 'ASC')
    .addOrderBy('"todo"."id"', 'ASC')
    .getOne();
  return todo
    ? { id: todo.id, title: todo.title, targetDate: todo.targetDate! }
    : null;
}
