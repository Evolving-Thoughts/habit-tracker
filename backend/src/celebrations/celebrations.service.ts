import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { Clock } from '../common/clock';
import { dayOf, weekRange } from '../common/date/local-day';
import { refuseIf } from '../common/refusal';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { DayPlannerService } from '../day-planner/day-planner.service';
import type { DayPlannerResponseDto } from '../day-planner/dto/day-planner-response.dto';
import { NudgeSettingsEntity } from '../nudges/nudge.entities';
import { sortedWorkHours, workHoursRefusal } from '../nudges/nudge-rules';
import { questWeek } from '../quest-hours/quest-time';
import { TodoEntity } from '../todos/entities/todo.entity';
import { loadTodoAncestry } from '../todos/todo-ancestry';
import { withCampaigns } from '../work-logs/day-logs';
import { WorkLogEntity } from '../work-logs/work-log.entity';
import type {
  CampaignMomentResponse,
  CampaignReviewResponse,
  CelebrationSettingsResponse,
  CelebrationsTodayResponse,
  ClaimMomentsResponse,
  SaveCelebrationSettingsDto,
  SaveWorkPlanDto,
  WorkPlanResponse,
} from './celebration.dto';
import {
  CelebratedCampaignEntity,
  CelebratedDayEntity,
  CelebrationSettingsEntity,
} from './celebration.entities';
import {
  dayReached,
  momentState,
  suggestedGoals,
  tallyOf,
  workGoalsRefusal,
  type DayOccasion,
} from './celebration-rules';
import { celebratedOn, celebrationSwitches } from './celebration-store';
import { currentGoals, isDayOff, setWorkGoals } from './work-goal-store';

/**
 * Celebrations (docs/celebrations.md). The server decides whether an
 * occasion is reached and keeps the marks; a device shows a moment only
 * after it claimed it here, so a moment comes once, on one device.
 */
@Injectable()
export class CelebrationsService {
  constructor(
    private readonly db: DataSource,
    private readonly clock: Clock,
    private readonly unitOfWork: UserUnitOfWork,
    private readonly dayPlanner: DayPlannerService,
  ) {}

  settings(userId: string): Promise<CelebrationSettingsResponse> {
    return this.settingsOf(this.db.manager, userId);
  }

  saveSettings(
    userId: string,
    dto: SaveCelebrationSettingsDto,
  ): Promise<CelebrationSettingsResponse> {
    if (dto.workGoals) refuseIf(workGoalsRefusal(dto.workGoals));
    return this.unitOfWork.run(userId, async (manager) => {
      const current = await celebrationSwitches(manager, userId);
      await manager.getRepository(CelebrationSettingsEntity).upsert(
        {
          userId,
          dayDone: dto.dayDone ?? current.dayDone,
          workGoalReached: dto.workGoalReached ?? current.workGoalReached,
          campaignDone: dto.campaignDone ?? current.campaignDone,
          workGoalNotification:
            dto.workGoalNotification ?? current.workGoalNotification,
        },
        ['userId'],
      );
      if (dto.workGoals)
        await setWorkGoals(manager, userId, this.clock.today(), dto.workGoals);
      return this.settingsOf(manager, userId);
    });
  }

  workPlan(userId: string): Promise<WorkPlanResponse> {
    return this.workPlanOf(this.db.manager, userId);
  }

  saveWorkPlan(
    userId: string,
    dto: SaveWorkPlanDto,
  ): Promise<WorkPlanResponse> {
    refuseIf(workHoursRefusal(dto.workHours));
    refuseIf(workGoalsRefusal(dto.workGoals));
    return this.unitOfWork.run(userId, async (manager) => {
      await manager
        .getRepository(NudgeSettingsEntity)
        .upsert({ userId, workHours: sortedWorkHours(dto.workHours) }, [
          'userId',
        ]);
      await setWorkGoals(manager, userId, this.clock.today(), dto.workGoals);
      return this.workPlanOf(manager, userId);
    });
  }

  today(userId: string): Promise<CelebrationsTodayResponse> {
    return this.dayPlanner.readToday(userId, (manager, now, heute) =>
      this.todayFrom(manager, userId, now, heute),
    );
  }

  /**
   * Marks the moments that are due as shown and answers which ones this
   * call marked. Anything not due (open, off, shown already, also by
   * another device a moment ago) is left out.
   */
  async claim(
    userId: string,
    occasions: DayOccasion[],
  ): Promise<ClaimMomentsResponse> {
    const before = await this.today(userId);
    const due = occasions.filter(
      (occasion) =>
        (occasion === 'day' ? before.day : before.workGoal).kind === 'due',
    );
    const claimed: DayOccasion[] = [];
    if (due.length)
      await this.unitOfWork.run(userId, async (manager) => {
        for (const occasion of due) {
          const result = await manager
            .createQueryBuilder()
            .insert()
            .into(CelebratedDayEntity)
            .values({ userId, date: before.date, occasion })
            .orIgnore()
            .returning(['occasion'])
            .execute();
          if ((result.raw as unknown[]).length) claimed.push(occasion);
        }
      });
    return { claimed, today: await this.today(userId) };
  }

  /** The look back on a completed campaign of this person. */
  campaignReview(
    userId: string,
    campaignId: number,
  ): Promise<CampaignReviewResponse> {
    return this.unitOfWork.read((manager) =>
      this.reviewOf(manager, userId, campaignId),
    );
  }

  /**
   * Claims a completed campaign's moment: `claimed` once per campaign,
   * and only while the moment is switched on. The review comes either way.
   */
  claimCampaign(
    userId: string,
    campaignId: number,
  ): Promise<CampaignMomentResponse> {
    return this.unitOfWork.run(userId, async (manager) => {
      const review = await this.reviewOf(manager, userId, campaignId);
      if (!(await celebrationSwitches(manager, userId)).campaignDone)
        return { claimed: false, review };
      const result = await manager
        .createQueryBuilder()
        .insert()
        .into(CelebratedCampaignEntity)
        .values({ userId, campaignId })
        .orIgnore()
        .returning(['campaignId'])
        .execute();
      return { claimed: (result.raw as unknown[]).length > 0, review };
    });
  }

  private async todayFrom(
    manager: EntityManager,
    userId: string,
    now: Date,
    heute: DayPlannerResponseDto,
  ): Promise<CelebrationsTodayResponse> {
    const day = dayOf(now);
    const switches = await celebrationSwitches(manager, userId);
    const shown = await celebratedOn(manager, userId, day);
    const tally = tallyOf(await plannedItems(manager, userId, heute.items));
    const goal = heute.workGoal;
    const goalReached =
      goal === null
        ? (await isDayOff(manager, userId, day)) &&
          (await currentGoals(manager, userId, day)) !== null
          ? 'day-off'
          : 'nothing-planned'
        : goal.workedMinutes >= goal.minutes;
    return {
      date: day,
      day: momentState({
        enabled: switches.dayDone,
        shown: shown.has('day'),
        reached: dayReached(tally),
      }),
      workGoal: momentState({
        enabled: switches.workGoalReached,
        shown: shown.has('work-goal'),
        reached: goalReached,
      }),
      goal,
      openToday: tally.open,
    };
  }

  private async reviewOf(
    manager: EntityManager,
    userId: string,
    campaignId: number,
  ): Promise<CampaignReviewResponse> {
    const todo = await manager.findOneBy(TodoEntity, {
      id: campaignId,
      userId,
      deletedAt: IsNull(),
    });
    if (!todo) throw new NotFoundException('Kampagne nicht gefunden.');
    const today = this.clock.today();
    const ancestry = await loadTodoAncestry(manager, userId, today);
    if (todo.parentId !== null || !ancestry.isCampaign(todo))
      throw new ConflictException('Das ist keine Kampagne.');
    if (!todo.completed || !todo.completedAt)
      throw new ConflictException('Die Kampagne ist noch nicht abgeschlossen.');
    const logs = await manager.find(WorkLogEntity, {
      where: { userId },
      order: { startedAt: 'ASC', id: 'ASC' },
    });
    const counted = await withCampaigns(manager, userId, logs, ancestry);
    const hours = questWeek(
      counted,
      weekRange(today).startDate,
      ancestry.campaignTargets(),
    );
    const [{ done }] = await manager.query<{ done: number }[]>(
      `WITH RECURSIVE below AS (
         SELECT id, completed FROM todos
         WHERE "parentId" = $1 AND "userId" = $2 AND "deletedAt" IS NULL
         UNION ALL
         SELECT child.id, child.completed FROM todos child
         JOIN below ON child."parentId" = below.id
         WHERE child."userId" = $2 AND child."deletedAt" IS NULL
       )
       SELECT count(*) FILTER (WHERE completed)::int AS done FROM below`,
      [campaignId, userId],
    );
    return {
      campaign: {
        id: todo.id,
        title: todo.title,
        why: todo.why,
        color: todo.color,
        icon: todo.icon,
      },
      totalMinutes:
        hours.campaigns.find((row) => row.campaign.id === todo.id)
          ?.totalMinutes ?? 0,
      ...period(
        todo.createdAt,
        counted.find((log) => log.campaign?.id === todo.id)?.startedAt ?? null,
        todo.completedAt,
      ),
      questsDone: done,
    };
  }

  private async workPlanOf(
    manager: EntityManager,
    userId: string,
  ): Promise<WorkPlanResponse> {
    const nudges = await manager.findOneBy(NudgeSettingsEntity, { userId });
    return {
      workHours: sortedWorkHours(nudges?.workHours ?? []),
      workGoals: await currentGoals(manager, userId, this.clock.today()),
    };
  }

  private async settingsOf(
    manager: EntityManager,
    userId: string,
  ): Promise<CelebrationSettingsResponse> {
    const switches = await celebrationSwitches(manager, userId);
    const nudges = await manager.findOneBy(NudgeSettingsEntity, { userId });
    return {
      ...switches,
      workGoals: await currentGoals(manager, userId, this.clock.today()),
      suggestedWorkGoals: suggestedGoals(nudges?.workHours ?? []),
    };
  }
}

/**
 * From its first day (created, or measured earlier, as imported or
 * replayed data can be) to the day it was completed.
 */
function period(
  createdAt: Date,
  firstMeasured: Date | null,
  completedAt: Date,
): { startDate: string; endDate: string } {
  const endDate = dayOf(completedAt);
  const days = [dayOf(createdAt), endDate];
  if (firstMeasured) days.push(dayOf(firstMeasured));
  return { startDate: days.sort()[0], endDate };
}

/**
 * Heute also lists quests done today that never had a day; they were not
 * planned for today, so they do not make the day done (docs/celebrations.md).
 */
async function plannedItems<T extends DayPlannerResponseDto['items'][number]>(
  manager: EntityManager,
  userId: string,
  items: readonly T[],
): Promise<T[]> {
  const doneTodoIds = items.flatMap((item) =>
    item.type === 'todo' && item.status === 'completed' ? [item.todoId] : [],
  );
  if (!doneTodoIds.length) return [...items];
  const loose = await manager.find(TodoEntity, {
    select: { id: true },
    where: { userId, id: In(doneTodoIds), scheduledDate: IsNull() },
  });
  const looseIds = new Set(loose.map((todo) => todo.id));
  return items.filter(
    (item) => !(item.type === 'todo' && looseIds.has(item.todoId)),
  );
}
