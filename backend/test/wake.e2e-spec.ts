import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import anonymous from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { SessionEntity, UserEntity } from '../src/auth/auth.entities';
import { tokenHash } from '../src/auth/auth.crypto';
import { configureApp } from '../src/configure-app';
import { FcmTransport, type WakeResult } from '../src/wake/fcm.transport';
import { WakeTokenEntity } from '../src/wake/wake.entity';
import { WAKE_DEBOUNCE_MS, WakeService } from '../src/wake/wake.service';
import {
  authenticatedRequest,
  seedAuth,
  TEST_SESSION_TOKEN,
  TEST_USER,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

const OTHER_USER = '22222222-2222-4222-8222-222222222222';
const PHONE = 'phone-token:abc_DEF-123';
const PHONE_PAGE = 'page-on-the-phone';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Long enough for the debounced wake-up to go out. */
const afterWake = () => pause(WAKE_DEBOUNCE_MS + 400);

describe('Waking the phone (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let server: Server;
  const transport = {
    configured: true,
    send: jest.fn<Promise<WakeResult>, [string]>(),
  };
  const client = () => authenticatedRequest(server);
  /** As the page on the phone does: its own write names it. */
  const register = (clientId = PHONE_PAGE) =>
    client()
      .put('/wake/token')
      .set('X-Client-Id', clientId)
      .send({ token: PHONE, clientId })
      .expect(204);
  /** An immediate wake-up still reads the phones first: give it that long. */
  const sentTimes = async (times: number) => {
    for (let waited = 0; waited < WAKE_DEBOUNCE_MS / 2; waited += 25) {
      if (transport.send.mock.calls.length >= times) break;
      await pause(25);
    }
    expect(transport.send).toHaveBeenCalledTimes(times);
  };
  /** Any write: it tells the person's apps, and so their phones. */
  const write = (origin?: string) => {
    const test = client().post('/todos').send({ title: 'Irgendwas' });
    return (origin ? test.set('X-Client-Id', origin) : test).expect(201);
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FcmTransport)
      .useValue(transport)
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    server = app.getHttpServer() as Server;
  });
  beforeEach(async () => {
    await resetDatabase(db);
    await seedAuth(app);
    transport.send.mockReset().mockResolvedValue('sent');
  });
  afterAll(async () => {
    await app?.close();
  });

  it('keeps the token behind the session and out of every read', async () => {
    await anonymous(server)
      .put('/wake/token')
      .set('Origin', process.env.FRONTEND_URL!)
      .send({ token: PHONE })
      .expect(401);
    await client()
      .put('/wake/token')
      .send({ token: 'no spaces allowed' })
      .expect(400);
    await register();
    const [row] = await db.getRepository(WakeTokenEntity).find();
    expect(row.token).toBeUndefined();
    expect(row.tokenHash).toBe(tokenHash(PHONE));
    expect(row.sessionHash).toBe(tokenHash(TEST_SESSION_TOKEN));
  });

  it('wakes the phone once for several writes made elsewhere', async () => {
    await register();
    await write('the-pc');
    await write('the-pc');
    await write();
    await afterWake();
    expect(transport.send).toHaveBeenCalledTimes(1);
    expect(transport.send).toHaveBeenCalledWith(PHONE);
  });

  it('wakes the phone at once for the stopwatch, with what was waiting', async () => {
    await register();
    const quest = (await write('the-pc')).body as { id: number };
    const started = await client()
      .post('/timers')
      .set('X-Client-Id', 'the-pc')
      .send({ kind: 'todo', targetId: quest.id })
      .expect(201);
    await sentTimes(1);
    await afterWake();
    expect(transport.send).toHaveBeenCalledTimes(1);

    await client()
      .post(
        `/timers/${(started.body as { timer: { id: string } }).timer.id}/stop`,
      )
      .set('X-Client-Id', 'the-pc')
      .expect(201);
    await sentTimes(2);
  });

  it('does not wake the phone for what it did itself', async () => {
    await register();
    await write(PHONE_PAGE);
    await afterWake();
    expect(transport.send).not.toHaveBeenCalled();
  });

  it('stops after signing out or with a dead token', async () => {
    await register();
    transport.send.mockResolvedValue('gone');
    await write('the-pc');
    await afterWake();
    expect(await db.getRepository(WakeTokenEntity).count()).toBe(0);

    transport.send.mockResolvedValue('sent');
    await register();
    await client().post('/auth/logout').send({}).expect(204);
    expect(await db.getRepository(WakeTokenEntity).count()).toBe(0);
  });

  it("keeps another person's phone theirs while their session lives", async () => {
    const otherSession = tokenHash('o'.repeat(43));
    await db.getRepository(UserEntity).save({
      id: OTHER_USER,
      email: 'other@example.test',
      passwordHash: 'unused',
      verifiedAt: new Date(),
    });
    await db.getRepository(SessionEntity).save({
      hash: otherSession,
      userId: OTHER_USER,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    const wake = app.get(WakeService);
    await wake.register(OTHER_USER, otherSession, PHONE, null);

    await client().put('/wake/token').send({ token: PHONE }).expect(409);
    await write('the-pc');
    await afterWake();
    expect(transport.send).not.toHaveBeenCalled();

    // Their session ended: the phone now belongs to whoever signs in on it.
    await db
      .getRepository(SessionEntity)
      .update({ hash: otherSession }, { expiresAt: new Date(Date.now() - 1) });
    await register();
    const rows = await db.getRepository(WakeTokenEntity).find();
    expect(rows.map((row) => row.userId)).toEqual([TEST_USER]);
  });

  it('wakes no one of another person', async () => {
    await register();
    transport.send.mockClear();
    app.get(WakeService).changed(OTHER_USER, null);
    await afterWake();
    expect(transport.send).not.toHaveBeenCalled();
  });
});
