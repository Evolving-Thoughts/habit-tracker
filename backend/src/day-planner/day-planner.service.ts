import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Between,
  EntityManager,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
} from 'typeorm';
import { HabitEntity } from '../habits/entities/habit.entity';
import { HabitForecastPlaceEntity } from '../habits/entities/habit-forecast-place.entity';
import { eventsOfDays } from '../calendar/day-events';
import { ExternalEventEntity } from '../calendar/calendar.entities';
import { dayOf, weekRange } from '../common/date/local-day';
import { Clock } from '../common/clock';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { ownedOccurrences } from '../habit-occurrences/owned-occurrences';
import { isTodoTimerEligible } from '../timers/timer-target';
import { HabitSchedulingService } from '../habits/scheduling/habit-scheduling.service';
import { runRefusal } from '../habits/scheduling/run-actionability';
import {
  effectiveDuration,
  HabitOccurrenceEntity,
  occurrenceDueDate,
} from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitOccurrenceStatus } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { lastMovableDate } from '../habits/scheduling/schedule-rules';
import { loadStreaks, NO_STREAK } from '../habits/streaks';
import { TodoEntity } from '../todos/entities/todo.entity';
import { habitGoals } from '../todos/habit-goal';
import { logsOfDays, withCampaigns } from '../work-logs/day-logs';
import { workedMinutes } from '../work-logs/work-time';
import {
  completedTodos,
  openScheduledTodos,
  overdueTodos,
  placeOpenTodo,
} from '../todos/todo-agenda';
import { resolvedOccurrences } from '../habit-occurrences/resolved-occurrences';
import { loadHabitForecast } from '../history/habit-forecast';
import { openTargetRuns, plannedHabits } from '../history/history-planning';
import { weeklyQuestTarget } from '../quest-hours/weekly-target';
import { questSoFar } from '../quest-hours/quest-time';
import { loadAgendaContext } from './agenda-context';
import {
  findRunningChallenge,
  openQuestion,
  runningChallengeResponse,
} from '../month-challenges/challenge-store';
import { monthEnd } from '../month-challenges/challenge-rules';
import { sortInDay } from './day-order';
import { followedHabit } from '../habits/cue';
import { postponedOf } from '../todos/postpone-count';
import {
  DayPlannerGoalDto,
  DayPlannerHabitItemDto,
  DayPlannerItemDto,
  DayPlannerResponseDto,
  DayPlannerTodoItemDto,
} from './dto/day-planner-response.dto';
import { WeekPlanResponseDto } from './dto/week-plan.dto';
import {
  arrangePlan,
  eventCandidates,
  planDates,
  plannedHabitCandidate,
  resolvedHabitCandidate,
  todoCandidate,
} from './week-plan';

/** Fields filled after mapping, from lookups across all items. */
type ContextField =
  | 'categoryName'
  | 'categoryColor'
  | 'why'
  | 'goal'
  | 'campaign'
  | 'workedMinutes'
  | 'streak'
  | 'monthChallenge'
  | 'cue';

@Injectable()
export class DayPlannerService {
  constructor(
    private readonly scheduling: HabitSchedulingService,
    private readonly clock: Clock,
    private readonly unitOfWork: UserUnitOfWork,
  ) {}

  /**
   * Heute: one response from one snapshot with one `now`, so every part
   * speaks of the same moment and the same stored state
   * (`answerAsOfNow`).
   */
  getToday(userId: string): Promise<DayPlannerResponseDto> {
    return this.scheduling.answerAsOfNow(userId, (manager, now) =>
      this.todayIn(manager, userId, now),
    );
  }

  /**
   * Heute and further reads from the same snapshot with the same `now`
   * (the nudges' state, docs/nudges.md).
   */
  readToday<T>(
    userId: string,
    then: (
      manager: EntityManager,
      now: Date,
      today: DayPlannerResponseDto,
    ) => Promise<T>,
  ): Promise<T> {
    return this.scheduling.answerAsOfNow(userId, async (manager, now) =>
      then(manager, now, await this.todayIn(manager, userId, now)),
    );
  }

  private async todayIn(
    manager: EntityManager,
    userId: string,
    now: Date,
  ): Promise<DayPlannerResponseDto> {
    const today = dayOf(now);

    // One transaction, one connection: the reads go in order, not in parallel.
    const todos = await this.findTodosForToday(manager, userId, today);
    const occurrences = await this.scheduling.todayRuns(manager, userId, now);
    const context = await loadAgendaContext(manager, userId, today);
    const { ancestry } = context;
    // Runs are as of now: the challenge counts today's as stored.
    const monthChallenge = await runningChallengeResponse(manager, userId, now);
    const challengeQuestion = await openQuestion(manager, userId, now);

    // The week's stretches: today's work and the week's quest hours.
    const { startDate, endDate } = weekRange(today);
    const habitIds = occurrences.map((occurrence) => occurrence.habitId);
    const parents = await this.parentsOf(manager, userId, todos);
    const habitGoalsByHabit = await this.habitGoalsFor(
      manager,
      userId,
      habitIds,
      today,
    );
    const logs = await logsOfDays(manager, userId, startDate, endDate);
    const questTarget = await weeklyQuestTarget(manager, userId, startDate);
    const streaks = await loadStreaks(manager, habitIds, now);
    const workedOn = (key: 'todoId' | 'occurrenceId', id: number): number =>
      workedMinutes(
        logs.filter((log) => log[key] === id),
        today,
      );

    const entries = [
      ...todos.map((todo) => {
        const parent =
          todo.parentId === null ? undefined : parents.get(todo.parentId);
        const item: DayPlannerItemDto = {
          ...this.mapTodo(todo, today),
          ...context.todo(todo),
          goal: parent
            ? { title: parent, completed: null, target: null, periodEnd: null }
            : null,
          workedMinutes: workedOn('todoId', todo.id),
        };
        return { item, id: todo.id, dayPosition: todo.dayPosition };
      }),
      ...occurrences.map((occurrence) => {
        const item: DayPlannerItemDto = {
          ...this.mapOccurrence(occurrence, today, now),
          ...context.habit(occurrence.habit),
          goal: habitGoalsByHabit.get(occurrence.habitId) ?? null,
          workedMinutes: workedOn('occurrenceId', occurrence.id),
          streak: streaks.get(occurrence.habitId) ?? NO_STREAK,
          monthChallenge: monthChallenge?.habitId === occurrence.habitId,
        };
        return { item, id: occurrence.id, dayPosition: occurrence.dayPosition };
      }),
    ];
    const items = sortInDay(entries, (entry) => ({
      ...entry,
      ...entry.item,
      cueHabitId:
        entry.item.type === 'habit' ? followedHabit(entry.item.cue) : null,
    })).map(({ item, dayPosition }) => ({ ...item, dayPosition }));

    const externalEvents = await eventsOfDays(manager, { userId }, today);
    return new DayPlannerResponseDto({
      date: today,
      items,
      externalEvents: externalEvents.map(
        ({ id, title, start, end, dayPosition, doneAt }) => ({
          id,
          title,
          start: start.toISOString(),
          end: end.toISOString(),
          dayPosition,
          done: doneAt !== null,
        }),
      ),
      workedMinutes: workedMinutes(logs, today),
      questHours: {
        ...questSoFar(
          await withCampaigns(manager, userId, logs, ancestry),
          today,
        ),
        weeklyTargetMinutes: questTarget,
      },
      monthChallenge,
      challengeQuestion,
    });
  }

  /**
   * `days` days from `from` as a board of columns, and what is overdue,
   * from one snapshot with one `now` (`answerAsOfNow`). Todos follow the
   * todo agenda, habits the forecast history uses; past days only show what
   * was done. Today's runs are stored before the read, as for Heute, so the
   * board can sort, move and open them like Heute; later days keep their
   * forecast.
   */
  async getPlan(
    userId: string,
    from: string,
    days: number,
  ): Promise<WeekPlanResponseDto> {
    const dates = planDates(from, days);
    const firstDay = dates[0];
    const lastDay = dates[dates.length - 1];
    return this.scheduling.answerAsOfNow(userId, async (manager, now) => {
      const today = dayOf(now);
      // Open items only exist from today on; earlier ones are overdue.
      const ahead = dates.filter((date) => date >= today);
      // Today is always forecast: its carried-over runs are overdue.
      const forecastDates = [today, ...ahead.filter((date) => date !== today)];
      const context = await loadAgendaContext(manager, userId, today);
      const { ancestry } = context;
      const labels = (habit: HabitEntity) => context.habit(habit);
      const open = ahead.length
        ? await openScheduledTodos(manager, userId, {
            firstDay: ahead[0],
            lastDay,
            includeOverdue: false,
          })
        : [];
      const overdue = await overdueTodos(manager, userId, today);
      const completed = await completedTodos(manager, userId, {
        firstDay,
        lastDay,
      });
      const resolved = await resolvedOccurrences(manager, userId, {
        firstDay,
        lastDay,
      });
      const forecast = await loadHabitForecast(
        manager,
        userId,
        forecastDates,
        today,
        now,
      );
      const positions = new Map(
        forecast.occurrences.map(({ id, dayPosition }) => [id, dayPosition]),
      );
      // Places the person gave runs the schedule only forecasts.
      const forecastPlaces = new Map(
        (
          await manager.getRepository(HabitForecastPlaceEntity).findBy({
            userId,
            date: Between(firstDay, lastDay),
          })
        ).map((place) => [`${place.habitId}|${place.date}`, place.dayPosition]),
      );
      const streaks = await loadStreaks(
        manager,
        [
          ...forecast.habits.map(({ id }) => id),
          ...resolved.map(({ habitId }) => habitId),
        ],
        now,
      );
      const streakOf = (habitId: number) => streaks.get(habitId) ?? NO_STREAK;
      // The marker: runs of the challenge's Daily within its month.
      const challenge = await findRunningChallenge(manager, userId, today);
      const challengeOn = (habitId: number, date: string) =>
        challenge?.habitId === habitId && date <= monthEnd(challenge.month);
      const planned = [
        ...plannedHabits(
          forecast.habits,
          forecast.slots,
          forecast.occurrences,
          today,
          labels,
        ),
        // Today's run of a weekly target, as Heute lists it.
        ...(dates.includes(today)
          ? openTargetRuns(
              forecast.habits,
              forecast.versions,
              forecast.occurrences,
              today,
              labels,
            )
          : []),
      ]
        // A stable start for runs that were never sorted.
        .sort((first, second) => first.title.localeCompare(second.title, 'de'));

      const candidates = [
        ...[...overdue, ...open, ...completed].map((todo) =>
          todoCandidate(todo, today, ancestry.campaignOf(todo)),
        ),
        ...planned.map((item) =>
          plannedHabitCandidate(
            item,
            item.id === null
              ? (forecastPlaces.get(`${item.habitId}|${item.date}`) ?? null)
              : (positions.get(item.id) ?? null),
            today,
            ancestry.habitCampaign(item.habitId!),
            streakOf(item.habitId!),
            challengeOn(item.habitId!, item.date < today ? today : item.date),
          ),
        ),
        ...resolved.map((occurrence) =>
          resolvedHabitCandidate(
            {
              ...occurrence,
              status:
                occurrence.status === HabitOccurrenceStatus.COMPLETED
                  ? 'completed'
                  : 'skipped',
            },
            occurrence.habit,
            effectiveDuration(occurrence, occurrence.habit),
            ancestry.habitCampaign(occurrence.habitId),
            streakOf(occurrence.habitId),
            challengeOn(
              occurrence.habitId,
              occurrence.resolvedDate ?? occurrence.scheduledDate,
            ),
            labels(occurrence.habit).cue,
          ),
        ),
      ];
      return {
        startDate: firstDay,
        endDate: lastDay,
        today,
        ...arrangePlan(dates, [
          ...candidates,
          // Google events stand among them at their places.
          ...eventCandidates(
            await eventsOfDays(manager, { userId }, firstDay, lastDay),
            dates,
          ),
        ]),
      };
    });
  }

  /**
   * Stores the order the user sorted a day into: every item takes its index
   * as position. It works for any day, because a position only counts among
   * the items of the day an item is on. Nothing is written unless all items
   * are the user's own, Google events included (one deleted in Google is
   * not found either).
   */
  reorder(
    userId: string,
    items: {
      type: 'todo' | 'habit' | 'event' | 'forecast';
      id: number;
      date?: string;
    }[],
  ): Promise<void> {
    const idsOf = (type: 'todo' | 'habit' | 'event' | 'forecast'): number[] => [
      ...new Set(
        items.filter((item) => item.type === type).map(({ id }) => id),
      ),
    ];
    const todoIds = idsOf('todo');
    const occurrenceIds = idsOf('habit');
    const eventIds = idsOf('event');
    const forecastHabitIds = idsOf('forecast');
    return this.unitOfWork.run(userId, async (manager) => {
      if (
        forecastHabitIds.length &&
        (await manager
          .getRepository(HabitEntity)
          .countBy({ userId, id: In(forecastHabitIds) })) !==
          forecastHabitIds.length
      )
        throw new NotFoundException('An item to sort was not found');
      const todos = todoIds.length
        ? await manager
            .getRepository(TodoEntity)
            .countBy({ userId, id: In(todoIds) })
        : 0;
      const occurrences = occurrenceIds.length
        ? await ownedOccurrences(manager, userId)
            .andWhere('"occurrence"."id" IN (:...occurrenceIds)', {
              occurrenceIds,
            })
            .getCount()
        : 0;
      const events = eventIds.length
        ? await manager
            .getRepository(ExternalEventEntity)
            .countBy({ userId, id: In(eventIds) })
        : 0;
      if (
        todos !== todoIds.length ||
        occurrences !== occurrenceIds.length ||
        events !== eventIds.length
      )
        throw new NotFoundException('An item to sort was not found');
      for (const [dayPosition, { type, id, date }] of items.entries()) {
        if (type === 'forecast') {
          // The run is stored on its day; until then its place waits.
          const places = manager.getRepository(HabitForecastPlaceEntity);
          await places.delete({ habitId: id, date });
          await places.insert({ userId, habitId: id, date, dayPosition });
          continue;
        }
        if (type === 'event') {
          await manager
            .getRepository(ExternalEventEntity)
            .update({ id, userId }, { dayPosition });
          continue;
        }
        await manager
          .getRepository(type === 'todo' ? TodoEntity : HabitOccurrenceEntity)
          .update({ id }, { dayPosition });
      }
    });
  }

  /**
   * Ticks a Google event off or opens it again, under the user lock like
   * every change, so a sync running meanwhile comes before or after it.
   * Only the app's copy changes, and a sync never writes the tick.
   */
  setEventDone(userId: string, id: number, done: boolean): Promise<void> {
    return this.unitOfWork.run(userId, async (manager) => {
      const result = await manager
        .getRepository(ExternalEventEntity)
        .update({ id, userId }, { doneAt: done ? this.clock.now() : null });
      if (!result.affected) throw new NotFoundException('Event not found');
    });
  }

  /** Titles of the direct parents: the goal a todo is a step towards. */
  private async parentsOf(
    manager: EntityManager,
    userId: string,
    todos: TodoEntity[],
  ): Promise<Map<number, string>> {
    const ids = [
      ...new Set(
        todos.flatMap((todo) =>
          todo.parentId === null ? [] : [todo.parentId],
        ),
      ),
    ];
    if (!ids.length) return new Map();
    const parents = await manager.getRepository(TodoEntity).find({
      select: { id: true, title: true },
      where: { userId, id: In(ids) },
    });
    return new Map(parents.map((parent) => [parent.id, parent.title]));
  }

  /** The goal each habit counts towards in a period covering today. */
  private async habitGoalsFor(
    manager: EntityManager,
    userId: string,
    habitIds: number[],
    today: string,
  ): Promise<Map<number, DayPlannerGoalDto>> {
    if (!habitIds.length) return new Map();
    const goals = await manager.getRepository(TodoEntity).find({
      where: {
        userId,
        goalHabitId: In([...new Set(habitIds)]),
        periodStart: LessThanOrEqual(today),
        periodEnd: MoreThanOrEqual(today),
      },
    });
    const progress = await habitGoals(manager, goals);
    const result = new Map<number, DayPlannerGoalDto>();
    for (const goal of goals) {
      const counted = progress.get(goal.id);
      if (!counted) continue;
      result.set(counted.habitId, {
        title: goal.title,
        completed: counted.completed,
        target: counted.target,
        periodEnd: goal.periodEnd,
      });
    }
    return result;
  }

  private async findTodosForToday(
    manager: EntityManager,
    userId: string,
    today: string,
  ): Promise<TodoEntity[]> {
    const day = { firstDay: today, lastDay: today };
    const open = await openScheduledTodos(manager, userId, {
      ...day,
      includeOverdue: true,
    });
    const completed = await completedTodos(manager, userId, day);
    return [...open, ...completed];
  }

  private mapTodo(
    todo: TodoEntity,
    today: string,
  ): Omit<DayPlannerTodoItemDto, ContextField> {
    // Open todos follow the agenda; completed ones stay on their own day.
    const placement = todo.completed ? null : placeOpenTodo(todo, today);
    const scheduledDate =
      placement?.scheduledDate ??
      todo.scheduledDate ??
      (todo.completedAt ? dayOf(todo.completedAt) : null);
    if (!scheduledDate) throw new Error('Expected a planned or completed todo');

    return {
      type: 'todo',
      todoId: todo.id,
      title: todo.title,
      status: todo.completed ? 'completed' : 'pending',
      scheduledDate,
      timeOfDay: todo.timeOfDay ?? null,
      completedAt: todo.completedAt?.toISOString() ?? null,
      plannedDurationMinutes: todo.plannedDurationMinutes,
      isOverdue: placement?.isOverdue ?? false,
      timerEligible: isTodoTimerEligible(todo),
      focusBlock: todo.focusBlock ?? 'default',
      postponed: postponedOf(todo, today),
    };
  }

  private mapOccurrence(
    occurrence: HabitOccurrenceEntity,
    today: string,
    now: Date,
  ): Omit<DayPlannerHabitItemDto, ContextField> {
    if (!occurrence.habit || !occurrence.scheduleVersion) {
      throw new Error('Missing occurrence relations');
    }

    const pending = occurrence.status === HabitOccurrenceStatus.PENDING;
    const dueDate = occurrenceDueDate(occurrence);

    return {
      type: 'habit',
      plannedDurationMinutes: effectiveDuration(occurrence, occurrence.habit),
      timeOfDay: occurrence.habit.timeOfDay ?? null,
      occurrenceId: occurrence.id,
      habitId: occurrence.habitId,
      title: occurrence.habit.title,
      status: occurrence.status,
      scheduledDate: pending ? dueDate : occurrence.scheduledDate,
      moveUntil: pending
        ? lastMovableDate(occurrence.scheduleVersion, occurrence.scheduledDate)
        : null,
      scheduleType: occurrence.scheduleVersion.type,
      isOverdue: pending && dueDate < today,
      timerEligible:
        runRefusal({
          run: occurrence,
          version: occurrence.scheduleVersion,
          habit: occurrence.habit,
          now,
        }) === null,
      focusBlock: occurrence.habit.focusBlock ?? 'default',
    };
  }
}
