import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { isAway } from '../absences/absence-store';
import { dayOf, timeOfDayOf } from '../common/date/local-day';
import {
  DayBestEntity,
  DayBestSettingsEntity,
  DEFAULT_CARD_MINUTES,
} from '../day-bests/day-best.entities';
import { DayPlannerService } from '../day-planner/day-planner.service';
import {
  countChallenge,
  findRunningChallenge,
} from '../month-challenges/challenge-store';
import { NudgeSettingsEntity } from '../nudges/nudge.entities';
import { focusOf } from '../nudges/nudge-rules';
import { findOpenTimer } from '../timers/stopwatch-store';
import { logsOfDays } from '../work-logs/day-logs';
import type {
  ReminderScheduleResponse,
  ScheduledReminder,
} from './reminder.dto';
import {
  celebratedOn,
  celebrationSwitches,
} from '../celebrations/celebration-store';
import { isDayOff, todayWorkGoal } from '../celebrations/work-goal-store';
import {
  challengePlan,
  dayBestPlan,
  durationText,
  reminderKey,
  timerPlan,
  workGoalPlan,
  workStartPlan,
  type ReminderKind,
  type ReminderPlan,
} from './reminder-rules';

type Message = { title: string; body: string; open: string; id?: string };

/**
 * The phone's reminders (docs/native-notifications.md), read from one
 * snapshot with one `now`, like Heute. Reads only: the phone remembers
 * what it showed, so nothing here is marked as sent, and the web push's
 * own marks (`remindedOn`) stay untouched.
 */
@Injectable()
export class RemindersService {
  constructor(private readonly dayPlanner: DayPlannerService) {}

  schedule(userId: string): Promise<ReminderScheduleResponse> {
    return this.dayPlanner.readToday(userId, async (manager, now, heute) => {
      const day = dayOf(now);
      const reminders: ScheduledReminder[] = [];
      const add = (
        kind: ReminderKind,
        plan: ReminderPlan,
        message: Message,
      ) => {
        if (plan.kind !== 'planned') return;
        reminders.push({
          key: reminderKey(kind, day, plan.dueAt, message.id),
          kind,
          dueAt: plan.dueAt.toISOString(),
          expiresAt: plan.expiresAt.toISOString(),
          title: message.title,
          body: message.body,
          open: message.open,
        });
      };

      const timer = await findOpenTimer(manager, userId);
      add(
        'timer',
        timerPlan(
          now,
          timer && {
            running: timer.state === 'running',
            reachesAt: timer.targetReachesAt,
            reachedAt: timer.targetReachedAt,
          },
        ),
        {
          title: timer ? `Soll erreicht: ${timer.title}` : '',
          body: 'Die Stoppuhr läuft weiter.',
          open: '/fokus',
          id: timer?.id,
        },
      );

      const bestSettings = await manager.findOneBy(DayBestSettingsEntity, {
        userId,
      });
      add(
        'day-best',
        dayBestPlan(now, {
          reminderEnabled: bestSettings?.reminderEnabled ?? true,
          cardMinutes: bestSettings?.cardMinutes ?? DEFAULT_CARD_MINUTES,
          hasEntry: await manager.existsBy(DayBestEntity, {
            userId,
            date: day,
          }),
        }),
        {
          title: 'Was war heute das Beste?',
          body: 'Eine Zeile reicht.',
          open: `/das-beste?tag=${day}`,
        },
      );

      const challenge = await this.challenge(manager, userId, day, now);
      add('challenge', challengePlan(now, challenge), {
        title: 'Monats-Challenge',
        body: `${challenge.title} ist heute noch offen.`,
        open: '/heute',
      });

      const settings = await manager.findOneBy(NudgeSettingsEntity, { userId });
      const timed = !timer
        ? null
        : timer.todoId !== null
          ? { kind: 'todo' as const, id: timer.todoId }
          : { kind: 'occurrence' as const, id: timer.occurrenceId! };
      const [hours, minutes] = timeOfDayOf(now).split(':').map(Number);
      const focus = focusOf(heute.items, hours * 60 + minutes, timed);
      add(
        'work-start',
        workStartPlan(now, {
          enabled: settings?.workStartReminder ?? true,
          workHours: settings?.workHours ?? [],
          dayOff: await this.dayOff(manager, userId, day),
          stopwatchRunning: timer?.state === 'running',
          logs: await logsOfDays(manager, userId, day),
        }),
        {
          title: 'Schon dran und nur die Stoppuhr vergessen?',
          body: focus
            ? `Oder magst du mit „${focus.title}“ anfangen?`
            : 'Oder magst du anfangen?',
          open: focus ? '/fokus' : '/heute',
        },
      );

      const goal = await todayWorkGoal(manager, userId, now);
      add(
        'work-goal',
        workGoalPlan(now, {
          enabled: (await celebrationSwitches(manager, userId))
            .workGoalNotification,
          dayOff: await this.dayOff(manager, userId, day),
          goal,
          celebrated: (await celebratedOn(manager, userId, day)).has(
            'work-goal',
          ),
        }),
        {
          title: 'Arbeitsziel erreicht',
          body: goal
            ? `${durationText(goal.minutes)} geschafft, wie vorgenommen.`
            : '',
          open: '/heute',
        },
      );

      reminders.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
      return { serverNow: now.toISOString(), reminders };
    });
  }

  /** „Heute frei“ from a nudge, or an Auszeit covering today. */
  private dayOff(
    manager: EntityManager,
    userId: string,
    day: string,
  ): Promise<boolean> {
    return isDayOff(manager, userId, day);
  }

  /**
   * The running challenge's reminder time and whether today's run is open
   * (not done, its Daily not in an Auszeit), as `challengeReminderTitle`
   * decides for the web push.
   */
  private async challenge(
    manager: EntityManager,
    userId: string,
    day: string,
    now: Date,
  ): Promise<{
    reminderMinutes: number | null;
    runOpen: boolean;
    title: string;
  }> {
    const challenge = await findRunningChallenge(manager, userId, day);
    if (!challenge || challenge.reminderMinutes === null || !challenge.habitId)
      return { reminderMinutes: null, runOpen: false, title: '' };
    const away = await isAway(manager, challenge.habitId, day);
    const { today } = await countChallenge(manager, challenge, now);
    return {
      reminderMinutes: challenge.reminderMinutes,
      runOpen: today.state === 'open' && !away,
      title: challenge.habit?.title ?? challenge.title,
    };
  }
}
