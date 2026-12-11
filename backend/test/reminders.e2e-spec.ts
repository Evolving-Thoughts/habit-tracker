import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Clock } from '../src/common/clock';
import { atWallClockMinutes, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type { ReminderScheduleResponse } from '../src/reminders/reminder.dto';
import type { TodoResponseDto } from '../src/todos/dto/todo-response.dto';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

describe('The phone’s reminders (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  const MONDAY = '2026-11-23';
  const setTime = (minutes: number, day = MONDAY) => {
    now = atWallClockMinutes(day, minutes);
  };
  const at = (minutes: number) =>
    atWallClockMinutes(MONDAY, minutes).toISOString();

  const schedule = async () =>
    (await request(server).get('/reminders/schedule').expect(200))
      .body as ReminderScheduleResponse;
  const kinds = async () => (await schedule()).reminders.map((r) => r.kind);
  const quest = async (title: string) =>
    (
      await request(server)
        .post('/todos')
        .send({ title, scheduledDate: dayOf(now) })
        .expect(201)
    ).body as TodoResponseDto;
  const workHours = (from = '09:00', to = '17:00') =>
    request(server)
      .put('/nudge-settings')
      .send({ workHours: [{ weekday: 'monday', from, to }] })
      .expect(200);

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
    setTime(7 * 60);
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
  });
  afterAll(async () => {
    await app.close();
  });

  it('plans the evening reminder of Das Beste by default, and nothing else', async () => {
    expect((await schedule()).reminders).toEqual([
      {
        key: `day-best:${MONDAY}`,
        kind: 'day-best',
        dueAt: at(21 * 60),
        expiresAt: at(22 * 60),
        title: 'Was war heute das Beste?',
        body: 'Eine Zeile reicht.',
        open: `/das-beste?tag=${MONDAY}`,
      },
    ]);
  });

  it('plans the work start 15 minutes in, naming the focus card, until something is measured', async () => {
    await workHours();
    const first = await quest('Steuer sortieren');
    const work = async () =>
      (await schedule()).reminders.find((r) => r.kind === 'work-start');
    expect(await work()).toMatchObject({
      key: `work-start:${MONDAY}`,
      dueAt: at(9 * 60 + 15),
      expiresAt: at(10 * 60 + 15),
      body: 'Oder magst du mit „Steuer sortieren“ anfangen?',
      open: '/fokus',
    });

    setTime(9 * 60 + 5);
    await request(server)
      .post('/timers')
      .send({ kind: 'todo', targetId: first.id })
      .expect(201);
    expect(await work()).toBeUndefined();
  });

  it('is quiet about the work start on Heute frei and when switched off', async () => {
    await workHours();
    await request(server).post('/nudges/day-off').expect(200);
    expect(await kinds()).not.toContain('work-start');

    setTime(7 * 60, '2026-11-30');
    await request(server)
      .put('/nudge-settings')
      .send({
        workHours: [{ weekday: 'monday', from: '09:00', to: '17:00' }],
        workStartReminder: false,
      })
      .expect(200);
    expect(await kinds()).not.toContain('work-start');
    await request(server)
      .put('/nudge-settings')
      .send({ workStartReminder: true })
      .expect(200);
    expect(await kinds()).toContain('work-start');
  });

  it('is quiet about the work start in an Auszeit', async () => {
    await workHours();
    // An Auszeit pauses Dailies and is taken in advance: on Sunday for the week.
    setTime(7 * 60, '2026-11-29');
    await request(server)
      .post('/habits')
      .send({
        title: 'Lesen',
        schedule: {
          type: 'interval',
          intervalDays: 1,
          missedOccurrencePolicy: 'skip',
        },
      })
      .expect(201);
    await request(server)
      .post('/absences')
      .send({ from: '2026-11-30', to: '2026-12-02' })
      .expect(201);
    setTime(7 * 60, '2026-11-30');
    expect(await kinds()).not.toContain('work-start');
    setTime(7 * 60, '2026-12-07');
    expect(await kinds()).toContain('work-start');
  });

  it('plans the Soll of a running stopwatch with its title, and forgets it when paused', async () => {
    const task = await quest('Bericht schreiben');
    const { timer } = (
      await request(server)
        .post('/timers')
        .send({ kind: 'todo', targetId: task.id, targetMinutes: 25 })
        .expect(201)
    ).body as { timer: { id: string } };
    const soll = (await schedule()).reminders.find((r) => r.kind === 'timer');
    expect(soll).toMatchObject({
      key: `timer:${timer.id}:${new Date(at(7 * 60 + 25)).getTime()}`,
      dueAt: at(7 * 60 + 25),
      title: 'Soll erreicht: Bericht schreiben',
      body: 'Die Stoppuhr läuft weiter.',
    });

    await request(server).post(`/timers/${timer.id}/pause`).expect(201);
    expect(await kinds()).not.toContain('timer');
  });

  it('drops Das Beste once the day has its line', async () => {
    await request(server)
      .put(`/day-bests/${MONDAY}`)
      .send({ text: 'Kaffee in der Sonne' })
      .expect(200);
    expect(await kinds()).not.toContain('day-best');
  });
});
