import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { weeklyTargets } from './history-planning';
import { DEFAULT_TIME_ZONE } from '../common/date/date-only.utils';
import { dayOf, weekRange } from '../common/date/local-day';
import { Clock } from '../common/clock';
import { effectiveDuration } from '../habit-occurrences/entities/habit-occurrence.entity';
import { completedTodos } from '../todos/todo-agenda';
import { HabitOccurrenceStatus } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { resolvedOccurrences } from '../habit-occurrences/resolved-occurrences';
import { historyRange } from './history-range';
import { eventsOfDays } from '../calendar/day-events';
import { CategoryEntity } from '../categories/category.entity';
import { categoryLabels } from '../categories/category-lookup';
import { AgendaContext } from '../day-planner/agenda-context';
import { type DayEntry, readDayEntries } from '../day-planner/day-entries';
import { dayEntryDto } from '../day-planner/entry-wire';
import { loadCues } from '../habits/cue';
import { perfectWeekOf } from './perfect-week';
import { loadWeekQuota } from './week-quota';
import {
  HistoryQueryDto,
  HistoryResponse,
  HistoryItem,
  HistoryPlannedItem,
  HistoryWeeklyTarget,
} from './history.dto';
import { loadTodoAncestry } from '../todos/todo-ancestry';
import { logsOfDays, withCampaigns } from '../work-logs/day-logs';
import { dayWork } from './history-work';
import { campaignDatesBetween } from '../todos/campaign-dates';

@Injectable()
export class HistoryService {
  constructor(
    private readonly db: DataSource,
    private readonly clock: Clock,
  ) {}
  async get(userId: string, query: HistoryQueryDto): Promise<HistoryResponse> {
    const now = this.clock.now();
    const today = dayOf(now);
    const dates = historyRange(query.date ?? today, query.view ?? 'day');
    const startDate = dates[0];
    const endDate = dates[dates.length - 1];
    const filter = query.filter ?? 'all';
    // Read-only snapshot: opening history never reconciles or generates occurrences.
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const categories = await manager
        .getRepository(CategoryEntity)
        .find({ where: { userId }, order: { name: 'ASC' } });
      const context = new AgendaContext(
        categoryLabels(categories),
        await loadTodoAncestry(manager, userId, today),
        await loadCues(manager, userId),
      );
      const { ancestry } = context;
      const todos =
        filter === 'habits'
          ? []
          : await completedTodos(manager, userId, {
              firstDay: startDate,
              lastDay: endDate,
              withDeleted: true,
            });
      const occurrences =
        filter === 'todos'
          ? []
          : await resolvedOccurrences(manager, userId, {
              firstDay: startDate,
              lastDay: endDate,
              withDeleted: true,
            });
      const items: HistoryItem[] = [
        ...todos.map((todo) => ({
          type: 'todo' as const,
          id: todo.id,
          habitId: null,
          title: todo.title,
          ...context.todo(todo),
          status: 'completed' as const,
          date: dayOf(todo.completedAt!),
          scheduledDate: todo.scheduledDate ?? null,
          resolvedAt: todo.completedAt!.toISOString(),
          plannedDurationMinutes: todo.plannedDurationMinutes,
          timeOfDay: todo.timeOfDay ?? null,
          cue: null,
          deleted: todo.deletedAt !== null,
        })),
        ...occurrences.map((occurrence) => ({
          type: 'habit' as const,
          id: occurrence.id,
          habitId: occurrence.habitId,
          title: occurrence.habit.title,
          ...context.habit(occurrence.habit),
          status: occurrence.status as 'completed' | 'skipped',
          date:
            occurrence.status === HabitOccurrenceStatus.COMPLETED
              ? occurrence.resolvedDate!
              : occurrence.scheduledDate,
          scheduledDate: occurrence.scheduledDate,
          resolvedAt: occurrence.resolvedAt?.toISOString() ?? null,
          plannedDurationMinutes: effectiveDuration(
            occurrence,
            occurrence.habit,
          ),
          timeOfDay: occurrence.habit.timeOfDay ?? null,
          deleted: occurrence.habit.deletedAt !== null,
        })),
      ];
      items.sort(
        (a, b) =>
          (a.resolvedAt ?? '').localeCompare(b.resolvedAt ?? '') ||
          a.title.localeCompare(b.title, 'de') ||
          a.type.localeCompare(b.type) ||
          a.id - b.id,
      );
      const planning = await this.plan(
        manager,
        userId,
        filter,
        dates,
        now,
        context,
      );
      // Every view shows the read Google calendars: the week as blocks too.
      const external = await eventsOfDays(
        manager,
        { userId },
        startDate,
        endDate,
      );
      const logs = await withCampaigns(
        manager,
        userId,
        (await logsOfDays(manager, userId, startDate, endDate)).filter(
          (log) =>
            filter === 'all' || (filter === 'todos') === (log.todoId !== null),
        ),
        ancestry,
      );
      const campaignDates = await campaignDatesBetween(
        manager,
        userId,
        startDate,
        endDate,
      );
      return {
        ...(query.view === 'week' && filter === 'all'
          ? {
              perfectWeek: perfectWeekOf(categories, todos, occurrences),
            }
          : {}),
        weeklyTargets: planning.targets,
        ...(query.view === 'week' && filter !== 'todos'
          ? {
              weekQuota: await loadWeekQuota(
                manager,
                userId,
                startDate,
                endDate,
              ),
            }
          : {}),
        today,
        timeZone: DEFAULT_TIME_ZONE,
        startDate,
        endDate,
        days: dates.map((date) => ({
          date,
          items: items.filter((item) => item.date === date),
          planned: planning.items.filter((item) => item.date === date),
          external: external
            .filter((event) => dayOf(event.start) === date)
            .map(({ id, title, start, end }) => ({
              id,
              title,
              start: start.toISOString(),
              end: end.toISOString(),
            })),
          campaignDates: campaignDates
            .filter((target) => target.date === date)
            .map(({ id, title, kind }) => ({ id, title, kind })),
          work: dayWork(logs, date, query.view !== 'month'),
        })),
      };
    });
  }

  /** The open entries of the days as they stand now (`readDayEntries`). */
  private async plan(
    manager: EntityManager,
    userId: string,
    filter: string,
    dates: string[],
    now: Date,
    context: AgendaContext,
  ): Promise<{ items: HistoryPlannedItem[]; targets: HistoryWeeklyTarget[] }> {
    const today = dayOf(now);
    if (dates[dates.length - 1] < today) return { items: [], targets: [] };
    const { entries, forecast } = await readDayEntries(manager, userId, now, {
      dates,
      overdue: dates.includes(today),
      done: false,
      todos: filter !== 'habits',
      runs: filter !== 'todos',
      events: false,
      context,
    });
    // Target progress is scoped to the selected calendar week even in day view.
    const { startDate, endDate } = weekRange(dates[0]);
    return {
      items: entries.flatMap(plannedItem),
      targets: weeklyTargets(
        forecast.habits,
        forecast.versions,
        forecast.occurrences,
        dates,
        today,
        now,
        { startDate, endDate },
      ),
    };
  }
}

/**
 * A planned row of the Kalender: the facts of its card as Heute and the
 * Plan send them (`dayEntryDto`), under the Kalender's own names; a run
 * names the day of its slot.
 */
function plannedItem(entry: DayEntry): HistoryPlannedItem[] {
  if (entry.kind === 'event') return [];
  const card = dayEntryDto(entry);
  const shared = {
    key: entry.key,
    title: card.title,
    categoryName: card.categoryName,
    categoryColor: card.categoryColor,
    why: card.why,
    campaign: card.campaign,
    date: entry.date,
    isOverdue: card.isOverdue,
    plannedDurationMinutes: card.plannedDurationMinutes,
    timeOfDay: card.timeOfDay,
    timerEligible: card.timerEligible,
  };
  if (card.type === 'todo')
    return [
      {
        ...shared,
        type: 'todo',
        id: card.todoId,
        habitId: null,
        scheduledDate: card.scheduledDate,
        cue: null,
        moveUntil: null,
        postponed: card.postponed,
        streak: null,
        monthChallenge: false,
      },
    ];
  return [
    {
      ...shared,
      type: 'habit',
      id: card.occurrenceId,
      habitId: card.habitId,
      scheduledDate: entry.kind === 'run' ? entry.slotDate : card.scheduledDate,
      cue: card.cue,
      moveUntil: card.moveUntil,
      postponed: null,
      streak: card.streak,
      monthChallenge: card.monthChallenge,
    },
  ];
}
