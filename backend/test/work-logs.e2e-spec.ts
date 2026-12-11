import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UserEntity } from '../src/auth/auth.entities';
import { Clock } from '../src/common/clock';
import { dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import { HistoryResponse } from '../src/history/history.dto';
import { TimerEntity } from '../src/timers/timer.entity';
import { WorkLogEntity } from '../src/work-logs/work-log.entity';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
  TEST_USER,
} from './auth-fixture';
import { resetDatabase } from './reset-database';
import { holdUserLock, stillPending } from './user-lock';

const OTHER_USER = '44444444-4444-4444-8444-444444444444';
type Log = { id: number; title: string; minutes: number; source: string };
type Timer = { timer: { id: string } };
type Stopwatch = {
  timer: {
    id: string;
    state: string;
    elapsedMilliseconds: number;
    runningSince: string | null;
    runningLogId: number | null;
  } | null;
};

describe('Work logs (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  const advance = (minutes: number): void => {
    now = new Date(now.getTime() + minutes * 60_000);
  };
  const iso = (minutesAgo: number): string =>
    new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  /** The Logbuch of the current day, as the calendar reads it. */
  const day = async (date = dayOf(now)) => {
    const response = await request(server)
      .get(`/history?date=${date}&view=day`)
      .expect(200);
    const { work } = (response.body as HistoryResponse).days[0];
    return { totalMinutes: work.minutes, logs: work.logs ?? [] };
  };
  const todo = async (): Promise<number> =>
    (
      (
        await request(server)
          .post('/todos')
          .send({ title: 'Schreiben', plannedDurationMinutes: 60 })
          .expect(201)
      ).body as { id: number }
    ).id;
  const start = async (id: number): Promise<string> =>
    (
      (
        await request(server)
          .post('/timers')
          .send({ kind: 'todo', targetId: id })
          .expect(201)
      ).body as Timer
    ).timer.id;
  const add = (id: number, from: number, to: number) =>
    request(server)
      .post('/work-logs')
      .send({
        kind: 'todo',
        targetId: id,
        startedAt: iso(from),
        endedAt: iso(to),
      });

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue({
        now: () => now,
        today: () => dayOf(now),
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
      email: 'work@example.test',
      passwordHash: 'x',
      verifiedAt: new Date(),
    });
  });
  beforeEach(async () => {
    now = new Date('2026-10-30T09:00:00.000Z');
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
  });
  afterAll(() => app.close());

  it('logs each running stretch of a timer, not the pauses', async () => {
    const id = await start(await todo());
    advance(10);
    await request(server).post(`/timers/${id}/pause`).send({}).expect(201);
    advance(30);
    await request(server).post(`/timers/${id}/resume`).send({}).expect(201);
    advance(5);
    await request(server).post(`/timers/${id}/stop`).send({}).expect(201);

    const result = await day();
    expect(result.logs.map((log) => log.minutes)).toEqual([10, 5]);
    expect(result.totalMinutes).toBe(15);
    expect(result.logs[0]).toMatchObject({
      title: 'Schreiben',
      source: 'timer',
    });
  });

  it('keeps counting past the planned minutes until the stopwatch is paused', async () => {
    const timer = await start(await todo());
    advance(90);
    // Reaching the target of 60 minutes ends nothing.
    await request(server).get('/timers/current').expect(200);
    expect((await day()).logs).toEqual([]);
    await request(server).post(`/timers/${timer}/pause`).send({}).expect(201);
    expect((await day()).logs.map((log) => log.minutes)).toEqual([90]);
  });

  it('adds a manual entry, corrects and deletes it', async () => {
    const created = await add(await todo(), 60, 30).expect(201);
    const log = created.body as Log;
    expect(log).toMatchObject({ minutes: 30, source: 'manual' });

    await request(server)
      .patch(`/work-logs/${log.id}`)
      .send({ startedAt: iso(50), endedAt: iso(30) })
      .expect(200);
    expect((await day()).totalMinutes).toBe(20);

    await request(server).delete(`/work-logs/${log.id}`).expect(204);
    expect((await day()).logs).toEqual([]);
  });

  it('deletes an entry in the user unit of work, after a change in progress', async () => {
    const log = (await add(await todo(), 60, 30).expect(201)).body as Log;
    const release = await holdUserLock(db, TEST_USER);
    const deleting = request(server)
      .delete(`/work-logs/${log.id}`)
      .expect(204)
      .then(() => undefined);
    try {
      expect(await stillPending(deleting, 300)).toBe(true);
      expect(
        await db.getRepository(WorkLogEntity).countBy({ id: log.id }),
      ).toBe(1);
    } finally {
      await release();
    }
    await deleting;
    expect(await db.getRepository(WorkLogEntity).countBy({ id: log.id })).toBe(
      0,
    );
  });

  it('counts overlapping entries once in the total', async () => {
    const id = await todo();
    await add(id, 60, 30).expect(201);
    await add(id, 45, 15).expect(201);
    expect(await day()).toMatchObject({ totalMinutes: 45 });
  });

  it('splits a stretch across Berlin midnight onto both days', async () => {
    now = new Date('2026-10-30T23:30:00.000Z');
    // 23:30 to 00:15 Berlin time (CET).
    await add(await todo(), 60, 15).expect(201);
    expect(await day('2026-10-30')).toMatchObject({ totalMinutes: 30 });
    const next = await day('2026-10-31');
    expect(next.totalMinutes).toBe(15);
    expect(next.logs.map((log) => log.minutes)).toEqual([45]);
  });

  it('rejects invalid ranges and foreign data', async () => {
    const id = await todo();
    await add(id, 30, 60).expect(400);
    await add(id, 30, -5).expect(400);
    await add(424242, 30, 10).expect(404);

    const foreign = await db.getRepository(WorkLogEntity).save({
      userId: OTHER_USER,
      todoId: 1,
      occurrenceId: null,
      title: 'Fremd',
      startedAt: new Date(iso(30)),
      endedAt: new Date(iso(10)),
      source: 'manual',
    });
    expect((await day()).logs).toEqual([]);
    await request(server).delete(`/work-logs/${foreign.id}`).expect(404);
    await request(server)
      .patch(`/work-logs/${foreign.id}`)
      .send({ startedAt: iso(20), endedAt: iso(10) })
      .expect(404);
  });

  describe('with the stopwatch open on the same quest', () => {
    const MIN = 60_000;
    const current = async () =>
      (
        (await request(server).get('/timers/current').expect(200))
          .body as Stopwatch
      ).timer!;
    const minutesShown = async () =>
      Math.round((await current()).elapsedMilliseconds / MIN);

    it('counts on from a corrected earlier block at once (the 4-hour case)', async () => {
      const id = await todo();
      // 4 hours of work, a break, then on again.
      let timer = await start(id);
      advance(240);
      await request(server).post(`/timers/${timer}/stop`).send({}).expect(201);
      advance(60);
      timer = await start(id);
      advance(30);
      expect(await minutesShown()).toBe(270);
      const [first] = (await day()).logs as Log[];
      // The first block really began 45 minutes earlier.
      await request(server)
        .patch(`/work-logs/${first.id}`)
        .send({ startedAt: iso(375), endedAt: iso(90) })
        .expect(200);
      expect(await minutesShown()).toBe(315);
      advance(10);
      expect(await minutesShown()).toBe(325);
      await request(server).post(`/timers/${timer}/stop`).send({}).expect(201);
      expect((await day()).totalMinutes).toBe(325);
    });

    it('follows a log added and deleted by hand', async () => {
      const id = await todo();
      await start(id);
      advance(20);
      const added = (await add(id, 80, 50).expect(201)).body as Log;
      expect(await minutesShown()).toBe(50);
      await request(server).delete(`/work-logs/${added.id}`).expect(204);
      expect(await minutesShown()).toBe(20);
    });

    it('leaves the stopwatch of another quest alone', async () => {
      await start(await todo());
      advance(20);
      await add(await todo(), 80, 50).expect(201);
      expect(await minutesShown()).toBe(20);
    });

    it('refuses to edit the log of the block running on, and moves its start instead', async () => {
      const id = await todo();
      const timer = await start(id);
      advance(10);
      await request(server).post(`/timers/${timer}/pause`).send({}).expect(201);
      await request(server)
        .post(`/timers/${timer}/resume`)
        .send({})
        .expect(201);
      const running = await current();
      expect(running.runningLogId).not.toBeNull();
      expect(running.runningSince).toBe(iso(10));
      await request(server)
        .patch(`/work-logs/${running.runningLogId}`)
        .send({ startedAt: iso(30), endedAt: iso(0) })
        .expect(409);
      await request(server)
        .delete(`/work-logs/${running.runningLogId}`)
        .expect(409);

      advance(5);
      const moved = (
        await request(server)
          .patch(`/timers/${timer}/start`)
          .send({ startedAt: iso(35) })
          .expect(200)
      ).body as Stopwatch;
      expect(moved.timer!.runningSince).toBe(iso(35));
      expect(Math.round(moved.timer!.elapsedMilliseconds / MIN)).toBe(35);
      await request(server).post(`/timers/${timer}/stop`).send({}).expect(201);
      const { logs, totalMinutes } = await day();
      expect(logs.map((log) => log.minutes)).toEqual([35]);
      expect(totalMinutes).toBe(35);
    });

    it('moves the start of a running stretch, never into the future or past its limit', async () => {
      const id = await todo();
      const timer = await start(id);
      advance(10);
      await request(server)
        .patch(`/timers/${timer}/start`)
        .send({ startedAt: iso(-1) })
        .expect(400);
      await request(server)
        .patch(`/timers/${timer}/start`)
        .send({ startedAt: iso(12 * 60) })
        .expect(400);
      await request(server)
        .patch(`/timers/${timer}/start`)
        .send({ startedAt: 'gestern' })
        .expect(400);
      const moved = (
        await request(server)
          .patch(`/timers/${timer}/start`)
          .send({ startedAt: iso(25) })
          .expect(200)
      ).body as Stopwatch;
      expect(Math.round(moved.timer!.elapsedMilliseconds / MIN)).toBe(25);
      await request(server).post(`/timers/${timer}/pause`).send({}).expect(201);
      await request(server)
        .patch(`/timers/${timer}/start`)
        .send({ startedAt: iso(40) })
        .expect(409);
      expect((await day()).logs.map((log) => log.minutes)).toEqual([25]);
    });

    it("never moves or counts another user's stopwatch or logs", async () => {
      const id = await todo();
      const timer = await start(id);
      advance(10);
      // Another user's log on the same id changes nothing here.
      await db.getRepository(WorkLogEntity).save({
        userId: OTHER_USER,
        todoId: id,
        occurrenceId: null,
        title: 'Fremd',
        startedAt: new Date(iso(120)),
        endedAt: new Date(iso(60)),
        source: 'manual',
      });
      await add(id, 40, 30).expect(201);
      expect(await minutesShown()).toBe(20);
      const moved = (
        await request(server)
          .patch(`/timers/${timer}/start`)
          .send({ startedAt: iso(100) })
          .expect(200)
      ).body as Stopwatch;
      // 100 minutes from the new start, the own log inside it counted once.
      expect(Math.round(moved.timer!.elapsedMilliseconds / MIN)).toBe(100);

      // A stopwatch that belongs to someone else cannot be moved.
      await db
        .getRepository(TimerEntity)
        .update({ id: timer }, { userId: OTHER_USER });
      await request(server)
        .patch(`/timers/${timer}/start`)
        .send({ startedAt: iso(5) })
        .expect(404);
      expect(
        (await db.getRepository(TimerEntity).findOneByOrFail({ id: timer }))
          .segmentStartedAt,
      ).toEqual(new Date(iso(100)));
    });
  });
});
