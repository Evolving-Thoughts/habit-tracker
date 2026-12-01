import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import type { AbsenceResponse } from '../src/absences/absence.dto';
import { AppModule } from '../src/app.module';
import { Clock } from '../src/common/clock';
import { atWallClockMinutes, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type { DayPlannerResponseDto } from '../src/day-planner/dto/day-planner-response.dto';
import type { HabitOccurrenceResponseDto } from '../src/habit-occurrences/dto/habit-occurrence-response.dto';
import type { HabitResponseDto } from '../src/habits/dto/habit-response.dto';
import { HabitProgressChangeEntity } from '../src/habits/entities/habit-progress-change.entity';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

describe('Dranbleiben: difficulties, held series and Auszeit (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  /** 10:00 Berlin time on `day`. */
  const setDay = (day: string) => {
    now = atWallClockMinutes(day, 10 * 60);
  };

  const daily = async (body: object = {}) =>
    (
      await request(server)
        .post('/habits')
        .send({
          title: 'Lesen',
          schedule: {
            type: 'interval',
            intervalDays: 1,
            missedOccurrencePolicy: 'skip',
          },
          ...body,
        })
        .expect(201)
    ).body as HabitResponseDto;
  const patch = async (id: number, body: object, status = 200) =>
    (await request(server).patch(`/habits/${id}`).send(body).expect(status))
      .body as HabitResponseDto & { message: string };
  const decide = async (id: number, decision: string, status = 200) =>
    (
      await request(server)
        .post(`/habits/${id}/held-series`)
        .send({ decision })
        .expect(status)
    ).body as HabitResponseDto & { message: string };
  const habit = async (id: number) =>
    (await request(server).get(`/habits/${id}`).expect(200))
      .body as HabitResponseDto;
  /** Completes the Daily's run of today. */
  const doToday = async (habitId: number) => {
    const runs = (await request(server).get('/habit-occurrences/today'))
      .body as HabitOccurrenceResponseDto[];
    const run = runs.find((item) => item.habitId === habitId)!;
    await request(server)
      .patch(`/habit-occurrences/${run.id}/status`)
      .send({ status: 'completed' })
      .expect(200);
  };
  const absence = (body: object, status = 201) =>
    request(server).post('/absences').send(body).expect(status);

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
  });
  beforeEach(async () => {
    // Monday, 9 November 2026.
    setDay('2026-11-09');
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
  });
  afterAll(async () => {
    await resetDatabase(db);
    await app.close();
  });

  it('takes mode and difficulty on create and keeps every change', async () => {
    // One run now, the next in 30 days: nothing to miss in between.
    const created = await daily({
      progressMode: 'streak',
      difficulty: 'relaxed',
      schedule: {
        type: 'interval',
        intervalDays: 30,
        missedOccurrencePolicy: 'skip',
      },
    });
    await doToday(created.id);
    expect(created).toMatchObject({
      progressMode: 'streak',
      difficulty: 'relaxed',
      progressHistory: [
        { mode: 'streak', difficulty: 'relaxed', reason: 'chosen' },
      ],
      streak: {
        mode: 'streak',
        difficulty: 'relaxed',
        unit: 'weeks',
        held: null,
      },
    });
    expect((await daily({ title: 'Joggen' })).difficulty).toBe('adventure');
    await request(server)
      .post('/habits')
      .send({
        title: 'X',
        schedule: { type: 'interval', intervalDays: 1 },
        progressMode: 'loud',
      })
      .expect(400);

    // Entspannt → Abenteuer only after 14 days without a missed unit.
    expect(
      (await patch(created.id, { difficulty: 'adventure' }, 409)).message,
    ).toContain('14 Tagen');
    expect(created.streak.raiseFrom).toBe('2026-11-23');
    setDay('2026-11-23');
    const raised = await patch(created.id, { difficulty: 'adventure' });
    expect(raised.difficulty).toBe('adventure');

    // Hardcore only as a new series; down always; the mode always.
    await patch(created.id, { difficulty: 'hardcore' }, 409);
    await patch(created.id, { newSeries: true }, 400);
    const hardcore = await patch(created.id, {
      difficulty: 'hardcore',
      newSeries: true,
    });
    expect(hardcore.streak).toMatchObject({
      difficulty: 'hardcore',
      current: 0,
    });
    await patch(created.id, { difficulty: 'relaxed' });
    const level = await patch(created.id, { progressMode: 'level' });
    expect(level.streak).toMatchObject({
      mode: 'level',
      current: 0,
      best: 0,
      level: expect.any(Number) as number,
    });
    expect(
      (await request(server).get('/habits').expect(200))
        .body as HabitResponseDto[],
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: created.id,
          progressHistory: [
            expect.objectContaining({
              difficulty: 'relaxed',
              reason: 'chosen',
            }),
            expect.objectContaining({
              difficulty: 'adventure',
              reason: 'chosen',
            }),
            expect.objectContaining({
              difficulty: 'hardcore',
              reason: 'new_hardcore_series',
            }),
            expect.objectContaining({
              difficulty: 'relaxed',
              reason: 'chosen',
            }),
            expect.objectContaining({ mode: 'level', reason: 'chosen' }),
          ],
        }),
      ]),
    );
  });

  it('holds a series a missed run would end until the person decides', async () => {
    const reading = await daily({ difficulty: 'hardcore' });
    await doToday(reading.id);
    setDay('2026-11-10');
    await doToday(reading.id);
    // The run of the 11th is missed.
    setDay('2026-11-12');
    expect((await habit(reading.id)).streak).toMatchObject({
      current: 2,
      held: {
        since: '2026-11-11',
        from: 'hardcore',
        keepDifficulty: 'relaxed',
      },
    });
    const today = (await request(server).get('/day-planner/today').expect(200))
      .body as DayPlannerResponseDto;
    expect(today.items[0]).toMatchObject({
      type: 'habit',
      streak: { held: { since: '2026-11-11' } },
    });

    await patch(reading.id, { difficulty: 'adventure' }, 409);
    await decide(reading.id, 'level', 409);
    const kept = await decide(reading.id, 'keep');
    expect(kept).toMatchObject({
      difficulty: 'relaxed',
      streak: { difficulty: 'relaxed', current: 1, unit: 'weeks', held: null },
    });
    expect(kept.progressHistory.at(-1)).toMatchObject({
      difficulty: 'relaxed',
      reason: 'kept_by_easier',
    });
    await decide(reading.id, 'end', 409);
  });

  it('keeps a pause neutral: neither the run open then nor the paused days end a series', async () => {
    const reading = await daily({ difficulty: 'hardcore' });
    await doToday(reading.id);
    setDay('2026-11-10');
    await doToday(reading.id);
    // Paused on the 11th while its run of that day is still open.
    setDay('2026-11-11');
    const paused = await patch(reading.id, { isActive: false });
    expect(paused.isActive).toBe(false);
    setDay('2026-11-13');
    expect((await habit(reading.id)).streak).toMatchObject({
      current: 2,
      held: null,
    });
    setDay('2026-11-14');
    await patch(reading.id, { isActive: true });
    await doToday(reading.id);
    expect((await habit(reading.id)).streak).toMatchObject({
      current: 3,
      best: 3,
      held: null,
    });
  });

  it('starts anew after the break when the held series ends', async () => {
    const reading = await daily({ difficulty: 'hardcore' });
    await doToday(reading.id);
    setDay('2026-11-11');
    await doToday(reading.id);
    const ended = await decide(reading.id, 'end');
    expect(ended.streak).toMatchObject({
      difficulty: 'hardcore',
      current: 1,
      best: 1,
      held: null,
    });
  });

  it('keeps an Auszeit neutral and checks its days', async () => {
    const reading = await daily();
    const hardcore = await daily({
      title: 'Meditieren',
      difficulty: 'hardcore',
    });
    await doToday(reading.id);
    setDay('2026-11-10');

    // From today on, Hardcore Dailies only from tomorrow.
    await absence(
      { from: '2026-11-10', to: '2026-11-10', habitIds: [hardcore.id] },
      409,
    );
    await absence({ from: '2026-11-02', to: '2026-11-10' }, 409);
    await absence({ from: '2026-11-11', to: '2026-11-10' }, 400);
    const away = (await absence({ from: '2026-11-10', to: '2026-11-12' }))
      .body as AbsenceResponse;
    // By default all active Dailies but the ones on Hardcore.
    expect(away).toEqual({
      id: expect.any(Number) as number,
      from: '2026-11-10',
      to: '2026-11-12',
      habitIds: [reading.id],
    });

    // Back early: it ends yesterday.
    setDay('2026-11-12');
    const ended = (
      await request(server)
        .patch(`/absences/${away.id}`)
        .send({ to: '2026-11-11' })
        .expect(200)
    ).body as AbsenceResponse;
    expect(ended.to).toBe('2026-11-11');
    await doToday(reading.id);
    // The runs of the 10th and 11th were missed inside the Auszeit: neutral.
    expect((await habit(reading.id)).streak).toMatchObject({
      current: 2,
      held: null,
    });
    expect((await request(server).get('/absences').expect(200)).body).toEqual([
      ended,
    ]);

    // Deleted only while it lies within the last 7 days.
    setDay('2026-11-18');
    await request(server).delete(`/absences/${away.id}`).expect(409);
    setDay('2026-11-17');
    await request(server).delete(`/absences/${away.id}`).expect(204);
    expect(await db.getRepository(HabitProgressChangeEntity).count()).toBe(2);
  });
});
