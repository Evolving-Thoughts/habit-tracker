import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import type { WorkPlanResponse } from '../src/celebrations/celebration.dto';
import { Clock } from '../src/common/clock';
import { atWallClockMinutes, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type { NudgeSettingsResponse } from '../src/nudges/nudge.dto';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

describe('Arbeitszeit and work goal as one plan (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  const MONDAY = '2026-11-23';
  const TUESDAY = '2026-11-24';

  const plan = async () =>
    (await request(server).get('/work-plan').expect(200))
      .body as WorkPlanResponse;
  const save = (body: object) => request(server).put('/work-plan').send(body);
  const nudgeSettings = async () =>
    (await request(server).get('/nudge-settings').expect(200))
      .body as NudgeSettingsResponse;

  const workHours = [
    { weekday: 'tuesday', from: '10:00', to: '14:00' },
    { weekday: 'monday', from: '09:00', to: '17:00' },
  ];
  const workGoals = [
    { weekday: 'monday', minutes: 480, custom: false },
    { weekday: 'tuesday', minutes: 180, custom: true },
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
    now = atWallClockMinutes(MONDAY, 10 * 60);
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
  });
  afterAll(async () => {
    await app.close();
  });

  it('adds the nudges’ own hours as a column that starts empty', async () => {
    const [column] = await db.query<
      { is_nullable: string; column_default: string | null }[]
    >(
      `SELECT is_nullable, column_default FROM information_schema.columns
       WHERE table_name = 'nudge_settings' AND column_name = 'nudgeHours'`,
    );
    expect(column).toEqual({ is_nullable: 'YES', column_default: null });
  });

  it('is empty until set up', async () => {
    expect(await plan()).toEqual({ workHours: [], workGoals: null });
  });

  it('saves both at once, Monday first, and keeps which goals were typed', async () => {
    const saved = (await save({ workHours, workGoals }).expect(200))
      .body as WorkPlanResponse;
    expect(saved).toEqual({
      workHours: [
        { weekday: 'monday', from: '09:00', to: '17:00' },
        { weekday: 'tuesday', from: '10:00', to: '14:00' },
      ],
      workGoals,
    });
    expect(await plan()).toEqual(saved);
    // The nudges follow the Arbeitszeit until they get hours of their own.
    expect(await nudgeSettings()).toMatchObject({
      workHours: saved.workHours,
      nudgeHours: null,
    });
  });

  it('keeps the nudges’ own hours and switches when the Arbeitszeit changes', async () => {
    await request(server)
      .put('/nudge-settings')
      .send({
        nudgeHours: [{ weekday: 'friday', from: '08:00', to: '09:00' }],
        enabled: false,
      })
      .expect(200);
    await save({ workHours, workGoals }).expect(200);
    expect(await nudgeSettings()).toMatchObject({
      nudgeHours: [{ weekday: 'friday', from: '08:00', to: '09:00' }],
      enabled: false,
    });
  });

  it('changes the goals from today on; days that are over keep theirs', async () => {
    await save({ workHours, workGoals }).expect(200);
    now = atWallClockMinutes(TUESDAY, 9 * 60);
    await save({
      workHours,
      workGoals: [{ weekday: 'monday', minutes: 240, custom: true }],
    }).expect(200);
    const rows = await db.query<{ validFrom: string; goals: unknown }[]>(
      `SELECT "validFrom"::text AS "validFrom", goals FROM work_goals
       ORDER BY "validFrom"`,
    );
    expect(rows).toEqual([
      { validFrom: MONDAY, goals: workGoals },
      {
        validFrom: TUESDAY,
        goals: [{ weekday: 'monday', minutes: 240, custom: true }],
      },
    ]);
  });

  it('refuses hours that end before they begin, and stores nothing', async () => {
    await save({
      workHours: [{ weekday: 'monday', from: '17:00', to: '09:00' }],
      workGoals,
    }).expect(400);
    await save({
      workHours,
      workGoals: [...workGoals, { weekday: 'monday', minutes: 60 }],
    }).expect(400);
    expect(await plan()).toEqual({ workHours: [], workGoals: null });
  });
});
