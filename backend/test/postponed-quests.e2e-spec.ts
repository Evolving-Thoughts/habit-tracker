import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import plainRequest from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Clock } from '../src/common/clock';
import { atWallClockMinutes, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type {
  DayPlannerResponseDto,
  DayPlannerTodoItemDto,
} from '../src/day-planner/dto/day-planner-response.dto';
import type {
  WeekPlanResponseDto,
  WeekPlanTodoEntryDto,
} from '../src/day-planner/dto/week-plan.dto';
import type { HistoryResponse } from '../src/history/history.dto';
import type { PostponeSettingsResponse } from '../src/todos/dto/postpone.dto';
import type { TodoResponseDto } from '../src/todos/dto/todo-response.dto';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

describe('Often postponed quests (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  /** 10:00 Berlin time on `day`. */
  const setDay = (day: string) => {
    now = atWallClockMinutes(day, 10 * 60);
  };

  const quest = async (scheduledDate: string | null, parentId?: number) =>
    (
      await request(server)
        .post('/todos')
        .send({ title: 'Steuer sortieren', scheduledDate, parentId })
        .expect(201)
    ).body as TodoResponseDto;
  const todo = async (id: number) =>
    (await request(server).get(`/todos/${id}`).expect(200))
      .body as TodoResponseDto;
  const move = (id: number, date: string) =>
    request(server).post(`/todos/${id}/reschedule`).send({ date }).expect(200);
  const patch = (id: number, body: object) =>
    request(server).patch(`/todos/${id}`).send(body).expect(200);
  const heute = async (id: number) =>
    (
      (await request(server).get('/day-planner/today').expect(200))
        .body as DayPlannerResponseDto
    ).items.find(
      (item): item is DayPlannerTodoItemDto =>
        item.type === 'todo' && item.todoId === id,
    );
  const settings = async () =>
    (await request(server).get('/postpone-settings').expect(200))
      .body as PostponeSettingsResponse;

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
    // Monday, 23 November 2026.
    setDay('2026-11-23');
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
  });
  afterAll(async () => {
    await app.close();
  });

  it('counts a day moved away from once, and a later day not at all', async () => {
    const { id } = await quest('2026-11-23');
    await move(id, '2026-11-24');
    await move(id, '2026-11-23');
    await move(id, '2026-11-25');
    // From a later day to a later day: no day ended without it.
    await move(id, '2026-11-27');
    expect((await todo(id)).postponed).toEqual({
      count: 1,
      since: '2026-11-23',
      question: null,
    });
  });

  it('counts a day left behind on read, and once more when moved on', async () => {
    const { id } = await quest('2026-11-23');
    setDay('2026-11-25');
    expect((await heute(id))?.postponed).toEqual({
      count: 1,
      since: '2026-11-23',
      question: null,
    });
    // Left behind on Monday and moved on Wednesday: Monday counts, once.
    await move(id, '2026-11-26');
    setDay('2026-11-26');
    expect((await todo(id)).postponed?.count).toBe(1);
    await move(id, '2026-11-27');
    expect((await todo(id)).postponed?.count).toBe(2);
  });

  it('asks before the 3rd time, and shows it in Heute, Plan and Kalender', async () => {
    const { id } = await quest('2026-11-23');
    await move(id, '2026-11-24');
    setDay('2026-11-24');
    await move(id, '2026-11-25');
    setDay('2026-11-25');
    const expected = { count: 2, since: '2026-11-23', question: 3 };
    expect((await heute(id))?.postponed).toEqual(expected);
    const plan = (
      await request(server)
        .get('/day-planner/plan?from=2026-11-25&days=1')
        .expect(200)
    ).body as WeekPlanResponseDto;
    const entry = plan.days[0].entries.find(
      (item): item is WeekPlanTodoEntryDto =>
        item.type === 'todo' && item.todoId === id,
    );
    expect(entry?.postponed).toEqual(expected);
    const history = (
      await request(server).get('/history?date=2026-11-25&view=day').expect(200)
    ).body as HistoryResponse;
    expect(history.days[0].planned?.[0]?.postponed).toEqual(expected);

    await move(id, '2026-11-26');
    expect((await todo(id)).postponed).toEqual({
      count: 3,
      since: '2026-11-23',
      question: null,
    });
  });

  it('waits for three more after an answer and marks the first question', async () => {
    expect(await settings()).toEqual({
      askOnPostpone: true,
      firstQuestionShown: false,
    });
    const { id } = await quest('2026-11-23');
    const days = ['2026-11-23', '2026-11-24', '2026-11-25'];
    for (const [index, day] of days.slice(0, 2).entries()) {
      setDay(day);
      await move(id, days[index + 1]);
    }
    setDay('2026-11-25');
    expect((await todo(id)).postponed?.question).toBe(3);
    await request(server).post(`/todos/${id}/postpone-answer`).expect(204);
    expect((await todo(id)).postponed?.question).toBeNull();
    expect((await settings()).firstQuestionShown).toBe(true);

    // "Trotzdem auf morgen": 3; then 4 and 5 move without a question.
    for (const next of ['2026-11-26', '2026-11-27', '2026-11-28']) {
      await move(id, next);
      setDay(next);
      if (next !== '2026-11-28')
        expect((await todo(id)).postponed?.question).toBeNull();
    }
    expect((await todo(id)).postponed).toMatchObject({ count: 5, question: 6 });
  });

  it('starts over when done, also once opened again, and back in the Questlog', async () => {
    const done = await quest('2026-11-23');
    const back = await quest('2026-11-23');
    for (const { id } of [done, back]) await move(id, '2026-11-24');
    setDay('2026-11-24');

    await patch(done.id, { completed: true });
    expect((await todo(done.id)).postponed).toBeNull();
    await patch(done.id, { completed: false });
    expect((await todo(done.id)).postponed).toBeNull();

    await patch(back.id, { scheduledDate: null });
    await patch(back.id, { scheduledDate: '2026-11-24' });
    expect((await todo(back.id)).postponed).toBeNull();
  });

  it('counts a move by PATCH like one by reschedule', async () => {
    const { id } = await quest('2026-11-23');
    await patch(id, { scheduledDate: '2026-11-30' });
    expect((await todo(id)).postponed?.count).toBe(1);
  });

  it('keeps the switch in Einstellungen', async () => {
    await plainRequest(server).get('/postpone-settings').expect(401);
    await request(server)
      .put('/postpone-settings')
      .send({ askOnPostpone: false })
      .expect(200, { askOnPostpone: false, firstQuestionShown: false });
    expect(await settings()).toEqual({
      askOnPostpone: false,
      firstQuestionShown: false,
    });
    await request(server)
      .put('/postpone-settings')
      .send({ askOnPostpone: 'nein' })
      .expect(400);
  });

  it('starts "Nur 5 Minuten" with a Soll for that stopwatch alone', async () => {
    const { id } = await quest('2026-11-23');
    await patch(id, { plannedDurationMinutes: 120 });
    const started = await request(server)
      .post('/timers')
      .send({ kind: 'todo', targetId: id, targetMinutes: 5 })
      .expect(201);
    expect(
      (started.body as { timer: { targetMinutes: number } }).timer
        .targetMinutes,
    ).toBe(5);
    expect((await todo(id)).plannedDurationMinutes).toBe(120);
    await request(server)
      .post('/timers')
      .send({ kind: 'todo', targetId: id, targetMinutes: 0 })
      .expect(400);
  });

  it('brings back a deleted quest with what was deleted with it', async () => {
    const parent = await quest('2026-11-23');
    const child = await quest(null, parent.id);
    const other = await quest('2026-11-23');
    const remove = async (id: number) => {
      const preview = await request(server)
        .get(`/todos/${id}/deletion-preview`)
        .expect(200);
      await request(server)
        .delete(`/todos/${id}`)
        .send({
          confirmationToken: (preview.body as { confirmationToken: string })
            .confirmationToken,
        })
        .expect(204);
    };
    await remove(other.id);
    await remove(parent.id);
    await request(server).get(`/todos/${child.id}`).expect(404);
    // A quest below a deleted one cannot come back alone.
    await request(server).post(`/todos/${child.id}/restore`).expect(409);

    const restored = await request(server)
      .post(`/todos/${parent.id}/restore`)
      .expect(200);
    expect((restored.body as TodoResponseDto).id).toBe(parent.id);
    await request(server).get(`/todos/${child.id}`).expect(200);
    // Deleted on its own earlier: it stays deleted.
    await request(server).get(`/todos/${other.id}`).expect(404);
    await request(server).post('/todos/999999/restore').expect(404);
  });
});
