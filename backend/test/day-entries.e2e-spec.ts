import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Clock } from '../src/common/clock';
import { atWallClockMinutes, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type { DayPlannerResponseDto } from '../src/day-planner/dto/day-planner-response.dto';
import type {
  WeekPlanEntryDto,
  WeekPlanResponseDto,
} from '../src/day-planner/dto/week-plan.dto';
import type { HistoryResponse } from '../src/history/history.dto';
import {
  authenticatedRequest as request,
  SEEDED_AUTH_TABLES,
  seedAuth,
  TEST_USER,
} from './auth-fixture';
import { ExternalEventEntity } from '../src/calendar/calendar.entities';
import { resetDatabase } from './reset-database';

/**
 * Tageseinträge Stand jetzt: Heute, the Plan and the Kalender's planned rows
 * are projections of one answer, so they list a day alike.
 */
describe('Day entries as of now (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  // Friday, 27 November 2026, 10:00 in Berlin; Sunday is the 29th.
  const now = atWallClockMinutes('2026-11-27', 10 * 60);
  const today = dayOf(now);
  const sunday = '2026-11-29';
  const december = '2026-12-01';

  const quest = async (title: string, body: object = {}): Promise<number> =>
    (
      (
        await request(server)
          .post('/todos')
          .send({ title, scheduledDate: today, ...body })
          .expect(201)
      ).body as { id: number }
    ).id;
  const daily = async (title: string): Promise<number> =>
    (
      (
        await request(server)
          .post('/habits')
          .send({ title, schedule: { type: 'interval', intervalDays: 1 } })
          .expect(201)
      ).body as { id: number }
    ).id;
  const heute = async () =>
    (await request(server).get('/day-planner/today').expect(200))
      .body as DayPlannerResponseDto;
  const plan = async (from: string, days: number) =>
    (
      await request(server)
        .get(`/day-planner/plan?from=${from}&days=${days}`)
        .expect(200)
    ).body as WeekPlanResponseDto;
  const kalender = async (date: string) =>
    (await request(server).get(`/history?date=${date}&view=day`).expect(200))
      .body as HistoryResponse;
  const order = (items: object[]) =>
    request(server).put('/day-planner/order').send({ items }).expect(204);
  const open = (entries: WeekPlanEntryDto[]) =>
    entries.filter(({ status }) => status === 'pending');

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue({ now: () => new Date(now), today: () => today })
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    await seedAuth(app);
    server = app.getHttpServer() as Server;
    db = app.get(DataSource);
  });
  beforeEach(() => resetDatabase(db, { keep: SEEDED_AUTH_TABLES }));
  afterAll(async () => {
    await resetDatabase(db);
    await app.close();
  });

  it('lists today alike in Heute, the Plan and the Kalender, with the same flags', async () => {
    const first = await quest('Erstes');
    const second = await quest('Zweites');
    await quest('Zahnarzt', { timeOfDay: '09:30' });
    await quest('Liegen geblieben', { scheduledDate: '2026-11-25' });
    const habitId = await daily('Lesen');
    const run = (await heute()).items.find((item) => item.type === 'habit')!;
    if (run.type !== 'habit') throw new Error('Expected the run');
    await order([
      { type: 'todo', id: second },
      { type: 'habit', id: run.occurrenceId },
      { type: 'todo', id: first },
    ]);
    await request(server)
      .post('/month-challenges')
      .send({ habitId, month: '2026-11' })
      .expect(201);

    const heuteNow = await heute();
    const board = await plan(today, 5);
    const history = await kalender(today);
    const expected = [
      'Liegen geblieben',
      'Zahnarzt',
      'Zweites',
      'Lesen',
      'Erstes',
    ];
    expect(heuteNow.items.map(({ title }) => title)).toEqual(expected);
    expect(
      [...board.overdue, ...open(board.days[0].entries)].map(
        ({ title }) => title,
      ),
    ).toEqual(expected);
    expect(history.days[0].planned!.map(({ title }) => title)).toEqual(
      expected,
    );
    // Overdue, a quest stands on today and keeps the day it was planned for.
    const left = { isOverdue: true, scheduledDate: '2026-11-25' };
    expect(heuteNow.items[0]).toMatchObject(left);
    expect(board.overdue[0]).toMatchObject(left);
    expect(history.days[0].planned![0]).toMatchObject({ ...left, date: today });

    // One rule for every flag: the stopwatch, the series, the marker.
    const heuteRun = heuteNow.items.find((item) => item.type === 'habit')!;
    const planRun = board.days[0].entries.find(
      (entry) => entry.type === 'habit',
    )!;
    expect(heuteRun).toMatchObject({
      timerEligible: true,
      monthChallenge: true,
    });
    expect(planRun).toMatchObject({
      occurrenceId: run.occurrenceId,
      timerEligible: true,
      monthChallenge: true,
      streak: heuteRun.type === 'habit' ? heuteRun.streak : null,
    });
    expect(
      board.days[0].entries.find((entry) => entry.type === 'todo'),
    ).toMatchObject({ timerEligible: true });
    // The marker belongs to the challenge's month.
    const decemberRun = board.days
      .find(({ date }) => date === december)!
      .entries.find((entry) => entry.type === 'habit');
    expect(decemberRun).toMatchObject({
      occurrenceId: null,
      timerEligible: false,
      monthChallenge: false,
    });
    // One wire shape: the Plan sends Heute's entry, without what only today knows.
    for (const title of ['Zweites', 'Lesen']) {
      const item = heuteNow.items.find((entry) => entry.title === title)!;
      const entry = board.days[0].entries.find((one) => one.title === title);
      expect({
        ...entry,
        goal: item.goal,
        workedMinutes: item.workedMinutes,
      }).toEqual(item);
    }
    expect(
      history.days[0].planned!.find((row) => row.type === 'habit'),
    ).toMatchObject({
      timerEligible: true,
      monthChallenge: true,
      streak: planRun.type === 'habit' ? planRun.streak : null,
    });

    // Done, a quest leaves the open order everywhere and stays done today.
    await request(server)
      .patch(`/todos/${first}`)
      .send({ completed: true })
      .expect(200);
    const done = (await heute()).items.find(({ title }) => title === 'Erstes');
    expect(done).toMatchObject({ status: 'completed', timerEligible: false });
    const after = await plan(today, 1);
    expect(after.days[0].entries.at(-1)).toMatchObject({
      title: 'Erstes',
      status: 'completed',
      timerEligible: false,
    });
    expect(
      (await kalender(today)).days[0].planned!.map(({ title }) => title),
    ).not.toContain('Erstes');
  });

  it('puts Google events on every day they occupy, at their Berlin start, among the appointments', async () => {
    const saturday = '2026-11-28';
    const events = db.getRepository(ExternalEventEntity);
    const night = await events.save({
      userId: TEST_USER,
      title: 'Nachtzug',
      start: atWallClockMinutes(saturday, 22 * 60),
      end: atWallClockMinutes(sunday, 60),
    });
    const cinema = await events.save({
      userId: TEST_USER,
      title: 'Kino',
      start: atWallClockMinutes(sunday, 14 * 60),
      end: atWallClockMinutes(sunday, 16 * 60),
    });
    await quest('Einkaufen', { scheduledDate: sunday });
    await quest('Zahnarzt', { scheduledDate: sunday, timeOfDay: '10:00' });

    const [sat, sun] = (await plan(saturday, 2)).days;
    expect(sat.entries).toEqual([
      expect.objectContaining({
        type: 'event',
        eventId: night.id,
        timeOfDay: '22:00',
        start: night.start.toISOString(),
      }),
    ]);
    // Begun the day before, it stands at midnight; the clock anchors the
    // events and the appointment, what has only its day follows.
    expect(
      sun.entries.map(({ title, timeOfDay }) => [title, timeOfDay]),
    ).toEqual([
      ['Nachtzug', '00:00'],
      ['Zahnarzt', '10:00'],
      ['Kino', '14:00'],
      ['Einkaufen', null],
    ]);
    expect(sun.entries[2]).toMatchObject({
      type: 'event',
      eventId: cinema.id,
      status: 'pending',
    });
  });

  it('puts a sorted forecast run at its place in the Plan and the Kalender alike', async () => {
    const habitId = await daily('Laufen');
    const first = await quest('Erstes', { scheduledDate: sunday });
    const second = await quest('Zweites', { scheduledDate: sunday });
    await order([
      { type: 'todo', id: first },
      { type: 'forecast', id: habitId, date: sunday },
      { type: 'todo', id: second },
    ]);

    const board = (await plan(sunday, 1)).days[0].entries;
    const planned = (await kalender(sunday)).days[0].planned!;
    expect(board.map(({ title }) => title)).toEqual([
      'Erstes',
      'Laufen',
      'Zweites',
    ]);
    expect(planned.map(({ title }) => title)).toEqual([
      'Erstes',
      'Laufen',
      'Zweites',
    ]);
    expect(planned[1]).toMatchObject({ type: 'habit', id: null, habitId });
  });
});
