import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import anonymous from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { tokenHash } from '../src/auth/auth.crypto';
import { SessionEntity, UserEntity } from '../src/auth/auth.entities';
import { configureApp } from '../src/configure-app';
import type { HintsResponse } from '../src/hints/hint.dto';
import { HintAcknowledgementEntity } from '../src/hints/hint.entities';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
  TEST_USER,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

const OTHER_USER = '66666666-6666-4666-8666-666666666666';
const OTHER_TOKEN = 'b'.repeat(43);

describe('Hints from research (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;

  const state = async () =>
    (await request(server).get('/hints').expect(200)).body as HintsResponse;
  const acknowledge = (id: string) =>
    request(server).put(`/hints/${id}/acknowledgement`);
  /** The other person, signed in with a session of their own. */
  const other = (test: anonymous.Test) =>
    test
      .set('Origin', process.env.FRONTEND_URL!)
      .set('Content-Type', 'application/json')
      .set('Cookie', `habit_session=${OTHER_TOKEN}`);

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
      email: 'hints-other@example.test',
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

  it('needs a session', async () => {
    await anonymous(server).get('/hints').expect(401);
  });

  it('shows hints until switched off, nothing tapped away yet', async () => {
    expect(await state()).toEqual({ enabled: true, acknowledged: [] });
  });

  it('keeps "Verstanden" for good, once, in catalog order', async () => {
    await acknowledge('micro-break').expect(200);
    const answer = await acknowledge('cue-anchor').expect(200);
    expect(answer.body).toEqual({
      enabled: true,
      acknowledged: ['cue-anchor', 'micro-break'],
    });
    await acknowledge('cue-anchor').expect(200);
    expect(await db.getRepository(HintAcknowledgementEntity).count()).toBe(2);
    expect((await state()).acknowledged).toEqual(['cue-anchor', 'micro-break']);
  });

  it('lets a tapped hint show again', async () => {
    await acknowledge('fixed-time').expect(200);
    const answer = await request(server)
      .delete('/hints/fixed-time/acknowledgement')
      .expect(200);
    expect((answer.body as HintsResponse).acknowledged).toEqual([]);
    await request(server)
      .delete('/hints/fixed-time/acknowledgement')
      .expect(200);
  });

  it('switches all hints off and on, keeping what was tapped', async () => {
    await acknowledge('start-simple').expect(200);
    const off = await request(server)
      .put('/hint-settings')
      .send({ enabled: false })
      .expect(200);
    expect(off.body).toEqual({
      enabled: false,
      acknowledged: ['start-simple'],
    });
    expect(await state()).toEqual({
      enabled: false,
      acknowledged: ['start-simple'],
    });
    await request(server)
      .put('/hint-settings')
      .send({ enabled: true })
      .expect(200);
    expect((await state()).enabled).toBe(true);
  });

  it('refuses an unknown hint and a bad switch', async () => {
    await acknowledge('not-a-hint').expect(400);
    await request(server).put('/hint-settings').send({}).expect(400);
    await request(server)
      .put('/hint-settings')
      .send({ enabled: 'ja' })
      .expect(400);
  });

  it("keeps one person's hints apart from another's", async () => {
    await acknowledge('missed-day').expect(200);
    await request(server)
      .put('/hint-settings')
      .send({ enabled: false })
      .expect(200);

    const theirs = await other(anonymous(server).get('/hints')).expect(200);
    expect(theirs.body).toEqual({ enabled: true, acknowledged: [] });

    await other(
      anonymous(server).put('/hints/kind-restart/acknowledgement'),
    ).expect(200);
    await other(
      anonymous(server).delete('/hints/missed-day/acknowledgement'),
    ).expect(200);
    expect(await state()).toEqual({
      enabled: false,
      acknowledged: ['missed-day'],
    });
    const rows = await db
      .getRepository(HintAcknowledgementEntity)
      .findBy({ userId: TEST_USER });
    expect(rows.map((row) => row.hintId)).toEqual(['missed-day']);
  });
});
