import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager, In, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { ExternalEventEntity } from '../calendar/calendar.entities';
import { dayOf, weekRange } from '../common/date/local-day';
import { Clock } from '../common/clock';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { HabitSchedulingService } from '../habits/scheduling/habit-scheduling.service';
import { TodoEntity } from '../todos/entities/todo.entity';
import { habitGoals } from '../todos/habit-goal';
import { logsOfDays, withCampaigns } from '../work-logs/day-logs';
import { workedMinutes } from '../work-logs/work-time';
import { weeklyQuestTarget } from '../quest-hours/weekly-target';
import { questSoFar } from '../quest-hours/quest-time';
import {
  openQuestion,
  runningChallengeResponse,
} from '../month-challenges/challenge-store';
import {
  OrderedItem,
  readDayEntries,
  restoreDayPlaces,
  storeDayOrder,
  type StoredPlace,
} from './day-entries';
import {
  DayPlannerGoalDto,
  DayPlannerItemDto,
  DayPlannerResponseDto,
} from './dto/day-planner-response.dto';
import { WeekPlanResponseDto } from './dto/week-plan.dto';
import { arrangePlan, planDates } from './week-plan';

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
    const { entries, context } = await readDayEntries(manager, userId, now, {
      dates: [today],
      overdue: true,
      done: true,
    });
    // Runs are as of now: the challenge counts today's as stored.
    const monthChallenge = await runningChallengeResponse(manager, userId, now);
    const challengeQuestion = await openQuestion(manager, userId, now);

    // The week's stretches: today's work and the week's quest hours.
    const { startDate, endDate } = weekRange(today);
    const todos = entries.flatMap((entry) =>
      entry.kind === 'todo' ? [entry.todo] : [],
    );
    const parents = await this.parentsOf(manager, userId, todos);
    const habitGoalsByHabit = await this.habitGoalsFor(
      manager,
      userId,
      entries.flatMap((entry) =>
        entry.kind === 'run' ? [entry.habit.id] : [],
      ),
      today,
    );
    const logs = await logsOfDays(manager, userId, startDate, endDate);
    const questTarget = await weeklyQuestTarget(manager, userId, startDate);
    const workedOn = (key: 'todoId' | 'occurrenceId', id: number): number =>
      workedMinutes(
        logs.filter((log) => log[key] === id),
        today,
      );

    const items = entries.flatMap((entry): DayPlannerItemDto[] => {
      const shared = {
        title: entry.title,
        timeOfDay: entry.timeOfDay,
        plannedDurationMinutes: entry.plannedDurationMinutes,
        isOverdue: entry.overdue,
        dayPosition: entry.dayPosition,
      };
      if (entry.kind === 'todo') {
        const { todo } = entry;
        const parent =
          todo.parentId === null ? undefined : parents.get(todo.parentId);
        return [
          {
            type: 'todo',
            todoId: todo.id,
            ...shared,
            categoryName: entry.categoryName,
            categoryColor: entry.categoryColor,
            why: entry.why,
            campaign: entry.campaign,
            status: entry.open ? 'pending' : 'completed',
            scheduledDate: entry.scheduledDate,
            completedAt: todo.completedAt?.toISOString() ?? null,
            timerEligible: entry.timerEligible,
            focusBlock: todo.focusBlock ?? 'default',
            postponed: entry.postponed,
            goal: parent
              ? {
                  title: parent,
                  completed: null,
                  target: null,
                  periodEnd: null,
                }
              : null,
            workedMinutes: workedOn('todoId', todo.id),
          },
        ];
      }
      // After `answerAsOfNow` every run of today is stored.
      if (entry.kind !== 'run' || !entry.run) return [];
      const { run, habit } = entry;
      return [
        {
          type: 'habit',
          occurrenceId: run.id,
          habitId: habit.id,
          ...shared,
          categoryName: entry.categoryName,
          categoryColor: entry.categoryColor,
          why: entry.why,
          campaign: entry.campaign,
          cue: entry.cue,
          status: entry.status,
          scheduledDate: entry.open ? entry.dueDate : entry.slotDate,
          moveUntil: entry.moveUntil,
          scheduleType: entry.scheduleType,
          timerEligible: entry.timerEligible,
          focusBlock: habit.focusBlock ?? 'default',
          streak: entry.streak,
          monthChallenge: entry.monthChallenge,
          goal: habitGoalsByHabit.get(habit.id) ?? null,
          workedMinutes: workedOn('occurrenceId', run.id),
        },
      ];
    });
    const externalEvents = entries
      .flatMap((entry) => (entry.kind === 'event' ? [entry.event] : []))
      .sort((first, second) => first.start.getTime() - second.start.getTime());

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
          await withCampaigns(manager, userId, logs, context.ancestry),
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
   * from one snapshot with one `now` (`answerAsOfNow`), as the day entries
   * stand (`readDayEntries`); past days only show what was done. Today's
   * runs are stored before the read, as for Heute, so the board can sort,
   * move and open them like Heute; later days keep their forecast.
   */
  async getPlan(
    userId: string,
    from: string,
    days: number,
  ): Promise<WeekPlanResponseDto> {
    const dates = planDates(from, days);
    return this.scheduling.answerAsOfNow(userId, async (manager, now) => {
      const { entries } = await readDayEntries(manager, userId, now, {
        dates,
        overdue: true,
        done: true,
      });
      return {
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        today: dayOf(now),
        ...arrangePlan(dates, entries),
      };
    });
  }

  /** Stores the order the user sorted a day into (`storeDayOrder`). */
  reorder(userId: string, items: OrderedItem[]): Promise<void> {
    return this.unitOfWork.run(userId, (manager) =>
      storeDayOrder(manager, userId, items),
    );
  }

  /** Gives places back as they stood, never sorted included (`restoreDayPlaces`). */
  restorePlaces(userId: string, places: StoredPlace[]): Promise<void> {
    return this.unitOfWork.run(userId, (manager) =>
      restoreDayPlaces(manager, userId, places),
    );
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
}
