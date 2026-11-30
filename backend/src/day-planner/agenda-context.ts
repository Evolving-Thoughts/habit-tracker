import { EntityManager } from 'typeorm';
import { CategoryEntity } from '../categories/category.entity';
import { categoryLabels, CategoryLabel } from '../categories/category-lookup';
import { Cue, loadCues } from '../habits/cue';
import {
  Campaign,
  loadTodoAncestry,
  TodoAncestry,
} from '../todos/todo-ancestry';

/**
 * What every agenda entry shows beside its own fields: its category (name
 * and colour), its effective reason and the campaign it works towards; a
 * run also its cue. Heute (`DayPlannerService.getToday`), the Plan and the
 * Kalender (`HistoryService`) label their quests and runs through here, so
 * the same entry reads the same in all of them.
 */
export type EntryContext = CategoryLabel & {
  why: string | null;
  campaign: Campaign | null;
};

/** A run also shows when its Daily happens, as a situation (docs/routine-cues.md). */
export type RunContext = EntryContext & { cue: Cue | null };

type CueFields = { cueHabitId?: number | null; cueText?: string | null };

export class AgendaContext {
  constructor(
    private readonly category: (id: number | null) => CategoryLabel,
    /** The todo tree as of the day the context was loaded for. */
    readonly ancestry: TodoAncestry,
    private readonly cue: (habit: CueFields) => Cue | null = () => null,
  ) {}

  /** A quest: its category, its own or inherited reason, its campaign. */
  todo(todo: {
    id: number;
    parentId?: number | null;
    categoryId?: number | null;
    why?: string | null;
  }): EntryContext {
    return {
      ...this.category(todo.categoryId ?? null),
      why: this.ancestry.todoWhy(todo),
      campaign: this.ancestry.campaignOf(todo),
    };
  }

  /** A daily run: the category, reason, campaign and cue of its habit. */
  habit(
    habit: {
      id: number;
      categoryId?: number | null;
      why?: string | null;
    } & CueFields,
  ): RunContext {
    return {
      ...this.category(habit.categoryId ?? null),
      why: this.ancestry.habitWhy(habit),
      campaign: this.ancestry.habitCampaign(habit.id),
      cue: this.cue(habit),
    };
  }
}

/** Reads the user's categories, todo tree and Dailies once for a whole agenda. */
export async function loadAgendaContext(
  manager: EntityManager,
  userId: string,
  today: string,
): Promise<AgendaContext> {
  // `manager` may be a transaction's: one connection, so in order.
  const categories = await manager
    .getRepository(CategoryEntity)
    .findBy({ userId });
  const ancestry = await loadTodoAncestry(manager, userId, today);
  return new AgendaContext(
    categoryLabels(categories),
    ancestry,
    await loadCues(manager, userId),
  );
}
