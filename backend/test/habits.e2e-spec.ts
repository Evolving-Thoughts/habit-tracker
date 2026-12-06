import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import {
  authenticatedRequest as request,
  SEEDED_AUTH_TABLES,
  seedAuth,
  TEST_USER,
} from './auth-fixture';
import { resetDatabase } from './reset-database';
import { holdUserLock, within } from './user-lock';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UserEntity } from '../src/auth/auth.entities';
import { UserUnitOfWork } from '../src/common/user-unit-of-work';
import { configureApp } from '../src/configure-app';
import {
  getCurrentDateInTimeZone,
  midnightInTimeZone,
} from '../src/common/date/date-only.utils';
import { DayPlannerResponseDto } from '../src/day-planner/dto/day-planner-response.dto';
import { ChangeHabitScheduleDto } from '../src/habits/dto/change-habit-schedule.dto';
import { CreateHabitDto } from '../src/habits/dto/create-habit.dto';
import { ScheduleDto } from '../src/habits/dto/schedule.dto';
import { HabitResponseDto } from '../src/habits/dto/habit-response.dto';
import { HabitEntity } from '../src/habits/entities/habit.entity';
import { HabitScheduleVersionEntity } from '../src/habits/entities/habit-schedule-version.entity';
import { HabitScheduleType } from '../src/habits/enums/habit-schedule-type.enum';
import { MissedOccurrencePolicy } from '../src/habits/enums/missed-occurrence-policy.enum';
import { Weekday } from '../src/habits/enums/weekday.enum';
import { HabitsService } from '../src/habits/habits.service';
import { HabitSchedulingService } from '../src/habits/scheduling/habit-scheduling.service';
import { HabitOccurrenceResponseDto } from '../src/habit-occurrences/dto/habit-occurrence-response.dto';
import {
  HabitOccurrenceEntity,
  type SkipCause,
} from '../src/habit-occurrences/entities/habit-occurrence.entity';
import { HabitOccurrenceStatus } from '../src/habit-occurrences/enums/habit-occurrence-status.enum';
import { addDays, dayOf, weekRange } from '../src/common/date/local-day';
import { TodoEntity } from '../src/todos/entities/todo.entity';

describe('Habit domain and day planner (e2e)', () => {
  let app: INestApplication;
  let server: Server;
  let dataSource: DataSource;
  let scheduling: HabitSchedulingService;
  let habitService: HabitsService;

  const interval = (days = 2): ScheduleDto => ({
    type: HabitScheduleType.INTERVAL,
    intervalDays: days,
  });

  const date = (): string => getCurrentDateInTimeZone();

  const relativeDate = (days: number): string => addDays(date(), days);

  async function create(
    overrides: Partial<CreateHabitDto> = {},
  ): Promise<HabitResponseDto> {
    const response = await request(server)
      .post('/habits')
      .send({
        title: 'Joggen',
        schedule: interval(),
        ...overrides,
      })
      .expect(201);

    return response.body as HabitResponseDto;
  }

  async function change(
    habitId: number,
    schedule: ScheduleDto,
    effectiveFrom?: string,
  ): Promise<HabitResponseDto> {
    const response = await request(server)
      .post(`/habits/${habitId}/schedule-changes`)
      .send({ schedule, effectiveFrom })
      .expect(201);

    return response.body as HabitResponseDto;
  }

  async function today(): Promise<HabitOccurrenceResponseDto[]> {
    const response = await request(server)
      .get('/habit-occurrences/today')
      .expect(200);

    return response.body as HabitOccurrenceResponseDto[];
  }

  async function status(
    occurrenceId: number,
    value: HabitOccurrenceStatus,
  ): Promise<HabitOccurrenceResponseDto> {
    const response = await request(server)
      .patch(`/habit-occurrences/${occurrenceId}/status`)
      .send({ status: value })
      .expect(200);

    return response.body as HabitOccurrenceResponseDto;
  }

  async function firstOccurrence(): Promise<HabitOccurrenceResponseDto> {
    const items = await today();
    const first = items[0];

    if (!first) {
      throw new Error('Expected occurrence');
    }

    return first;
  }

  async function seed(
    habitId: number,
    scheduledDate: string,
    value: HabitOccurrenceStatus,
    resolvedDate: string | null,
    skippedBy: SkipCause | null = value === HabitOccurrenceStatus.SKIPPED
      ? 'person'
      : null,
  ): Promise<HabitOccurrenceEntity> {
    const version = await dataSource
      .getRepository(HabitScheduleVersionEntity)
      .findOneByOrFail({ habitId });

    return dataSource.getRepository(HabitOccurrenceEntity).save(
      dataSource.getRepository(HabitOccurrenceEntity).create({
        habitId,
        scheduleVersionId: version.id,
        scheduledDate,
        status: value,
        resolvedDate,
        cancellationReason:
          value === HabitOccurrenceStatus.CANCELLED ? 'schedule_changed' : null,
        skippedBy,
      }),
    );
  }

  async function pendingCount(habitId: number): Promise<number> {
    return dataSource.getRepository(HabitOccurrenceEntity).count({
      where: {
        habitId,
        status: HabitOccurrenceStatus.PENDING,
      },
    });
  }

  describe('manual rescheduling', () => {
    const move = (id: number, moved: string) =>
      request(server)
        .post(`/habit-occurrences/${id}/reschedule`)
        .send({ date: moved });

    it('moves within the window without touching the schedule grid', async () => {
      await create({ schedule: interval(3) });
      const occurrence = await firstOccurrence();
      const target = relativeDate(2);

      const moved = await move(occurrence.id, target).expect(200);
      expect(moved.body).toMatchObject({
        scheduledDate: occurrence.scheduledDate,
        movedToDate: target,
      });
      expect((await planner()).items).toEqual([]);
      expect(
        await dataSource.getRepository(HabitOccurrenceEntity).count(),
      ).toBe(1);
    });

    it('rejects days outside the window and in the past', async () => {
      await create({ schedule: interval(3) });
      const occurrence = await firstOccurrence();

      await move(occurrence.id, relativeDate(3)).expect(409);
      await move(occurrence.id, relativeDate(-1)).expect(409);
      await move(occurrence.id, 'bald').expect(400);
    });

    it('reports the last movable day in the planner', async () => {
      await create({ schedule: interval(3) });
      expect((await planner()).items[0]).toMatchObject({
        moveUntil: relativeDate(2),
      });
    });

    it('refuses while a timer is open', async () => {
      await create({ schedule: interval(3) });
      const occurrence = await firstOccurrence();
      await request(server)
        .post('/timers')
        .send({
          kind: 'occurrence',
          targetId: occurrence.id,
        })
        .expect(201);

      await move(occurrence.id, relativeDate(1)).expect(409);
    });

    it('answers 404 for an unknown occurrence', async () => {
      await move(999999, relativeDate(1)).expect(404);
    });
  });

  /** Brings one habit's runs up to `at`, as opening it then would. */
  const openHabitAt = (habitId: number, at: Date) =>
    app
      .get(UserUnitOfWork)
      .run(TEST_USER, (manager) =>
        scheduling.openHabit(manager, TEST_USER, habitId, at),
      );

  async function planner(): Promise<DayPlannerResponseDto> {
    const response = await request(server)
      .get('/day-planner/today')
      .expect(200);

    return response.body as DayPlannerResponseDto;
  }

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
    await seedAuth(app);

    dataSource = app.get(DataSource);

    if (dataSource.options.database !== 'habit_tracker_test') {
      await app.close();
      throw new Error('These tests require habit_tracker_test');
    }

    server = app.getHttpServer() as Server;
    scheduling = app.get(HabitSchedulingService);
    habitService = app.get(HabitsService);
  });

  beforeEach(() => resetDatabase(dataSource, { keep: SEEDED_AUTH_TABLES }));

  afterAll(async () => {
    if (!app) {
      return;
    }

    try {
      if (dataSource?.isInitialized) await resetDatabase(dataSource);
    } finally {
      await app.close();
    }
  });

  describe('reading while a change holds the user lock', () => {
    // Room for a slow machine: a test cut off mid-way keeps the lock.
    const LOCK_TEST_MS = 20_000;

    it(
      'answers Heute from a snapshot',
      async () => {
        const habit = await create({ schedule: interval(1) });
        await request(server)
          .post('/todos')
          .send({ title: 'Einkaufen', scheduledDate: date() })
          .expect(201);
        // Today's run is stored, so nothing is left to store.
        await planner();

        const release = await holdUserLock(dataSource, TEST_USER);
        try {
          const heute = await within(planner(), 2_000);
          expect(heute.items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ type: 'todo', title: 'Einkaufen' }),
              expect.objectContaining({
                type: 'habit',
                habitId: habit.id,
                status: HabitOccurrenceStatus.PENDING,
              }),
            ]),
          );
        } finally {
          await release();
        }
      },
      LOCK_TEST_MS,
    );

    it(
      'answers the Daily list from a snapshot',
      async () => {
        const habit = await create({ schedule: interval(1) });
        const [run] = await today();

        const release = await holdUserLock(dataSource, TEST_USER);
        try {
          const list = await within(
            request(server).get('/habits').expect(200),
            2_000,
          );
          expect(list.body).toEqual([
            expect.objectContaining({
              id: habit.id,
              timerOccurrenceId: run.id,
            }),
          ]);
        } finally {
          await release();
        }
      },
      LOCK_TEST_MS,
    );
  });

  describe('habit API', () => {
    it('counts the series on the habit and on its run of today', async () => {
      const habit = await create({
        schedule: interval(1),
        startDate: relativeDate(-4),
      });
      const done = HabitOccurrenceStatus.COMPLETED;
      await seed(habit.id, relativeDate(-4), done, relativeDate(-4));
      await seed(habit.id, relativeDate(-3), done, relativeDate(-3));
      // Skipped by the scheduler once its window had closed: missed.
      await seed(
        habit.id,
        relativeDate(-2),
        HabitOccurrenceStatus.SKIPPED,
        relativeDate(-1),
        'scheduler',
      );
      await seed(habit.id, relativeDate(-1), done, relativeDate(-1));

      const streak = { current: 1, best: 2, unit: 'runs' };
      const read = await request(server).get(`/habits/${habit.id}`).expect(200);
      expect((read.body as HabitResponseDto).streak).toMatchObject(streak);
      // Today's open run breaks nothing; the list and Heute say the same.
      const list = await request(server).get('/habits').expect(200);
      const listed = (list.body as HabitResponseDto[])[0].streak;
      expect(listed).toMatchObject(streak);
      expect(listed.recentDays).toHaveLength(14);
      expect(listed.recentDays?.slice(-5).map((day) => day.state)).toEqual([
        'done',
        'done',
        'missed',
        'done',
        'open',
      ]);
      expect((await planner()).items[0]).toMatchObject({
        type: 'habit',
        status: HabitOccurrenceStatus.PENDING,
        streak,
      });
    });

    it('creates identity and initial schedule', async () => {
      const habit = await create();

      expect(habit.title).toBe('Joggen');
      expect(habit.currentSchedule?.schedule).toMatchObject({
        type: HabitScheduleType.INTERVAL,
        intervalDays: 2,
      });
      expect(habit.upcomingSchedule).toBeNull();

      expect(await dataSource.getRepository(HabitEntity).count()).toBe(1);

      expect(
        await dataSource.getRepository(HabitScheduleVersionEntity).count(),
      ).toBe(1);
    });

    it('stores a title trimmed and refuses one of only spaces', async () => {
      const habit = await create({ title: '  Joggen  ' });
      expect(habit.title).toBe('Joggen');

      const blank = await request(server)
        .post('/habits')
        .send({ title: '   ', schedule: interval() })
        .expect(400);
      expect((blank.body as { message: string[] }).message).toEqual([
        'Invalid habit title',
      ]);
      await request(server)
        .patch(`/habits/${habit.id}`)
        .send({ title: '   ' })
        .expect(400);
      const renamed = await request(server)
        .patch(`/habits/${habit.id}`)
        .send({ title: ' Laufen ' })
        .expect(200);
      expect((renamed.body as HabitResponseDto).title).toBe('Laufen');
    });

    it('keeps a future initial schedule upcoming', async () => {
      const habit = await create({ startDate: relativeDate(1) });

      expect(habit.currentSchedule).toBeNull();
      expect(habit.upcomingSchedule?.effectiveFrom).toBe(relativeDate(1));
      expect(await today()).toEqual([]);
    });

    it('creates fixed weekdays without irrelevant parameters', async () => {
      const habit = await create({
        schedule: {
          type: HabitScheduleType.FIXED_WEEKDAYS,
          weekdays: [Weekday.THURSDAY, Weekday.MONDAY],
        },
      });

      expect(habit.currentSchedule?.schedule).toMatchObject({
        type: HabitScheduleType.FIXED_WEEKDAYS,
        weekdays: [Weekday.MONDAY, Weekday.THURSDAY],
      });
    });

    it('creates weekly targets', async () => {
      const habit = await create({
        schedule: {
          type: HabitScheduleType.WEEKLY_TARGET,
          weeklyTarget: 3,
        },
      });

      expect(habit.currentSchedule?.schedule).toEqual({
        type: HabitScheduleType.WEEKLY_TARGET,
        weeklyTarget: 3,
      });
    });

    it('rejects mixed schedule parameters', async () => {
      await request(server)
        .post('/habits')
        .send({
          title: 'Invalid',
          schedule: {
            ...interval(),
            weekdays: [Weekday.MONDAY],
          },
        })
        .expect(400);
    });

    it('rejects missing and duplicate schedule parameters', async () => {
      await request(server)
        .post('/habits')
        .send({
          title: 'Invalid',
          schedule: { type: HabitScheduleType.INTERVAL },
        })
        .expect(400);

      await request(server)
        .post('/habits')
        .send({
          title: 'Invalid',
          schedule: {
            type: HabitScheduleType.FIXED_WEEKDAYS,
            weekdays: [Weekday.MONDAY, Weekday.MONDAY],
          },
        })
        .expect(400);
    });

    it('offers no timer run for a habit moved to a later day', async () => {
      const habit = await create({
        schedule: interval(7),
      });
      const { timerOccurrenceId } = (
        await request(server).get(`/habits/${habit.id}`).expect(200)
      ).body as HabitResponseDto;
      await request(server)
        .post(`/habit-occurrences/${timerOccurrenceId}/reschedule`)
        .send({ date: addDays(dayOf(new Date()), 1) })
        .expect(200);

      const moved = await request(server)
        .get(`/habits/${habit.id}`)
        .expect(200);
      expect((moved.body as HabitResponseDto).timerOccurrenceId).toBeNull();
    });

    it('reads and lists habits', async () => {
      const habit = await create();

      const single = await request(server)
        .get(`/habits/${habit.id}`)
        .expect(200);

      const list = await request(server).get('/habits').expect(200);

      const body = single.body as HabitResponseDto;
      expect(body.timerOccurrenceId).toEqual(expect.any(Number));
      expect({ ...body, timerOccurrenceId: null }).toEqual(habit);
      expect(list.body).toMatchObject([body]);
    });

    it('reconciles only the requested Habit and leaves other Habits untouched', async () => {
      const target = await create({ plannedDurationMinutes: 15 });
      const others = [
        await create({ title: 'Other A' }),
        await create({ title: 'Other B' }),
      ];
      const sweep = jest.spyOn(scheduling, 'getToday');
      const open = jest.spyOn(scheduling, 'openHabit');
      try {
        const response = await request(server)
          .get(`/habits/${target.id}`)
          .expect(200);
        const body = response.body as HabitResponseDto;
        expect(body.timerOccurrenceId).toEqual(expect.any(Number));
        expect(body.timerDurationMinutes).toBe(15);
        expect(sweep).not.toHaveBeenCalled();
        expect(open).toHaveBeenCalledTimes(1);
        expect(open.mock.calls[0]?.[1]).toBe(TEST_USER);
        expect(open.mock.calls[0]?.[2]).toBe(target.id);
        expect(await pendingCount(target.id)).toBe(1);
        for (const other of others)
          expect(await pendingCount(other.id)).toBe(0);
      } finally {
        sweep.mockRestore();
        open.mockRestore();
      }
    });

    it('reads schedule-version history without generation, reconciliation or write locks', async () => {
      const target = await create();
      const other = await create({ title: 'Other' });
      const sweep = jest.spyOn(scheduling, 'getToday');
      const open = jest.spyOn(scheduling, 'openHabit');
      const versions = jest.spyOn(scheduling, 'versionsOf');
      try {
        const response = await request(server)
          .get(`/habits/${target.id}/schedule-versions`)
          .expect(200);
        expect(response.body as unknown[]).toHaveLength(1);
        expect(sweep).not.toHaveBeenCalled();
        expect(open).not.toHaveBeenCalled();
        expect(versions).toHaveBeenCalledTimes(1);
        expect(versions.mock.calls[0]?.[1]).toBe(target.id);
        expect(await pendingCount(target.id)).toBe(0);
        expect(await pendingCount(other.id)).toBe(0);
      } finally {
        sweep.mockRestore();
        open.mockRestore();
        versions.mockRestore();
      }
    });

    it.each(['future', 'paused'] as const)(
      'does not offer a timer for a %s Habit or reconcile unrelated Habits',
      async (kind) => {
        const target = await create({
          plannedDurationMinutes: 15,
          ...(kind === 'future' ? { startDate: relativeDate(2) } : {}),
        });
        if (kind === 'paused')
          await request(server)
            .patch(`/habits/${target.id}`)
            .send({ isActive: false })
            .expect(200);
        const other = await create({ title: 'Unrelated' });
        const response = await request(server)
          .get(`/habits/${target.id}`)
          .expect(200);
        expect(response.body as HabitResponseDto).toMatchObject({
          plannedDurationMinutes: 15,
          timerOccurrenceId: null,
          timerDurationMinutes: null,
        });
        expect(await pendingCount(other.id)).toBe(0);
      },
    );

    it('checks ownership and soft-deletion before any reconciliation or version read', async () => {
      const hidden = await create();
      await request(server).delete(`/habits/${hidden.id}`).expect(204);
      const foreignUser = await dataSource.getRepository(UserEntity).save({
        email: 'scoped-reader@example.test',
        passwordHash: 'unused-test-hash',
        verifiedAt: new Date(),
      });
      const foreign = await dataSource
        .getRepository(HabitEntity)
        .save({ userId: foreignUser.id, title: 'Private', isActive: true });
      const sweep = jest.spyOn(scheduling, 'getToday');
      const versions = jest.spyOn(scheduling, 'versionsOf');
      try {
        for (const id of [hidden.id, foreign.id, 999999]) {
          await request(server).get(`/habits/${id}`).expect(404);
          await request(server)
            .get(`/habits/${id}/schedule-versions`)
            .expect(404);
        }
        expect(sweep).not.toHaveBeenCalled();
        expect(versions).not.toHaveBeenCalled();
        expect(await pendingCount(hidden.id)).toBe(0);
        expect(await pendingCount(foreign.id)).toBe(0);
      } finally {
        sweep.mockRestore();
        versions.mockRestore();
        await dataSource.getRepository(HabitEntity).delete({ id: foreign.id });
        await dataSource
          .getRepository(UserEntity)
          .delete({ id: foreignUser.id });
      }
    });

    it('updates metadata without changing the schedule', async () => {
      const habit = await create();

      const response = await request(server)
        .patch(`/habits/${habit.id}`)
        .send({ title: 'Morning run', isActive: false })
        .expect(200);

      const body = response.body as HabitResponseDto;

      expect(body.title).toBe('Morning run');
      expect(body.isActive).toBe(false);

      expect(
        await dataSource.getRepository(HabitScheduleVersionEntity).count(),
      ).toBe(1);
    });

    it('rejects empty updates and schedule fields on metadata PATCH', async () => {
      const habit = await create();

      await request(server).patch(`/habits/${habit.id}`).send({}).expect(400);

      await request(server)
        .patch(`/habits/${habit.id}`)
        .send({ intervalDays: 3 })
        .expect(400);
    });

    it('soft-deletes while retaining history', async () => {
      const habit = await create();
      await today();

      await request(server).delete(`/habits/${habit.id}`).expect(204);

      await request(server).get(`/habits/${habit.id}`).expect(404);

      expect(await today()).toEqual([]);

      expect(
        await dataSource.getRepository(HabitScheduleVersionEntity).count(),
      ).toBe(1);
    });

    it('returns validation and not-found errors for IDs', async () => {
      await request(server).get('/habits/invalid').expect(400);
      await request(server).get('/habits/2147483647').expect(404);
    });

    const todo = async (body: object): Promise<{ id: number }> =>
      (await request(server).post('/todos').send(body).expect(201)).body as {
        id: number;
      };

    it('names a campaign, inherits its reason and shows it as the chip', async () => {
      const campaign = await todo({
        title: 'Marathon',
        why: 'Gesund alt werden',
        color: 'pine',
      });
      const habit = await create({ campaignId: campaign.id });

      expect(habit.campaignId).toBe(campaign.id);
      expect(habit.campaign).toMatchObject({ id: campaign.id, color: 'pine' });
      expect(habit.inheritedWhy).toEqual({
        text: 'Gesund alt werden',
        fromId: campaign.id,
        fromTitle: 'Marathon',
      });

      const cleared = (
        await request(server)
          .patch(`/habits/${habit.id}`)
          .send({ campaignId: null })
          .expect(200)
      ).body as HabitResponseDto;
      expect(cleared.campaignId).toBeNull();
      expect(cleared.campaign).toBeNull();
      expect(cleared.inheritedWhy).toBeNull();
    });

    it('accepts only a top-level todo of the user as campaign', async () => {
      const campaign = await todo({ title: 'Buch' });
      const chapter = await todo({ title: 'Kapitel', parentId: campaign.id });

      await request(server)
        .post('/habits')
        .send({
          title: 'Schreiben',
          schedule: interval(),
          campaignId: chapter.id,
        })
        .expect(400);
      await request(server)
        .post('/habits')
        .send({
          title: 'Schreiben',
          schedule: interval(),
          campaignId: 2147483647,
        })
        .expect(400);
      const habit = await create();
      await request(server)
        .patch(`/habits/${habit.id}`)
        .send({ campaignId: chapter.id })
        .expect(400);
    });

    it('keeps notes per run, out of every list', async () => {
      await create({ schedule: interval(1) });
      const [run] = await today();
      const notes = {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '5 km' }] },
          { type: 'iframe', attrs: { src: 'https://evil.example' } },
        ],
      };

      await request(server)
        .get(`/habit-occurrences/${run.id}/notes`)
        .expect(200)
        .expect({ notes: null });
      await request(server)
        .put(`/habit-occurrences/${run.id}/notes`)
        .send({ notes })
        .expect(200)
        .expect({ notes: { type: 'doc', content: [notes.content[0]] } });
      await request(server)
        .get(`/habit-occurrences/${run.id}/notes`)
        .expect(200)
        .expect({ notes: { type: 'doc', content: [notes.content[0]] } });

      const lists = await Promise.all(
        ['/habit-occurrences/today', '/habits', '/day-planner/today'].map(
          (path) => request(server).get(path).expect(200),
        ),
      );
      for (const response of lists)
        expect(JSON.stringify(response.body)).not.toContain('5 km');

      await request(server)
        .put(`/habit-occurrences/${run.id}/notes`)
        .send({ notes: 'Text' })
        .expect(400);
      await request(server)
        .get('/habit-occurrences/2147483647/notes')
        .expect(404);
    });
  });

  describe('generation and status', () => {
    it('generates one version-linked occurrence idempotently', async () => {
      const habit = await create();
      const first = await today();

      expect(first).toHaveLength(1);
      expect(await today()).toEqual(first);
      expect(first[0]?.scheduleVersionId).toBe(habit.currentSchedule?.id);
    });

    it('serializes concurrent generation', async () => {
      const habit = await create();

      await Promise.all([today(), today(), today()]);

      expect(await pendingCount(habit.id)).toBe(1);
      expect(
        await dataSource.getRepository(HabitOccurrenceEntity).count(),
      ).toBe(1);
    });

    it('backfills interval misses without showing them today', async () => {
      const habit = await create({ startDate: relativeDate(-4) });
      const visible = await today();

      expect(visible).toHaveLength(1);
      expect(visible[0]?.scheduledDate).toBe(date());

      const rows = await dataSource.getRepository(HabitOccurrenceEntity).find({
        where: { habitId: habit.id },
        order: { scheduledDate: 'ASC' },
      });

      expect(rows.map((item) => item.status)).toEqual([
        HabitOccurrenceStatus.SKIPPED,
        HabitOccurrenceStatus.SKIPPED,
        HabitOccurrenceStatus.PENDING,
      ]);
    });

    it('keeps carry-over within the interval window', async () => {
      await create({ startDate: relativeDate(-1) });

      expect((await firstOccurrence()).scheduledDate).toBe(relativeDate(-1));
    });

    it('expires SKIP after the due day', async () => {
      const habit = await create({
        startDate: relativeDate(-1),
        schedule: {
          ...interval(),
          missedOccurrencePolicy: MissedOccurrencePolicy.SKIP,
        },
      });

      expect(await today()).toEqual([]);

      const rows = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .find({ where: { habitId: habit.id } });

      expect(rows[0]?.status).toBe(HabitOccurrenceStatus.SKIPPED);
    });

    it.each([HabitOccurrenceStatus.COMPLETED, HabitOccurrenceStatus.SKIPPED])(
      'resolves as %s and allows reopening in the active window',
      async (value) => {
        await create();
        const occurrence = await firstOccurrence();

        const resolved = await status(occurrence.id, value);

        expect(resolved.resolvedDate).toBe(date());

        const reopened = await status(
          occurrence.id,
          HabitOccurrenceStatus.PENDING,
        );

        expect(reopened.resolvedDate).toBeNull();
      },
    );

    it('keeps repeated status submissions idempotent', async () => {
      await create();
      const occurrence = await firstOccurrence();

      await status(occurrence.id, HabitOccurrenceStatus.COMPLETED);

      const before = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .findOneByOrFail({ id: occurrence.id });

      await status(occurrence.id, HabitOccurrenceStatus.COMPLETED);

      const after = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .findOneByOrFail({ id: occurrence.id });

      expect(after.updatedAt).toEqual(before.updatedAt);
    });

    it('rejects changing completed directly to skipped', async () => {
      await create();
      const occurrence = await firstOccurrence();

      await status(occurrence.id, HabitOccurrenceStatus.COMPLETED);

      await request(server)
        .patch(`/habit-occurrences/${occurrence.id}/status`)
        .send({ status: HabitOccurrenceStatus.SKIPPED })
        .expect(409);
    });

    it('stops weekly opportunities after reaching the target', async () => {
      const habit = await create({
        schedule: {
          type: HabitScheduleType.WEEKLY_TARGET,
          weeklyTarget: 1,
        },
      });

      const occurrence = await firstOccurrence();

      await status(occurrence.id, HabitOccurrenceStatus.COMPLETED);

      expect(await pendingCount(habit.id)).toBe(0);
      expect((await today())[0]?.status).toBe(HabitOccurrenceStatus.COMPLETED);
    });

    it('rejects invalid manual statuses', async () => {
      await create();
      const occurrence = await firstOccurrence();

      await request(server)
        .patch(`/habit-occurrences/${occurrence.id}/status`)
        .send({ status: HabitOccurrenceStatus.CANCELLED })
        .expect(400);
    });
  });

  describe('schedule changes', () => {
    it('switches immediately and cancels the old pending occurrence', async () => {
      const habit = await create();
      const original = await firstOccurrence();

      const changed = await change(habit.id, interval(3));

      expect(changed.currentSchedule?.schedule).toMatchObject({
        intervalDays: 3,
      });

      const old = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .findOneByOrFail({ id: original.id });

      expect(old.status).toBe(HabitOccurrenceStatus.CANCELLED);
      expect(old.cancellationReason).toBe('schedule_changed');
      expect(await pendingCount(habit.id)).toBe(1);
    });

    it('does not create another pending occurrence after completion today', async () => {
      const habit = await create();
      const original = await firstOccurrence();

      await status(original.id, HabitOccurrenceStatus.COMPLETED);

      await change(habit.id, interval(3));

      expect(await pendingCount(habit.id)).toBe(0);

      const visible = await today();

      expect(visible).toHaveLength(1);
      expect(visible[0]?.id).toBe(original.id);
    });

    it('keeps past misses skipped when changing rules', async () => {
      const habit = await create({ startDate: relativeDate(-4) });

      await change(habit.id, interval(3));

      const oldMiss = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .findOneByOrFail({
          habitId: habit.id,
          scheduledDate: relativeDate(-4),
        });

      expect(oldMiss.status).toBe(HabitOccurrenceStatus.SKIPPED);
    });

    it('keeps future changes upcoming and activates them at the boundary', async () => {
      const habit = await create();
      const original = await firstOccurrence();
      const tomorrow = relativeDate(1);

      const changed = await change(habit.id, interval(3), tomorrow);

      expect(changed.currentSchedule?.schedule).toMatchObject({
        intervalDays: 2,
      });

      expect(changed.upcomingSchedule?.effectiveFrom).toBe(tomorrow);

      const before = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .findOneByOrFail({ id: original.id });

      expect(before.status).toBe(HabitOccurrenceStatus.PENDING);

      await openHabitAt(
        habit.id,
        new Date(midnightInTimeZone(tomorrow).getTime() + 1000),
      );

      const after = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .findOneByOrFail({ id: original.id });

      expect(after.status).toBe(HabitOccurrenceStatus.CANCELLED);

      const pending = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .findOneByOrFail({
          habitId: habit.id,
          status: HabitOccurrenceStatus.PENDING,
        });

      expect(pending.scheduledDate).toBe(tomorrow);
      expect(pending.scheduleVersionId).toBe(changed.upcomingSchedule?.id);
    });

    it('uses the old expiry rule for delayed activation', async () => {
      const habit = await create();
      await today();

      const changeDate = relativeDate(3);

      await change(habit.id, interval(3), changeDate);

      await openHabitAt(
        habit.id,
        new Date(midnightInTimeZone(changeDate).getTime() + 1000),
      );

      const rows = await dataSource
        .getRepository(HabitOccurrenceEntity)
        .find({ where: { habitId: habit.id } });

      expect(rows.find((item) => item.scheduledDate === date())?.status).toBe(
        HabitOccurrenceStatus.SKIPPED,
      );

      expect(
        rows.find((item) => item.scheduledDate === relativeDate(2))?.status,
      ).toBe(HabitOccurrenceStatus.CANCELLED);
    });

    it('replaces an upcoming change', async () => {
      const habit = await create();

      const first = await change(habit.id, interval(3), relativeDate(2));

      const second = await change(habit.id, interval(4), relativeDate(4));

      expect(second.upcomingSchedule?.effectiveFrom).toBe(relativeDate(4));

      const cancelled = await dataSource
        .getRepository(HabitScheduleVersionEntity)
        .findOneByOrFail({
          id: first.upcomingSchedule?.id,
        });

      expect(cancelled.cancelledAt).toBeInstanceOf(Date);
    });

    it('handles multiple immediate changes on the same day', async () => {
      const habit = await create();
      await today();

      await change(habit.id, interval(3));
      await change(habit.id, interval(4));

      expect(await pendingCount(habit.id)).toBe(1);

      expect(
        await dataSource.getRepository(HabitScheduleVersionEntity).count(),
      ).toBe(3);
    });

    it('avoids an unnecessary version for an identical current rule', async () => {
      const habit = await create();

      await change(habit.id, interval());

      expect(
        await dataSource.getRepository(HabitScheduleVersionEntity).count(),
      ).toBe(1);
    });

    it('supports changing habit types', async () => {
      const habit = await create();

      const changed = await change(habit.id, {
        type: HabitScheduleType.FIXED_WEEKDAYS,
        weekdays: [Weekday.MONDAY, Weekday.THURSDAY],
      });

      expect(changed.currentSchedule?.schedule.type).toBe(
        HabitScheduleType.FIXED_WEEKDAYS,
      );
    });

    it('preserves weekly completions across versions', async () => {
      const week = weekRange(date());

      const habit = await create({
        startDate: week.startDate,
        schedule: interval(1),
      });

      await seed(
        habit.id,
        week.startDate,
        HabitOccurrenceStatus.COMPLETED,
        week.startDate,
      );

      await change(habit.id, {
        type: HabitScheduleType.WEEKLY_TARGET,
        weeklyTarget: 1,
      });

      expect(await pendingCount(habit.id)).toBe(0);

      expect(
        await dataSource.getRepository(HabitOccurrenceEntity).count({
          where: {
            habitId: habit.id,
            status: HabitOccurrenceStatus.COMPLETED,
          },
        }),
      ).toBe(1);
    });

    it('does not allow reopening cancelled occurrences', async () => {
      const habit = await create();
      const old = await firstOccurrence();

      await change(habit.id, interval(3));

      await request(server)
        .patch(`/habit-occurrences/${old.id}/status`)
        .send({ status: HabitOccurrenceStatus.PENDING })
        .expect(409);
    });

    it('rejects retroactive changes', async () => {
      const habit = await create();

      await request(server)
        .post(`/habits/${habit.id}/schedule-changes`)
        .send({
          effectiveFrom: relativeDate(-1),
          schedule: interval(3),
        })
        .expect(400);
    });

    it('exposes version history', async () => {
      const habit = await create();
      await change(habit.id, interval(3));

      const response = await request(server)
        .get(`/habits/${habit.id}/schedule-versions`)
        .expect(200);

      const versions = response.body as Array<{ id: number }>;

      expect(versions).toHaveLength(2);
    });

    it('rolls back creation if saving the first version fails', async () => {
      const constraint = 'CHK_test_reject_interval_13';

      await dataSource.query(`
        ALTER TABLE "habit_schedule_versions"
        ADD CONSTRAINT "${constraint}"
        CHECK ("intervalDays" IS NULL OR "intervalDays" <> 13)
      `);

      try {
        await expect(
          habitService.create('11111111-1111-4111-8111-111111111111', {
            title: 'Rollback',
            schedule: interval(13),
          }),
        ).rejects.toThrow();

        expect(await dataSource.getRepository(HabitEntity).count()).toBe(0);
      } finally {
        await dataSource.query(`
          ALTER TABLE "habit_schedule_versions"
          DROP CONSTRAINT IF EXISTS "${constraint}"
        `);
      }
    });

    it('rolls back a failed schedule change', async () => {
      const habit = await create();
      await today();

      const constraint = 'CHK_test_reject_interval_13';

      await dataSource.query(`
        ALTER TABLE "habit_schedule_versions"
        ADD CONSTRAINT "${constraint}"
        CHECK ("intervalDays" IS NULL OR "intervalDays" <> 13)
      `);

      try {
        const dto: ChangeHabitScheduleDto = {
          schedule: interval(13),
        };

        await expect(
          habitService.changeSchedule(
            '11111111-1111-4111-8111-111111111111',
            habit.id,
            dto,
          ),
        ).rejects.toThrow();

        const versions = await dataSource
          .getRepository(HabitScheduleVersionEntity)
          .find({ where: { habitId: habit.id } });

        expect(versions).toHaveLength(1);
        expect(versions[0]?.endsAt).toBeNull();
        expect(await pendingCount(habit.id)).toBe(1);
      } finally {
        await dataSource.query(`
          ALTER TABLE "habit_schedule_versions"
          DROP CONSTRAINT IF EXISTS "${constraint}"
        `);
      }
    });
  });

  describe('day planner', () => {
    it('combines due todos with habits and excludes dump/future todos', async () => {
      const repository = dataSource.getRepository(TodoEntity);

      await repository.save(
        repository.create({
          userId: TEST_USER,
          title: 'Overdue',
          completed: false,
          completedAt: null,
          scheduledDate: relativeDate(-1),
          plannedDurationMinutes: 30,
        }),
      );

      await repository.save(
        repository.create({
          userId: TEST_USER,
          title: 'Dump',
          completed: false,
          completedAt: null,
          scheduledDate: null,
          plannedDurationMinutes: null,
        }),
      );

      await repository.save(
        repository.create({
          userId: TEST_USER,
          title: 'Future',
          completed: false,
          completedAt: null,
          scheduledDate: relativeDate(1),
          plannedDurationMinutes: null,
        }),
      );

      await create();

      const result = await planner();

      expect(result.items).toHaveLength(2);
      expect(result.items.map((item) => item.title)).toEqual([
        'Overdue',
        'Joggen',
      ]);
    });

    it('keeps completed habits visible today', async () => {
      await create();
      const occurrence = await firstOccurrence();

      await status(occurrence.id, HabitOccurrenceStatus.COMPLETED);

      expect((await planner()).items).toEqual([
        expect.objectContaining({
          occurrenceId: occurrence.id,
          status: HabitOccurrenceStatus.COMPLETED,
        }),
      ]);
    });

    it('excludes historical backfilled skips', async () => {
      await create({ startDate: relativeDate(-4) });

      const result = await planner();

      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.status).toBe(HabitOccurrenceStatus.PENDING);
    });

    it('includes late completions recorded today', async () => {
      const habit = await create({ startDate: relativeDate(-1) });

      const occurrence = await seed(
        habit.id,
        relativeDate(-1),
        HabitOccurrenceStatus.COMPLETED,
        date(),
      );

      expect((await planner()).items).toEqual([
        expect.objectContaining({
          occurrenceId: occurrence.id,
          scheduledDate: relativeDate(-1),
          status: HabitOccurrenceStatus.COMPLETED,
        }),
      ]);
    });

    it('keeps a skip visible if its scheduled date is today', async () => {
      await create();
      const occurrence = await firstOccurrence();

      await status(occurrence.id, HabitOccurrenceStatus.SKIPPED);

      expect((await planner()).items[0]?.status).toBe(
        HabitOccurrenceStatus.SKIPPED,
      );
    });

    it('excludes habits completed on previous days', async () => {
      const habit = await create({ startDate: relativeDate(-1) });

      await seed(
        habit.id,
        relativeDate(-1),
        HabitOccurrenceStatus.COMPLETED,
        relativeDate(-1),
      );

      expect((await planner()).items).toEqual([]);
    });

    it('excludes cancelled occurrences', async () => {
      const habit = await create();
      await today();

      await change(habit.id, interval(3));

      const result = await planner();

      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.status).toBe(HabitOccurrenceStatus.PENDING);
    });

    it('returns an empty planner when nothing is due', async () => {
      expect(await planner()).toEqual({
        date: date(),
        items: [],
        externalEvents: [],
        workedMinutes: 0,
        questHours: {
          todayMinutes: 0,
          weekMinutes: 0,
          weeklyTargetMinutes: null,
        },
        workGoal: null,
        monthChallenge: null,
        challengeQuestion: null,
        campaignDates: [],
        campaignQuestion: null,
      });
    });
  });
});
