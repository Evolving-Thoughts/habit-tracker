import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import anonymous from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { tokenHash } from '../src/auth/auth.crypto';
import { SessionEntity, UserEntity } from '../src/auth/auth.entities';
import { dayOf, addDays } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import { IdempotencyKeyEntity } from '../src/idempotency/idempotency.entity';
import { KEY_LIFETIME_MS } from '../src/idempotency/idempotency.service';
import { TodoEntity } from '../src/todos/entities/todo.entity';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
  TEST_USER,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

const OTHER_USER = '77777777-7777-4777-8777-777777777777';
const OTHER_TOKEN = 'c'.repeat(43);
const KEY = '3f1c6a52-6b0e-4c55-9d1e-0a7b2c4d5e6f';

type Todo = { id: number; title: string };

describe('Idempotent writes (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  const today = dayOf(new Date());
  const quest = { title: 'Brot kaufen', scheduledDate: today };

  const create = (key: string | null, body: object = quest) => {
    const test = request(server).post('/todos').send(body);
    return key === null ? test : test.set('Idempotency-Key', key);
  };
  /** The other person, signed in with a session of their own. */
  const asOther = (test: anonymous.Test) =>
    test
      .set('Origin', process.env.FRONTEND_URL!)
      .set('Content-Type', 'application/json')
      .set('Cookie', `habit_session=${OTHER_TOKEN}`);
  const todosOf = (userId: string) =>
    db.getRepository(TodoEntity).findBy({ userId });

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
      email: 'idempotency-other@example.test',
      passwordHash: 'x',
      verifiedAt: new Date(),
    });
    await db.getRepository(SessionEntity).save({
      hash: tokenHash(OTHER_TOKEN),
      userId: OTHER_USER,
      expiresAt: new Date(Date.now() + 3600_000),
    });
  });
  beforeEach(() => resetDatabase(db, { keep: SEEDED_AUTH_TABLES }));
  afterAll(() => app.close());

  it('creates a quest once when its answer was lost and it is sent again', async () => {
    const first = await create(KEY).expect(201);
    const again = await create(KEY).expect(201);
    expect((again.body as Todo).id).toBe((first.body as Todo).id);
    expect(again.body).toEqual(first.body);
    expect(await todosOf(TEST_USER)).toHaveLength(1);
  });

  it('creates once when the same write arrives several times at once', async () => {
    const answers = await Promise.all(
      [1, 2, 3].map(() => create(KEY).expect(201)),
    );
    const ids = new Set(answers.map((answer) => (answer.body as Todo).id));
    expect(ids.size).toBe(1);
    expect(await todosOf(TEST_USER)).toHaveLength(1);
  });

  it('keeps writes without a key as before: two sends, two quests', async () => {
    await create(null).expect(201);
    await create(null).expect(201);
    expect(await todosOf(TEST_USER)).toHaveLength(2);
  });

  it('keeps people apart: the same key creates for each their own quest', async () => {
    const mine = await create(KEY).expect(201);
    const theirs = await asOther(anonymous(server).post('/todos'))
      .set('Idempotency-Key', KEY)
      .send({ ...quest, title: 'Milch' })
      .expect(201);
    expect((theirs.body as Todo).id).not.toBe((mine.body as Todo).id);
    expect((theirs.body as Todo).title).toBe('Milch');
    expect((await todosOf(TEST_USER)).map((todo) => todo.title)).toEqual([
      'Brot kaufen',
    ]);
    expect((await todosOf(OTHER_USER)).map((todo) => todo.title)).toEqual([
      'Milch',
    ]);
    // A repeat of the other person still gets their own answer.
    const theirsAgain = await asOther(anonymous(server).post('/todos'))
      .set('Idempotency-Key', KEY)
      .send({ ...quest, title: 'Milch' })
      .expect(201);
    expect(theirsAgain.body).toEqual(theirs.body);
  });

  it('runs again after a failed try with the same key', async () => {
    await create(KEY, { scheduledDate: today }).expect(400);
    await create(KEY, { scheduledDate: today }).expect(400);
    expect(await todosOf(TEST_USER)).toHaveLength(0);
    await create(KEY).expect(201);
    expect(await todosOf(TEST_USER)).toHaveLength(1);
  });

  it('moves an appointment after the refused try once it is confirmed', async () => {
    const todo = (
      await create(null, { ...quest, timeOfDay: '09:30' }).expect(201)
    ).body as Todo;
    const tomorrow = addDays(today, 1);
    const move = (body: object) =>
      request(server)
        .post(`/todos/${todo.id}/reschedule`)
        .set('Idempotency-Key', KEY)
        .send(body);
    await move({ date: tomorrow }).expect(409);
    await move({ date: tomorrow, confirmFixed: true }).expect(200);
    await move({ date: tomorrow, confirmFixed: true }).expect(200);
  });

  it('refuses the key of one write for a different write', async () => {
    await create(KEY).expect(201);
    const refused = await create(KEY, { ...quest, title: 'Anders' }).expect(
      422,
    );
    expect(refused.body).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await todosOf(TEST_USER)).toHaveLength(1);
  });

  it('answers a repeated stopwatch start instead of refusing it', async () => {
    const todo = (await create(null).expect(201)).body as Todo;
    const start = () =>
      request(server)
        .post('/timers')
        .set('Idempotency-Key', KEY)
        .send({ kind: 'todo', targetId: todo.id });
    const first = await start().expect(201);
    const again = await start().expect(201);
    expect(again.body).toEqual(first.body);
  });

  it('forgets a key after a day', async () => {
    await create(KEY).expect(201);
    await db
      .getRepository(IdempotencyKeyEntity)
      .update(
        { userId: TEST_USER, key: KEY },
        { createdAt: new Date(Date.now() - KEY_LIFETIME_MS - 60_000) },
      );
    await create(KEY).expect(201);
    expect(await todosOf(TEST_USER)).toHaveLength(2);
  });

  it('refuses a malformed key and creates nothing', async () => {
    await create('kurz').expect(400);
    expect(await todosOf(TEST_USER)).toHaveLength(0);
  });
});
