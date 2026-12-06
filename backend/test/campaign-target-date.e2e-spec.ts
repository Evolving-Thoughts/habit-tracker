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
import type { HistoryResponse } from '../src/history/history.dto';
import type { TodoResponseDto } from '../src/todos/dto/todo-response.dto';
import { TodoEntity } from '../src/todos/entities/todo.entity';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

const OTHER_USER = '79797979-7979-4797-8797-797979797979';

describe('Kampagnen mit Zieldatum (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  const setNow = (day: string, minutes = 10 * 60) => {
    now = atWallClockMinutes(day, minutes);
  };

  const create = async (body: object) =>
    (await request(server).post('/todos').send(body).expect(201))
      .body as TodoResponseDto;
  const patch = (id: number, body: object, status = 200) =>
    request(server).patch(`/todos/${id}`).send(body).expect(status);
  const heute = async () =>
    (await request(server).get('/day-planner/today').expect(200))
      .body as DayPlannerResponseDto;
  const month = async (date: string) =>
    (
      await request(server)
        .get('/history')
        .query({ date, view: 'month' })
        .expect(200)
    ).body as HistoryResponse;
  const datesOn = (history: HistoryResponse, date: string) =>
    history.days.find((day) => day.date === date)?.campaignDates;
  /** A campaign of the other user, written straight to the table. */
  const foreignCampaign = (
    title: string,
    targetDate: string,
    targetKind: 'event' | 'deadline' = 'event',
  ) =>
    db.getRepository(TodoEntity).save({
      userId: OTHER_USER,
      parentId: null,
      title,
      completed: false,
      completedAt: null,
      targetDate,
      targetKind,
    });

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
    // Friday, 4 December 2026.
    setNow('2026-12-04');
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
    await db.getRepository(UserEntity).save({
      id: OTHER_USER,
      email: 'target-date-other@example.test',
      passwordHash: 'x',
      verifiedAt: new Date(),
    });
  });
  afterAll(async () => {
    await resetDatabase(db);
    await app.close();
  });

  it('stores a target date with its kind and makes the todo a campaign', async () => {
    const triathlon = await create({
      title: 'Triathlon',
      targetDate: '2027-07-03',
      targetKind: 'event',
    });
    expect(triathlon).toMatchObject({
      targetDate: '2027-07-03',
      targetKind: 'event',
      createdOn: '2026-12-04',
      isCampaign: true,
    });

    const moved = (
      await patch(triathlon.id, {
        targetDate: '2027-07-10',
        targetKind: 'deadline',
      })
    ).body as TodoResponseDto;
    expect(moved).toMatchObject({
      targetDate: '2027-07-10',
      targetKind: 'deadline',
    });

    const cleared = (
      await patch(triathlon.id, { targetDate: null, targetKind: null })
    ).body as TodoResponseDto;
    expect(cleared).toMatchObject({
      targetDate: null,
      targetKind: null,
      isCampaign: false,
    });
  });

  it('refuses a date without its kind, a kind without date and both below a parent', async () => {
    await request(server)
      .post('/todos')
      .send({ title: 'Bericht', targetDate: '2027-03-15' })
      .expect(400);
    await request(server)
      .post('/todos')
      .send({ title: 'Bericht', targetKind: 'deadline' })
      .expect(400);
    await request(server)
      .post('/todos')
      .send({ title: 'Bericht', targetDate: '2027-02-30', targetKind: 'event' })
      .expect(400);

    const campaign = await create({ title: 'Buch' });
    await request(server)
      .post('/todos')
      .send({
        title: 'Kapitel',
        parentId: campaign.id,
        targetDate: '2027-03-15',
        targetKind: 'deadline',
      })
      .expect(400);

    const dated = await create({
      title: 'Bericht',
      targetDate: '2027-03-15',
      targetKind: 'deadline',
    });
    await patch(dated.id, { targetDate: null }, 400);
    await patch(dated.id, { targetKind: null }, 400);

    // Moved below another todo, it is no campaign any more.
    const below = (await patch(dated.id, { parentId: campaign.id }))
      .body as TodoResponseDto;
    expect(below).toMatchObject({ targetDate: null, targetKind: null });
    const child = await create({ title: 'Seite', parentId: campaign.id });
    await patch(
      child.id,
      { targetDate: '2027-03-15', targetKind: 'deadline' },
      400,
    );
  });

  it('marks the day in the Kalender, completed campaigns too, but never another user’s', async () => {
    const triathlon = await create({
      title: 'Triathlon',
      targetDate: '2026-12-20',
      targetKind: 'event',
    });
    const report = await create({
      title: 'Bericht',
      targetDate: '2026-12-20',
      targetKind: 'deadline',
    });
    await create({
      title: 'Später',
      targetDate: '2027-01-10',
      targetKind: 'event',
    });
    await patch(report.id, { completed: true });
    await foreignCampaign('Fremd', '2026-12-20');
    await foreignCampaign('Fremd heute', '2026-12-04');

    const december = await month('2026-12-04');
    expect(datesOn(december, '2026-12-20')).toEqual([
      { id: triathlon.id, title: 'Triathlon', kind: 'event' },
      { id: report.id, title: 'Bericht', kind: 'deadline' },
    ]);
    expect(datesOn(december, '2026-12-04')).toEqual([]);
    expect(
      december.days.flatMap((day) => day.campaignDates).map((d) => d.title),
    ).toEqual(['Triathlon', 'Bericht']);

    const week = (
      await request(server)
        .get('/history')
        .query({ date: '2026-12-20', view: 'week' })
        .expect(200)
    ).body as HistoryResponse;
    expect(datesOn(week, '2026-12-20')).toHaveLength(2);
  });

  it('names today’s target dates on Heute, only the user’s own', async () => {
    const triathlon = await create({
      title: 'Triathlon',
      targetDate: '2026-12-04',
      targetKind: 'event',
    });
    await create({
      title: 'Morgen',
      targetDate: '2026-12-05',
      targetKind: 'deadline',
    });
    await foreignCampaign('Fremd', '2026-12-04', 'deadline');

    const today = await heute();
    expect(today.campaignDates).toEqual([
      { id: triathlon.id, title: 'Triathlon', kind: 'event' },
    ]);
    expect(today.campaignQuestion).toBeNull();
  });

  it('asks about the oldest passed open campaign until its date moves or it is completed', async () => {
    const report = await create({
      title: 'Bericht',
      targetDate: '2026-11-30',
      targetKind: 'deadline',
    });
    const triathlon = await create({
      title: 'Triathlon',
      targetDate: '2026-12-01',
      targetKind: 'event',
    });
    const done = await create({
      title: 'Erledigt',
      targetDate: '2026-11-01',
      targetKind: 'event',
    });
    await patch(done.id, { completed: true });
    // Another user's older passed campaign never shows here.
    await foreignCampaign('Fremd', '2026-10-01');

    expect((await heute()).campaignQuestion).toEqual({
      id: report.id,
      title: 'Bericht',
      targetDate: '2026-11-30',
    });

    await patch(report.id, { targetDate: '2026-12-18' });
    expect((await heute()).campaignQuestion).toEqual({
      id: triathlon.id,
      title: 'Triathlon',
      targetDate: '2026-12-01',
    });

    await patch(triathlon.id, { completed: true });
    expect((await heute()).campaignQuestion).toBeNull();

    // A deleted campaign asks nothing.
    const gone = await create({
      title: 'Gelöscht',
      targetDate: '2026-11-15',
      targetKind: 'event',
    });
    expect((await heute()).campaignQuestion?.id).toBe(gone.id);
    const preview = (
      await request(server).get(`/todos/${gone.id}/deletion-preview`)
    ).body as { confirmationToken: string };
    await request(server)
      .delete(`/todos/${gone.id}`)
      .send({ confirmationToken: preview.confirmationToken })
      .expect(204);
    expect((await heute()).campaignQuestion).toBeNull();
  });
});
