import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Clock } from '../src/common/clock';
import { atWallClockMinutes, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type {
  NudgeSettingsResponse,
  NudgeStateResponse,
} from '../src/nudges/nudge.dto';
import type { TodoResponseDto } from '../src/todos/dto/todo-response.dto';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

describe('Nudges against procrastination (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  /** `minutes` after midnight, Berlin time, on `day`. */
  const setTime = (day: string, minutes: number) => {
    now = atWallClockMinutes(day, minutes);
  };
  const MONDAY = '2026-11-23';

  const state = async () =>
    (await request(server).get('/nudges/state').expect(200))
      .body as NudgeStateResponse;
  const settings = async () =>
    (await request(server).get('/nudge-settings').expect(200))
      .body as NudgeSettingsResponse;
  const save = (body: object) =>
    request(server).put('/nudge-settings').send(body);
  const quest = async (title: string) =>
    (
      await request(server)
        .post('/todos')
        .send({ title, scheduledDate: dayOf(now) })
        .expect(201)
    ).body as TodoResponseDto;
  const workHours = [
    { weekday: 'friday', from: '13:00', to: '16:00' },
    { weekday: 'monday', from: '09:00', to: '17:00' },
  ];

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
    setTime(MONDAY, 10 * 60);
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
  });
  afterAll(async () => {
    await app.close();
  });

  it('has no work hours and no nudges until they are set', async () => {
    expect(await settings()).toEqual({
      workHours: [],
      nudgeHours: null,
      enabled: true,
      firstNudgeShown: false,
      workStartReminder: true,
    });
    expect(await state()).toMatchObject({
      active: false,
      withinWorkHours: false,
      dayOff: false,
      workedMinutes: 0,
      stopwatchRunning: false,
      openTimerId: null,
      focus: null,
      firstNudgeShown: false,
    });
  });

  it('stores work hours Monday first and switches nudges on', async () => {
    const saved = (await save({ workHours }).expect(200))
      .body as NudgeSettingsResponse;
    expect(saved.workHours.map((range) => range.weekday)).toEqual([
      'monday',
      'friday',
    ]);
    expect(await state()).toMatchObject({
      active: true,
      withinWorkHours: true,
    });
    setTime(MONDAY, 17 * 60);
    expect((await state()).withinWorkHours).toBe(false);
    setTime('2026-11-24', 10 * 60);
    expect((await state()).withinWorkHours).toBe(false);

    await save({ enabled: false }).expect(200);
    expect(await settings()).toMatchObject({
      enabled: false,
      workHours: saved.workHours,
    });
    expect((await state()).active).toBe(false);
  });

  it('refuses two ranges on a day, an end before the start and bad times', async () => {
    await save({ workHours: [workHours[1], workHours[1]] }).expect(400);
    await save({
      workHours: [{ weekday: 'monday', from: '17:00', to: '09:00' }],
    }).expect(400);
    await save({
      workHours: [{ weekday: 'monday', from: '9 Uhr', to: '17:00' }],
    }).expect(400);
    await save({
      workHours: [{ weekday: 'someday', from: '09:00', to: '17:00' }],
    }).expect(400);
    expect((await settings()).workHours).toEqual([]);
  });

  it('counts logged time and the running stopwatch, and names the focus card', async () => {
    const first = await quest('Steuer sortieren');
    const second = await quest('Bericht schreiben');
    expect((await state()).focus).toEqual({
      kind: 'todo',
      id: first.id,
      title: 'Steuer sortieren',
    });

    // 30 minutes logged on the second quest this morning.
    await request(server)
      .post('/work-logs')
      .send({
        kind: 'todo',
        targetId: second.id,
        startedAt: atWallClockMinutes(MONDAY, 8 * 60).toISOString(),
        endedAt: atWallClockMinutes(MONDAY, 8 * 60 + 30).toISOString(),
      })
      .expect(201);
    expect((await state()).workedMinutes).toBe(30);

    const { timer } = (
      await request(server)
        .post('/timers')
        .send({ kind: 'todo', targetId: second.id, targetMinutes: 5 })
        .expect(201)
    ).body as { timer: { id: string } };
    setTime(MONDAY, 10 * 60 + 20);
    expect(await state()).toMatchObject({
      workedMinutes: 50,
      stopwatchRunning: true,
      openTimerId: timer.id,
      // What the stopwatch is on is the focus while it is open.
      focus: { kind: 'todo', id: second.id, title: 'Bericht schreiben' },
    });

    await request(server).post(`/timers/${timer.id}/pause`).expect(201);
    expect(await state()).toMatchObject({
      workedMinutes: 50,
      stopwatchRunning: false,
      openTimerId: timer.id,
    });
  });

  it('takes Heute frei for today only', async () => {
    const answer = (await request(server).post('/nudges/day-off').expect(200))
      .body as NudgeStateResponse;
    expect(answer.dayOff).toBe(true);
    await request(server).post('/nudges/day-off').expect(200);
    expect((await state()).dayOff).toBe(true);
    setTime('2026-11-24', 9 * 60);
    expect((await state()).dayOff).toBe(false);
  });

  it('marks the first nudge shown, and switches off from it', async () => {
    await save({ workHours }).expect(200);
    const shown = (
      await request(server).post('/nudges/first-shown').expect(200)
    ).body as NudgeStateResponse;
    expect(shown).toMatchObject({ firstNudgeShown: true, active: true });

    const off = (await request(server).post('/nudges/off').expect(200))
      .body as NudgeStateResponse;
    expect(off.active).toBe(false);
    expect(await settings()).toMatchObject({
      enabled: false,
      firstNudgeShown: true,
    });
    expect((await settings()).workHours).toHaveLength(2);
  });

  it('nudges within their own hours once set, and follows the Arbeitszeit again on null', async () => {
    await save({ workHours }).expect(200);
    await save({
      nudgeHours: [{ weekday: 'monday', from: '11:00', to: '12:00' }],
    }).expect(200);
    expect(await settings()).toMatchObject({
      workHours: [
        { weekday: 'monday', from: '09:00', to: '17:00' },
        { weekday: 'friday', from: '13:00', to: '16:00' },
      ],
      nudgeHours: [{ weekday: 'monday', from: '11:00', to: '12:00' }],
    });
    setTime(MONDAY, 10 * 60);
    expect(await state()).toMatchObject({
      active: true,
      withinWorkHours: false,
    });
    setTime(MONDAY, 11 * 60 + 30);
    expect((await state()).withinWorkHours).toBe(true);

    await save({ nudgeHours: [] }).expect(200);
    expect((await state()).active).toBe(false);

    await save({ nudgeHours: null }).expect(200);
    setTime(MONDAY, 10 * 60);
    expect(await state()).toMatchObject({
      active: true,
      withinWorkHours: true,
    });
  });

  it('refuses own hours that end before they begin', async () => {
    await save({
      nudgeHours: [{ weekday: 'monday', from: '12:00', to: '11:00' }],
    }).expect(400);
  });
});
