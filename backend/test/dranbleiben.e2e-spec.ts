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

describe('Dranbleiben: levels, held series and Auszeit (e2e)', () => {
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

  it('takes mode and level on create and keeps every change', async () => {
    // One run now, the next in 30 days: nothing to miss in between.
    const created = await daily({
      progressMode: 'streak',
      streakLevel: 'easy',
      schedule: {
        type: 'interval',
        intervalDays: 30,
        missedOccurrencePolicy: 'skip',
      },
    });
    await doToday(created.id);
    expect(created).toMatchObject({
      progressMode: 'streak',
      streakLevel: 'easy',
      progressHistory: [{ mode: 'streak', level: 'easy', reason: 'chosen' }],
      streak: { mode: 'streak', level: 'easy', unit: 'weeks', held: null },
    });
    expect((await daily({ title: 'Joggen' })).streakLevel).toBe('normal');
    await request(server)
      .post('/habits')
      .send({
        title: 'X',
        schedule: { type: 'interval', intervalDays: 1 },
        progressMode: 'loud',
      })
      .expect(400);

    // Locker → Normal only after 14 days without a missed unit.
    expect(
      (await patch(created.id, { streakLevel: 'normal' }, 409)).message,
    ).toContain('14 Tagen');
    expect(created.streak.raiseFrom).toBe('2026-11-23');
    setDay('2026-11-23');
    const raised = await patch(created.id, { streakLevel: 'normal' });
    expect(raised.streakLevel).toBe('normal');

    // Streng only as a new series; down always; the mode always.
    await patch(created.id, { streakLevel: 'strict' }, 409);
    await patch(created.id, { newSeries: true }, 400);
    const strict = await patch(created.id, {
      streakLevel: 'strict',
      newSeries: true,
    });
    expect(strict.streak).toMatchObject({ level: 'strict', current: 0 });
    await patch(created.id, { streakLevel: 'easy' });
    const strength = await patch(created.id, { progressMode: 'strength' });
    expect(strength.streak).toMatchObject({
      mode: 'strength',
      current: 0,
      best: 0,
      strength: expect.any(Number) as number,
    });
    expect(
      (await request(server).get('/habits').expect(200))
        .body as HabitResponseDto[],
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: created.id,
          progressHistory: [
            expect.objectContaining({ level: 'easy', reason: 'chosen' }),
            expect.objectContaining({ level: 'normal', reason: 'chosen' }),
            expect.objectContaining({
              level: 'strict',
              reason: 'new_strict_series',
            }),
            expect.objectContaining({ level: 'easy', reason: 'chosen' }),
            expect.objectContaining({ mode: 'strength', reason: 'chosen' }),
          ],
        }),
      ]),
    );
  });

  it('holds a series a missed run would end until the person decides', async () => {
    const reading = await daily({ streakLevel: 'strict' });
    await doToday(reading.id);
    setDay('2026-11-10');
    await doToday(reading.id);
    // The run of the 11th is missed.
    setDay('2026-11-12');
    expect((await habit(reading.id)).streak).toMatchObject({
      current: 2,
      held: { since: '2026-11-11', from: 'strict', keepLevel: 'easy' },
    });
    const today = (await request(server).get('/day-planner/today').expect(200))
      .body as DayPlannerResponseDto;
    expect(today.items[0]).toMatchObject({
      type: 'habit',
      streak: { held: { since: '2026-11-11' } },
    });

    await patch(reading.id, { streakLevel: 'normal' }, 409);
    await decide(reading.id, 'strength', 409);
    const kept = await decide(reading.id, 'keep');
    expect(kept).toMatchObject({
      streakLevel: 'easy',
      streak: { level: 'easy', current: 1, unit: 'weeks', held: null },
    });
    expect(kept.progressHistory.at(-1)).toMatchObject({
      level: 'easy',
      reason: 'kept_by_easier',
    });
    await decide(reading.id, 'end', 409);
  });

  it('starts anew after the break when the held series ends', async () => {
    const reading = await daily({ streakLevel: 'strict' });
    await doToday(reading.id);
    setDay('2026-11-11');
    await doToday(reading.id);
    const ended = await decide(reading.id, 'end');
    expect(ended.streak).toMatchObject({
      level: 'strict',
      current: 1,
      best: 1,
      held: null,
    });
  });

  it('keeps an Auszeit neutral and checks its days', async () => {
    const reading = await daily();
    const strict = await daily({ title: 'Meditieren', streakLevel: 'strict' });
    await doToday(reading.id);
    setDay('2026-11-10');

    // From today on, Streng Dailies only from tomorrow.
    await absence(
      { from: '2026-11-10', to: '2026-11-10', habitIds: [strict.id] },
      409,
    );
    await absence({ from: '2026-11-02', to: '2026-11-10' }, 409);
    await absence({ from: '2026-11-11', to: '2026-11-10' }, 400);
    const away = (await absence({ from: '2026-11-10', to: '2026-11-12' }))
      .body as AbsenceResponse;
    // By default all active Dailies but the ones on Streng.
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
