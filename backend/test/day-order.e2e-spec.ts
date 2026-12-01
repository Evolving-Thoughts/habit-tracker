import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UserEntity } from '../src/auth/auth.entities';
import { dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import { TodoEntity } from '../src/todos/entities/todo.entity';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

const OTHER_USER = '22222222-2222-4222-8222-222222222222';

type Item = {
  type: 'todo' | 'habit';
  title: string;
  todoId?: number;
  occurrenceId?: number;
  timeOfDay: string | null;
  campaign: { id: number; title: string } | null;
};

describe('Order of a day (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  const today = dayOf(new Date());

  const todo = async (title: string, body: object = {}): Promise<number> =>
    (
      (
        await request(server)
          .post('/todos')
          .send({ title, scheduledDate: today, ...body })
          .expect(201)
      ).body as { id: number }
    ).id;
  const items = async (): Promise<Item[]> =>
    (
      (await request(server).get('/day-planner/today').expect(200)).body as {
        items: Item[];
      }
    ).items;
  const titles = async (): Promise<string[]> =>
    (await items()).map(({ title }) => title);
  const sort = (order: { type: 'todo' | 'habit'; id: number }[]) =>
    request(server).put('/day-planner/order').send({ items: order });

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
      email: 'other@example.test',
      passwordHash: 'x',
      verifiedAt: new Date(),
    });
  });
  beforeEach(() => resetDatabase(db, { keep: SEEDED_AUTH_TABLES }));
  afterAll(() => app.close());

  it('keeps the sorted order and lets new items join at the end', async () => {
    const first = await todo('Erstes');
    const second = await todo('Zweites');
    const third = await todo('Drittes');
    expect(await titles()).toEqual(['Erstes', 'Zweites', 'Drittes']);

    await sort([
      { type: 'todo', id: third },
      { type: 'todo', id: first },
      { type: 'todo', id: second },
    ]).expect(204);
    expect(await titles()).toEqual(['Drittes', 'Erstes', 'Zweites']);

    await todo('Neu dazu');
    expect(await titles()).toEqual([
      'Drittes',
      'Erstes',
      'Zweites',
      'Neu dazu',
    ]);
  });

  it('sorts habits of the day together with todos', async () => {
    await request(server)
      .post('/habits')
      .send({
        title: 'Laufen',
        schedule: { type: 'interval', intervalDays: 1 },
      })
      .expect(201);
    const quest = await todo('Kapitel schreiben');
    const habit = (await items()).find((item) => item.type === 'habit')!;

    await sort([
      { type: 'todo', id: quest },
      { type: 'habit', id: habit.occurrenceId! },
    ]).expect(204);
    expect(await titles()).toEqual(['Kapitel schreiben', 'Laufen']);

    await sort([
      { type: 'habit', id: habit.occurrenceId! },
      { type: 'todo', id: quest },
    ]).expect(204);
    expect(await titles()).toEqual(['Laufen', 'Kapitel schreiben']);
  });

  it('keeps appointments on the clock, ahead of the open order', async () => {
    const open = await todo('Irgendwann');
    await todo('Zahnarzt', { timeOfDay: '14:00' });
    await todo('Standup', { timeOfDay: '09:30' });
    await sort([{ type: 'todo', id: open }]).expect(204);

    expect(
      (await items()).map(({ title, timeOfDay }) => [title, timeOfDay]),
    ).toEqual([
      ['Standup', '09:30'],
      ['Zahnarzt', '14:00'],
      ['Irgendwann', null],
    ]);
  });

  it('keeps an item sorted between two appointments, on the clock', async () => {
    const first = await todo('Vorher');
    const standup = await todo('Standup', { timeOfDay: '09:30' });
    const between = await todo('Dazwischen');
    const dentist = await todo('Zahnarzt', { timeOfDay: '14:00' });
    await sort([
      { type: 'todo', id: first },
      { type: 'todo', id: standup },
      { type: 'todo', id: between },
      { type: 'todo', id: dentist },
    ]).expect(204);
    expect(await titles()).toEqual([
      'Vorher',
      'Standup',
      'Dazwischen',
      'Zahnarzt',
    ]);

    // A later time anchors it anew, after the appointment before it.
    await request(server)
      .patch(`/todos/${standup}`)
      .send({ timeOfDay: '15:00' })
      .expect(200);
    expect(await titles()).toEqual([
      'Vorher',
      'Dazwischen',
      'Zahnarzt',
      'Standup',
    ]);
  });

  it('anchors a daily anew when its time changes, like a quest', async () => {
    const habit = (
      await request(server)
        .post('/habits')
        .send({
          title: 'Laufen',
          timeOfDay: '18:00',
          schedule: { type: 'interval', intervalDays: 1 },
        })
        .expect(201)
    ).body as { id: number };
    const first = await todo('Vorher');
    const dentist = await todo('Zahnarzt', { timeOfDay: '14:00' });
    const middle = await todo('Mitte');
    const run = (await items()).find((item) => item.type === 'habit')!;
    await sort([
      { type: 'todo', id: first },
      { type: 'todo', id: dentist },
      { type: 'todo', id: middle },
      { type: 'habit', id: run.occurrenceId! },
    ]).expect(204);
    expect(await titles()).toEqual(['Vorher', 'Zahnarzt', 'Mitte', 'Laufen']);

    // Earlier now: it stands right after the appointment before it.
    await request(server)
      .patch(`/habits/${habit.id}`)
      .send({ timeOfDay: '15:00' })
      .expect(200);
    expect(await titles()).toEqual(['Vorher', 'Zahnarzt', 'Laufen', 'Mitte']);
  });

  it('names the campaign an item works towards', async () => {
    const campaign = await todo('Buch schreiben', { scheduledDate: null });
    const series = await todo('Teil 1', {
      scheduledDate: null,
      parentId: campaign,
    });
    await todo('Kapitel 3', { parentId: series });
    await todo('Einkaufen');

    expect(
      (await items()).map(({ title, campaign: at }) => [title, at?.title]),
    ).toEqual([
      ['Kapitel 3', 'Buch schreiben'],
      ['Einkaufen', undefined],
    ]);
  });

  it('writes nothing unless every item is the own one', async () => {
    const own = await todo('Eigenes');
    const foreign = await db.getRepository(TodoEntity).save({
      userId: OTHER_USER,
      title: 'Fremdes',
      scheduledDate: today,
    });

    await sort([
      { type: 'todo', id: own },
      { type: 'todo', id: foreign.id },
    ]).expect(404);
    await sort([{ type: 'habit', id: 424242 }]).expect(404);

    const stored = await db.getRepository(TodoEntity).find();
    expect(stored.map(({ dayPosition }) => dayPosition)).toEqual([null, null]);
  });

  it('gives places back as they stood, never sorted included', async () => {
    const first = await todo('Erstes');
    const second = await todo('Zweites');
    await sort([
      { type: 'todo', id: second },
      { type: 'todo', id: first },
    ]).expect(204);
    expect(await titles()).toEqual(['Zweites', 'Erstes']);

    await request(server)
      .put('/day-planner/places')
      .send({
        places: [
          { type: 'todo', id: second, dayPosition: null },
          { type: 'todo', id: first, dayPosition: null },
        ],
      })
      .expect(204);
    expect(await titles()).toEqual(['Erstes', 'Zweites']);
    const stored = await db.getRepository(TodoEntity).find();
    expect(stored.map(({ dayPosition }) => dayPosition)).toEqual([null, null]);

    await request(server)
      .put('/day-planner/places')
      .send({ places: [{ type: 'todo', id: first, dayPosition: 3 }] })
      .expect(204);
    expect(
      (await db.getRepository(TodoEntity).findOneByOrFail({ id: first }))
        .dayPosition,
    ).toBe(3);
  });

  it('gives no places back unless every item is the own', async () => {
    const own = await todo('Eigenes');
    const foreign = await db.getRepository(TodoEntity).save({
      userId: OTHER_USER,
      title: 'Fremd',
      scheduledDate: today,
      dayPosition: 4,
    });
    await request(server)
      .put('/day-planner/places')
      .send({
        places: [
          { type: 'todo', id: own, dayPosition: 1 },
          { type: 'todo', id: foreign.id, dayPosition: null },
        ],
      })
      .expect(404);
    const placeOf = async (id: number) =>
      (await db.getRepository(TodoEntity).findOneByOrFail({ id })).dayPosition;
    expect(await placeOf(own)).toBeNull();
    expect(await placeOf(foreign.id)).toBe(4);
    await request(server)
      .put('/day-planner/places')
      .send({ places: [{ type: 'todo', id: own }] })
      .expect(400);
    await request(server)
      .put('/day-planner/places')
      .send({ places: [{ type: 'forecast', id: own, dayPosition: null }] })
      .expect(400);
  });

  it('rejects malformed orders', async () => {
    await sort([{ type: 'timer' as 'todo', id: 1 }]).expect(400);
    await request(server).put('/day-planner/order').send({}).expect(400);
    await request(server)
      .put('/day-planner/order')
      .send({ items: [{ type: 'todo', id: 1, extra: true }] })
      .expect(400);
  });
});
