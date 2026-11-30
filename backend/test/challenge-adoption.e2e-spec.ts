import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UserEntity } from '../src/auth/auth.entities';
import { Clock } from '../src/common/clock';
import { atWallClockMinutes, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type { DayPlannerResponseDto } from '../src/day-planner/dto/day-planner-response.dto';
import type { HabitResponseDto } from '../src/habits/dto/habit-response.dto';
import { HabitEntity } from '../src/habits/entities/habit.entity';
import type {
  MonthChallengeResponse,
  MonthChallengesResponse,
} from '../src/month-challenges/month-challenge.dto';
import { MonthChallengeEntity } from '../src/month-challenges/month-challenge.entity';
import type { SearchResponse } from '../src/search/search.dto';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

const OTHER_USER = '78787878-7878-4787-8787-787878787878';

const EVERY_DAY = {
  type: 'interval',
  intervalDays: 1,
  missedOccurrencePolicy: 'skip',
};

describe('Monats-Challenge übernehmen (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  const setNow = (day: string, minutes = 10 * 60) => {
    now = atWallClockMinutes(day, minutes);
  };

  const start = async (body: object) =>
    (await request(server).post('/month-challenges').send(body).expect(201))
      .body as MonthChallengeResponse;
  const overview = async () =>
    (await request(server).get('/month-challenges').expect(200))
      .body as MonthChallengesResponse;
  const habits = async () =>
    (await request(server).get('/habits').expect(200))
      .body as HabitResponseDto[];
  const heute = async () =>
    (await request(server).get('/day-planner/today').expect(200))
      .body as DayPlannerResponseDto;
  const adopt = (id: number, adoption: string, status = 200) =>
    request(server)
      .post(`/month-challenges/${id}/adoption`)
      .send({ adoption })
      .expect(status);
  const runsOf = (today: DayPlannerResponseDto, habitId: number) =>
    today.items.filter(
      (item) => item.type === 'habit' && item.habitId === habitId,
    );

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue({
        now: () => new Date(now),
        today: () => dayOf(new Date(now)),
      })
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    await seedAuth(app);
    server = app.getHttpServer() as Server;
    db = app.get(DataSource);
    await db.getRepository(UserEntity).save({
      id: OTHER_USER,
      email: 'adoption-other@example.test',
      passwordHash: 'x',
      verifiedAt: new Date(),
    });
  });
  beforeEach(async () => {
    // Monday, 23 November 2026.
    setNow('2026-11-23');
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
  });
  afterAll(async () => {
    await resetDatabase(db);
    await app.close();
  });

  it('creates a Daily with next month’s challenge, starting on the 1st, shown once', async () => {
    const december = await start({
      newHabit: { title: 'Sport', schedule: EVERY_DAY },
      month: '2026-12',
    });
    expect(december).toMatchObject({
      status: 'upcoming',
      startDate: '2026-12-01',
      title: 'Sport',
      createdHabit: true,
      adoption: null,
      needsAnswer: false,
    });
    const habit = (
      await request(server).get(`/habits/${december.habitId}`).expect(200)
    ).body as HabitResponseDto;
    expect(habit.currentSchedule).toBeNull();
    expect(habit.upcomingSchedule?.effectiveFrom).toBe('2026-12-01');
    expect(habit.inChallenge).toEqual({
      id: december.id,
      month: '2026-12',
      needsAnswer: false,
    });
    expect(
      (await habits()).map(({ id, inChallenge }) => [id, inChallenge]),
    ).toEqual([
      [habit.id, { id: december.id, month: '2026-12', needsAnswer: false }],
    ]);
    // Nothing on Heute before December.
    expect(runsOf(await heute(), habit.id)).toEqual([]);

    // The Daily goes back with a refused challenge: one transaction.
    await request(server)
      .post('/month-challenges')
      .send({
        newHabit: { title: 'Lesen', schedule: EVERY_DAY },
        month: '2026-12',
      })
      .expect(409);
    expect((await habits()).map(({ title }) => title)).toEqual(['Sport']);

    // This month's starts today, as before.
    const november = await start({
      newHabit: { title: 'Lesen', schedule: EVERY_DAY },
      month: '2026-11',
    });
    expect(november).toMatchObject({
      status: 'running',
      startDate: '2026-11-23',
      createdHabit: true,
      todayRun: 'open',
    });
  });

  it('wants exactly one Daily: an existing one or a new one', async () => {
    const own = (
      await request(server)
        .post('/habits')
        .send({ title: 'Lesen', schedule: EVERY_DAY })
        .expect(201)
    ).body as HabitResponseDto;
    await request(server)
      .post('/month-challenges')
      .send({ month: '2026-11' })
      .expect(400);
    await request(server)
      .post('/month-challenges')
      .send({
        habitId: own.id,
        newHabit: { title: 'Sport', schedule: EVERY_DAY },
        month: '2026-11',
      })
      .expect(400);
    await request(server)
      .post('/month-challenges')
      .send({ newHabit: { title: '', schedule: EVERY_DAY }, month: '2026-11' })
      .expect(400);
    const onOwn = await start({ habitId: own.id, month: '2026-11' });
    expect(onOwn.createdHabit).toBe(false);
  });

  it('asks after the month, retires or keeps the Daily, and switches back', async () => {
    setNow('2026-11-12');
    const november = await start({
      newHabit: { title: 'Sport', schedule: EVERY_DAY },
      month: '2026-11',
    });
    const habitId = november.habitId!;
    await request(server)
      .patch(`/habit-occurrences/${november.todayOccurrenceId}/status`)
      .send({ status: 'completed' })
      .expect(200);
    // While it runs: no question, no answer.
    expect((await heute()).challengeQuestion).toBeNull();
    await adopt(november.id, 'kept', 409);

    setNow('2026-12-01');
    const question = { id: november.id, title: 'Sport', month: '2026-11' };
    expect((await heute()).challengeQuestion).toEqual({
      ...question,
      done: 1,
      due: 19,
      percent: 5,
    });
    expect((await overview()).past).toEqual([
      expect.objectContaining({
        id: november.id,
        createdHabit: true,
        adoption: null,
        needsAnswer: true,
      }),
    ]);
    expect((await habits())[0].inChallenge).toEqual({
      id: november.id,
      month: '2026-11',
      needsAnswer: true,
    });
    await adopt(november.id, 'maybe', 400);

    // Nicht übernehmen: paused and gone from the lists; its result stays.
    const retired = (await adopt(november.id, 'retired'))
      .body as MonthChallengeResponse;
    expect(retired).toMatchObject({
      adoption: 'retired',
      needsAnswer: false,
      done: 1,
      total: 19,
      habitId,
    });
    expect(await habits()).toEqual([]);
    const afterRetire = await heute();
    expect(afterRetire.challengeQuestion).toBeNull();
    expect(runsOf(afterRetire, habitId)).toEqual([]);
    const search = (await request(server).get('/search?q=Sport').expect(200))
      .body as SearchResponse;
    expect(search.titles.filter((hit) => hit.kind === 'daily')).toEqual([]);
    const stored = await db
      .getRepository(HabitEntity)
      .findOneByOrFail({ id: habitId });
    expect(stored.isActive).toBe(false);
    expect(stored.retiredAt).toEqual(now);
    await request(server)
      .patch(`/habits/${habitId}`)
      .send({ isActive: true })
      .expect(409);

    // Doch als Daily behalten: back from today, the same Daily.
    const kept = (await adopt(november.id, 'kept'))
      .body as MonthChallengeResponse;
    expect(kept).toMatchObject({ adoption: 'kept', needsAnswer: false });
    const listed = await habits();
    expect(listed).toEqual([
      expect.objectContaining({
        id: habitId,
        isActive: true,
        inChallenge: null,
      }),
    ]);
    expect(runsOf(await heute(), habitId)).toEqual([
      expect.objectContaining({
        status: 'pending',
        scheduledDate: '2026-12-01',
      }),
    ]);
    expect(
      await db.getRepository(HabitEntity).findOneByOrFail({ id: habitId }),
    ).toMatchObject({ isActive: true, retiredAt: null });

    // Kept stays kept; the same answer again is fine.
    await adopt(november.id, 'kept');
    await adopt(november.id, 'retired', 409);
  });

  it('keeps the Daily at once and asks nothing for a Daily of its own', async () => {
    setNow('2026-11-12');
    const own = (
      await request(server)
        .post('/habits')
        .send({ title: 'Lesen', schedule: EVERY_DAY })
        .expect(201)
    ).body as HabitResponseDto;
    const onOwn = await start({ habitId: own.id, month: '2026-11' });
    expect((await habits())[0].inChallenge).toMatchObject({ id: onOwn.id });
    const ended = (
      await request(server)
        .post(`/month-challenges/${onOwn.id}/end`)
        .expect(200)
    ).body as MonthChallengeResponse;
    expect(ended).toMatchObject({ createdHabit: false, needsAnswer: false });
    // Ended: back in its group, no question.
    expect((await habits())[0].inChallenge).toBeNull();
    expect((await heute()).challengeQuestion).toBeNull();
    await adopt(onOwn.id, 'kept', 400);

    setNow('2026-12-01');
    const december = await start({
      newHabit: { title: 'Sport', schedule: EVERY_DAY },
      month: '2026-12',
    });
    setNow('2027-01-02');
    expect((await heute()).challengeQuestion).toMatchObject({
      id: december.id,
      month: '2026-12',
    });
    const kept = (await adopt(december.id, 'kept'))
      .body as MonthChallengeResponse;
    expect(kept.adoption).toBe('kept');
    expect((await heute()).challengeQuestion).toBeNull();
    expect(
      (await habits()).find((habit) => habit.id === december.habitId),
    ).toMatchObject({ isActive: true, inChallenge: null });
  });

  it("does not answer for others' challenges", async () => {
    const foreign = await db.getRepository(MonthChallengeEntity).save({
      userId: OTHER_USER,
      habitId: null,
      month: '2026-10-01',
      startDate: '2026-10-01',
      title: 'Fremd',
      reminderMinutes: null,
      remindedOn: null,
      doneCount: 0,
      dueCount: 0,
      endedAt: null,
      createdHabit: true,
      adoption: null,
    });
    await adopt(foreign.id, 'kept', 404);
  });
});
