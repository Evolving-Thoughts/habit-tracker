import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UserEntity } from '../src/auth/auth.entities';
import { addDays, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type { DayPlannerItemDto } from '../src/day-planner/dto/day-planner-response.dto';
import type { WeekPlanResponseDto } from '../src/day-planner/dto/week-plan.dto';
import type { HabitResponseDto } from '../src/habits/dto/habit-response.dto';
import { HabitEntity } from '../src/habits/entities/habit.entity';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

const OTHER_USER = '33333333-3333-4333-8333-333333333333';

describe('Routine cues (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  const today = dayOf(new Date());

  const daily = async (
    title: string,
    body: object = {},
  ): Promise<HabitResponseDto> =>
    (
      await request(server)
        .post('/habits')
        .send({
          title,
          schedule: { type: 'interval', intervalDays: 1 },
          ...body,
        })
        .expect(201)
    ).body as HabitResponseDto;
  const edit = (id: number, body: object) =>
    request(server).patch(`/habits/${id}`).send(body);
  const habit = async (id: number): Promise<HabitResponseDto> =>
    (await request(server).get(`/habits/${id}`).expect(200))
      .body as HabitResponseDto;
  const todo = async (title: string): Promise<number> =>
    (
      (
        await request(server)
          .post('/todos')
          .send({ title, scheduledDate: today })
          .expect(201)
      ).body as { id: number }
    ).id;
  const items = async (): Promise<DayPlannerItemDto[]> =>
    (
      (await request(server).get('/day-planner/today').expect(200)).body as {
        items: DayPlannerItemDto[];
      }
    ).items;
  const titles = async (): Promise<string[]> =>
    (await items()).map(({ title }) => title);
  const runOf = async (habitId: number): Promise<number> => {
    const run = (await items()).find(
      (item) => item.type === 'habit' && item.habitId === habitId,
    );
    if (run?.type !== 'habit') throw new Error('Expected a run today');
    return run.occurrenceId;
  };
  const sort = (order: { type: 'todo' | 'habit'; id: number }[]) =>
    request(server)
      .put('/day-planner/order')
      .send({ items: order })
      .expect(204);

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    await seedAuth(app);
    server = app.getHttpServer() as Server;
    db = app.get(DataSource);
    await db.getRepository(UserEntity).save({
      id: OTHER_USER,
      email: 'cue-other@example.test',
      passwordHash: 'x',
      verifiedAt: new Date(),
    });
  });
  beforeEach(() => resetDatabase(db, { keep: SEEDED_AUTH_TABLES }));
  afterAll(() => app.close());

  it('sets, changes and clears a Daily’s cue', async () => {
    const brush = await daily('Zähneputzen');
    const stretch = await daily('Dehnen', { cueHabitId: brush.id });
    expect(stretch).toMatchObject({
      timeOfDay: null,
      cueHabitId: brush.id,
      cueText: null,
      cueHabit: { id: brush.id, title: 'Zähneputzen' },
      followers: [],
    });
    expect((await habit(brush.id)).followers).toEqual([
      { id: stretch.id, title: 'Dehnen' },
    ]);
    const list = (await request(server).get('/habits').expect(200))
      .body as HabitResponseDto[];
    expect(list.find(({ id }) => id === brush.id)?.followers).toEqual([
      { id: stretch.id, title: 'Dehnen' },
    ]);

    const words = (
      await edit(stretch.id, { cueText: '  nach dem Frühstück  ' }).expect(200)
    ).body as HabitResponseDto;
    expect(words).toMatchObject({
      cueHabitId: null,
      cueHabit: null,
      cueText: 'nach dem Frühstück',
    });

    await edit(stretch.id, { cueText: null }).expect(200);
    expect(await habit(stretch.id)).toMatchObject({
      timeOfDay: null,
      cueHabitId: null,
      cueText: null,
    });

    for (const cueText of ['   ', 'x'.repeat(81)])
      expect(
        (await edit(stretch.id, { cueText }).expect(400)).body,
      ).toMatchObject({
        message: expect.arrayContaining([
          'Eigene Worte brauchen 1 bis 80 Zeichen.',
        ]) as unknown,
      });
  });

  it('keeps a time and a cue apart', async () => {
    const brush = await daily('Zähneputzen');
    const stretch = await daily('Dehnen', { timeOfDay: '07:00' });

    expect(
      (await edit(stretch.id, { cueHabitId: brush.id }).expect(200)).body,
    ).toMatchObject({ timeOfDay: null, cueHabitId: brush.id });
    expect(
      (await edit(stretch.id, { timeOfDay: '07:30' }).expect(200)).body,
    ).toMatchObject({ timeOfDay: '07:30', cueHabitId: null, cueText: null });

    await request(server)
      .post('/habits')
      .send({
        title: 'Lesen',
        timeOfDay: '21:00',
        cueText: 'im Bett',
        schedule: { type: 'interval', intervalDays: 1 },
      })
      .expect(400);
    await edit(stretch.id, { timeOfDay: '08:00', cueHabitId: brush.id }).expect(
      400,
    );

    await expect(
      db.query(`UPDATE "habits" SET "cueText" = 'abends' WHERE "id" = $1`, [
        stretch.id,
      ]),
    ).rejects.toThrow(/CHK_habits_one_when/);
  });

  it('refuses a cycle, the Daily itself and a Daily that is not the user’s', async () => {
    const brush = await daily('Zähneputzen');
    const stretch = await daily('Dehnen', { cueHabitId: brush.id });
    const plan = await daily('Tagesplan', { cueHabitId: stretch.id });

    expect(
      (await edit(brush.id, { cueHabitId: plan.id }).expect(400)).body,
    ).toMatchObject({
      message: 'Dieses Daily hängt schon hinter „Zähneputzen“.',
    });
    await edit(brush.id, { cueHabitId: brush.id }).expect(400);

    const foreign = await db
      .getRepository(HabitEntity)
      .save({ userId: OTHER_USER, title: 'Fremd', isActive: true });
    await edit(brush.id, { cueHabitId: foreign.id }).expect(400);
    await edit(brush.id, { cueHabitId: 999999 }).expect(400);
    await request(server)
      .post('/habits')
      .send({
        title: 'Lesen',
        cueHabitId: foreign.id,
        schedule: { type: 'interval', intervalDays: 1 },
      })
      .expect(400);
    expect((await habit(brush.id)).cueHabitId).toBeNull();
  });

  it('keeps "nach <title>" as own words when the cue Daily is deleted', async () => {
    const brush = await daily('Zähneputzen');
    const stretch = await daily('Dehnen', { cueHabitId: brush.id });
    const plan = await daily('Tagesplan', { cueHabitId: brush.id });

    await request(server).delete(`/habits/${brush.id}`).expect(204);

    for (const id of [stretch.id, plan.id])
      expect(await habit(id)).toMatchObject({
        cueHabitId: null,
        cueHabit: null,
        cueText: 'nach Zähneputzen',
      });
  });

  it('puts a never-sorted follower right after its cue run, a sorted one where it was put', async () => {
    const first = await todo('Erstes');
    const brush = await daily('Zähneputzen');
    const second = await todo('Zweites');
    await sort([
      { type: 'todo', id: first },
      { type: 'habit', id: await runOf(brush.id) },
      { type: 'todo', id: second },
    ]);

    const stretch = await daily('Dehnen', { cueHabitId: brush.id });
    expect(await titles()).toEqual([
      'Erstes',
      'Zähneputzen',
      'Dehnen',
      'Zweites',
    ]);
    expect(
      (await items()).find(({ title }) => title === 'Dehnen'),
    ).toMatchObject({
      cue: { kind: 'habit', habitId: brush.id, title: 'Zähneputzen' },
    });

    // Sorted by hand, it keeps its place.
    await sort([
      { type: 'habit', id: await runOf(stretch.id) },
      { type: 'todo', id: first },
      { type: 'habit', id: await runOf(brush.id) },
      { type: 'todo', id: second },
    ]);
    expect(await titles()).toEqual([
      'Dehnen',
      'Erstes',
      'Zähneputzen',
      'Zweites',
    ]);

    // Own words order nothing: a new cue drops its place, so it joins the end.
    await edit(stretch.id, { cueText: 'abends' }).expect(200);
    expect(await titles()).toEqual([
      'Erstes',
      'Zähneputzen',
      'Zweites',
      'Dehnen',
    ]);
    expect(
      (await items()).find(({ title }) => title === 'Dehnen'),
    ).toMatchObject({ cue: { kind: 'text', text: 'abends' } });

    // Following the Daily again puts it right behind its run.
    await edit(stretch.id, { cueHabitId: brush.id }).expect(200);
    expect(await titles()).toEqual([
      'Erstes',
      'Zähneputzen',
      'Dehnen',
      'Zweites',
    ]);
  });

  it('orders and names forecast runs in the Plan by their cue', async () => {
    const brush = await daily('Zähneputzen');
    await daily('Dehnen', { cueHabitId: brush.id });
    const tomorrow = addDays(today, 1);

    const plan = (
      await request(server)
        .get(`/day-planner/plan?from=${tomorrow}&days=1`)
        .expect(200)
    ).body as WeekPlanResponseDto;
    const entries = plan.days[0].entries.filter(
      (entry) => entry.type === 'habit',
    );
    expect(entries.map(({ title }) => title)).toEqual([
      'Zähneputzen',
      'Dehnen',
    ]);
    expect(entries[1]).toMatchObject({
      cue: { kind: 'habit', habitId: brush.id, title: 'Zähneputzen' },
    });
  });
});
