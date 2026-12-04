import { TodoResponseDto } from '../dto/todo-response.dto';
import { TodoEntity } from '../entities/todo.entity';
import { stopwatchRefusal } from '../../timers/stopwatch-target';
import { TodoAncestry } from '../todo-ancestry';
import { postponedOf } from '../postpone-count';
import { dayOf } from '../../common/date/local-day';

export class TodoMapper {
  static toResponseDto(
    todo: TodoEntity,
    ancestry: TodoAncestry,
    today: string,
  ): TodoResponseDto {
    return new TodoResponseDto({
      id: todo.id,
      parentId: todo.parentId ?? null,
      categoryId: todo.categoryId ?? null,
      periodStart: todo.periodStart ?? null,
      periodEnd: todo.periodEnd ?? null,
      goalHabitId: todo.goalHabitId ?? null,
      goalTarget: todo.goalTarget ?? null,
      weeklyTargetMinutes: todo.weeklyTargetMinutes ?? null,
      color: todo.color ?? null,
      icon: todo.icon ?? null,
      targetDate: todo.targetDate ?? null,
      targetKind: todo.targetKind ?? null,
      createdOn: dayOf(todo.createdAt),
      why: todo.why ?? null,
      inheritedWhy: ancestry.inheritedWhy(todo),
      campaign: ancestry.campaignOf(todo),
      isCampaign: ancestry.isCampaign(todo),
      title: todo.title,
      completed: todo.completed,
      completedAt: todo.completedAt?.toISOString() ?? null,
      scheduledDate: todo.scheduledDate ?? null,
      timeOfDay: todo.timeOfDay ?? null,
      plannedDurationMinutes: todo.plannedDurationMinutes,
      focusBlock: todo.focusBlock,
      timerEligible: stopwatchRefusal({ kind: 'todo', todo }) === null,
      blocked: todo.blocked,
      setAsideAt: todo.setAsideAt?.toISOString() ?? null,
      postponed: postponedOf(todo, today),
    });
  }
}
