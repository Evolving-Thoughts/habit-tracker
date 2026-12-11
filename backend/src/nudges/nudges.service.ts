import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../common/clock';
import { dayOf, timeOfDayOf, weekdayOf } from '../common/date/local-day';
import { refuseIf } from '../common/refusal';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { DayPlannerService } from '../day-planner/day-planner.service';
import { MAX_SEGMENT_MS } from '../timers/timer-math';
import { findOpenTimer } from '../timers/stopwatch-store';
import { logsOfDays } from '../work-logs/day-logs';
import { workedMinutes, type WorkInterval } from '../work-logs/work-time';
import type {
  NudgeSettingsResponse,
  NudgeStateResponse,
  SaveNudgeSettingsDto,
} from './nudge.dto';
import { NudgeDayOffEntity, NudgeSettingsEntity } from './nudge.entities';
import {
  focusOf,
  nudgesActive,
  reminderHours,
  sortedWorkHours,
  withinWorkHours,
  workHoursRefusal,
} from './nudge-rules';

/**
 * Nudges against procrastination (docs/nudges.md). The server keeps the
 * work hours, the switch, the first-nudge flag and the days off, and tells
 * the phone what it needs to decide; which apps run never reaches it.
 */
@Injectable()
export class NudgesService {
  constructor(
    private readonly db: DataSource,
    private readonly clock: Clock,
    private readonly unitOfWork: UserUnitOfWork,
    private readonly dayPlanner: DayPlannerService,
  ) {}

  settings(userId: string): Promise<NudgeSettingsResponse> {
    return this.settingsOf(this.db.manager, userId);
  }

  saveSettings(
    userId: string,
    dto: SaveNudgeSettingsDto,
  ): Promise<NudgeSettingsResponse> {
    if (dto.workHours) refuseIf(workHoursRefusal(dto.workHours));
    if (dto.nudgeHours) refuseIf(workHoursRefusal(dto.nudgeHours));
    return this.unitOfWork.run(userId, async (manager) => {
      const current = await this.settingsOf(manager, userId);
      const next: NudgeSettingsResponse = {
        ...current,
        workHours: dto.workHours
          ? sortedWorkHours(dto.workHours)
          : current.workHours,
        nudgeHours:
          dto.nudgeHours === undefined
            ? current.nudgeHours
            : dto.nudgeHours && sortedWorkHours(dto.nudgeHours),
        enabled: dto.enabled ?? current.enabled,
        workStartReminder: dto.workStartReminder ?? current.workStartReminder,
      };
      await this.store(manager, userId, next);
      return next;
    });
  }

  /**
   * The phone's poll: work hours, worked minutes, the stopwatch, today's
   * focus card and the flags, all as of one `now` from one snapshot.
   */
  state(userId: string): Promise<NudgeStateResponse> {
    return this.dayPlanner.readToday(userId, async (manager, now, heute) => {
      const today = dayOf(now);
      const settings = await this.settingsOf(manager, userId);
      const dayOff = await manager
        .getRepository(NudgeDayOffEntity)
        .existsBy({ userId, date: today });
      const timer = await findOpenTimer(manager, userId);
      const intervals: WorkInterval[] = await logsOfDays(
        manager,
        userId,
        today,
      );
      const segmentStart =
        timer?.state === 'running' ? timer.segmentStartedAt : null;
      // The running stretch counts as worked; overlap with its block's log once.
      if (segmentStart)
        intervals.push({
          startedAt: segmentStart,
          endedAt: new Date(
            Math.min(now.getTime(), segmentStart.getTime() + MAX_SEGMENT_MS),
          ),
        });
      const timed = !timer
        ? null
        : timer.todoId !== null
          ? { kind: 'todo' as const, id: timer.todoId }
          : { kind: 'occurrence' as const, id: timer.occurrenceId! };
      const clock = timeOfDayOf(now);
      const [hours, minutes] = clock.split(':').map(Number);
      return {
        serverNow: now.toISOString(),
        active: nudgesActive(settings),
        withinWorkHours: withinWorkHours(
          reminderHours(settings),
          weekdayOf(today),
          clock,
        ),
        dayOff,
        workedMinutes: workedMinutes(intervals, today),
        stopwatchRunning: segmentStart !== null,
        openTimerId: timer?.id ?? null,
        focus: focusOf(heute.items, hours * 60 + minutes, timed),
        firstNudgeShown: settings.firstNudgeShown,
      };
    });
  }

  /** "Ja, heute frei": no nudge until tomorrow. */
  async takeDayOff(userId: string): Promise<NudgeStateResponse> {
    await this.unitOfWork.run(userId, async (manager) => {
      await manager
        .getRepository(NudgeDayOffEntity)
        .upsert({ userId, date: dayOf(this.clock.now()) }, ['userId', 'date']);
    });
    return this.state(userId);
  }

  /** The very first nudge was shown: later ones never offer to switch off. */
  async markFirstShown(userId: string): Promise<NudgeStateResponse> {
    await this.change(userId, { firstNudgeShown: true });
    return this.state(userId);
  }

  /** "Erinnerungen ausschalten" on the very first nudge. */
  async switchOff(userId: string): Promise<NudgeStateResponse> {
    await this.change(userId, { enabled: false, firstNudgeShown: true });
    return this.state(userId);
  }

  private change(
    userId: string,
    patch: Partial<NudgeSettingsResponse>,
  ): Promise<void> {
    return this.unitOfWork.run(userId, async (manager) => {
      const current = await this.settingsOf(manager, userId);
      await this.store(manager, userId, { ...current, ...patch });
    });
  }

  private async store(
    manager: EntityManager,
    userId: string,
    settings: NudgeSettingsResponse,
  ): Promise<void> {
    await manager
      .getRepository(NudgeSettingsEntity)
      .upsert({ userId, ...settings }, ['userId']);
  }

  private async settingsOf(
    manager: EntityManager,
    userId: string,
  ): Promise<NudgeSettingsResponse> {
    const row = await manager
      .getRepository(NudgeSettingsEntity)
      .findOneBy({ userId });
    return {
      workHours: sortedWorkHours(row?.workHours ?? []),
      nudgeHours: row?.nudgeHours ? sortedWorkHours(row.nudgeHours) : null,
      enabled: row?.enabled ?? true,
      firstNudgeShown: row?.firstNudgeShown ?? false,
      workStartReminder: row?.workStartReminder ?? true,
    };
  }
}
