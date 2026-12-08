import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UserEntity } from '../src/auth/auth.entities';
import type {
  CampaignMomentResponse,
  CelebrationSettingsResponse,
  CelebrationsTodayResponse,
  ClaimMomentsResponse,
} from '../src/celebrations/celebration.dto';
import {
  CelebratedCampaignEntity,
  CelebratedDayEntity,
} from '../src/celebrations/celebration.entities';
import { Clock } from '../src/common/clock';
import { atWallClockMinutes, dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import type { DayPlannerResponseDto } from '../src/day-planner/dto/day-planner-response.dto';
import type { ReminderScheduleResponse } from '../src/reminders/reminder.dto';
import type { TodoResponseDto } from '../src/todos/dto/todo-response.dto';
import type { WeekReviewResponse } from '../src/week-review/week-review.dto';
import { WorkLogEntity } from '../src/work-logs/work-log.entity';
import anonymous from 'supertest';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
  TEST_USER,
} from './auth-fixture';
import { resetDatabase } from './reset-database';

const OTHER_USER = '66666666-6666-4666-8666-666666666666';

describe('Celebrations and the work goal (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource;
  let now: Date;
  const MONDAY = '2026-11-23';
  const setTime = (minutes: number, day = MONDAY) => {
    now = atWallClockMinutes(day, minutes);
  };
  const at = (h: number, m = 0, day = MONDAY) =>
    atWallClockMinutes(day, h * 60 + m);

  const today = async () =>
    (await request(server).get('/celebrations/today').expect(200))
      .body as CelebrationsTodayResponse;
  const claim = async (occasions: string[]) =>
    (
      await request(server)
        .post('/celebrations/claim')
        .send({ occasions })
        .expect(200)
    ).body as ClaimMomentsResponse;
  const settings = async () =>
    (await request(server).get('/celebrations/settings').expect(200))
      .body as CelebrationSettingsResponse;
  const save = (body: object) =>
    request(server).put('/celebrations/settings').send(body);
  const todo = async (body: object) =>
    (await request(server).post('/todos').send(body).expect(201))
      .body as TodoResponseDto;
  const complete = (id: number, completed = true) =>
    request(server).patch(`/todos/${id}`).send({ completed }).expect(200);
  /** A stretch on a quest without a day, so Heute's list stays as it is. */
  const log = async (from: Date, to: Date, userId = TEST_USER) => {
    const [{ id }] = await db.query<{ id: number }[]>(
      `INSERT INTO todos ("userId", title) VALUES ($1, 'Arbeit') RETURNING id`,
      [userId],
    );
    await db.getRepository(WorkLogEntity).save({
      userId,
      todoId: id,
      occurrenceId: null,
      title: 'Arbeit',
      startedAt: from,
      endedAt: to,
      source: 'manual' as const,
    });
  };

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
    await db.getRepository(UserEntity).save({
      id: OTHER_USER,
      email: 'feiern-other@example.test',
      passwordHash: 'x',
      verifiedAt: new Date(),
    });
  });
  beforeEach(async () => {
    setTime(10 * 60);
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
  });
  afterAll(() => app.close());

  it('needs a session', async () => {
    await anonymous(server).get('/celebrations/today').expect(401);
    await anonymous(server).get('/celebrations/settings').expect(401);
  });

  it('starts with every moment on, no goal, and suggests one from the work hours', async () => {
    await request(server)
      .put('/nudge-settings')
      .send({
        workHours: [
          { weekday: 'friday', from: '13:00', to: '16:00' },
          { weekday: 'monday', from: '09:00', to: '17:00' },
        ],
      })
      .expect(200);
    expect(await settings()).toEqual({
      dayDone: true,
      workGoalReached: true,
      campaignDone: true,
      workGoalNotification: true,
      workGoals: null,
      suggestedWorkGoals: [
        { weekday: 'monday', minutes: 480 },
        { weekday: 'friday', minutes: 180 },
      ],
    });
    const saved = (
      await save({
        workGoals: [
          { weekday: 'saturday', minutes: 60 },
          { weekday: 'monday', minutes: 240 },
        ],
        workGoalNotification: false,
      }).expect(200)
    ).body as CelebrationSettingsResponse;
    expect(saved.workGoals).toEqual([
      { weekday: 'monday', minutes: 240 },
      { weekday: 'saturday', minutes: 60 },
    ]);
    expect(saved.workGoalNotification).toBe(false);
    expect(saved.dayDone).toBe(true);
  });

  it('refuses two goals on a weekday, a goal over a day and unknown occasions', async () => {
    await save({
      workGoals: [
        { weekday: 'monday', minutes: 60 },
        { weekday: 'monday', minutes: 90 },
      ],
    }).expect(400);
    await save({ workGoals: [{ weekday: 'monday', minutes: 1441 }] }).expect(
      400,
    );
    await save({ workGoals: [{ weekday: 'monday', minutes: 0 }] }).expect(400);
    await save({ workGoals: [{ weekday: 'monday', minutes: 7.5 }] }).expect(
      400,
    );
    // Any whole minute is a goal, not only half hours.
    await save({ workGoals: [{ weekday: 'monday', minutes: 225 }] }).expect(
      200,
    );
    await request(server)
      .post('/celebrations/claim')
      .send({ occasions: ['campaign'] })
      .expect(400);
  });

  it('celebrates a day done once, also after a tick was taken back', async () => {
    const first = await todo({ title: 'Einkaufen', scheduledDate: MONDAY });
    const second = await todo({ title: 'Lesen', scheduledDate: MONDAY });
    // Left over from last week: does not keep the day from being done.
    await todo({ title: 'Alt', scheduledDate: '2026-11-20' });

    expect((await today()).day).toEqual({ kind: 'open' });
    await complete(first.id);
    expect((await claim(['day'])).claimed).toEqual([]);
    await complete(second.id);
    expect((await today()).day).toEqual({ kind: 'due' });

    const claimed = await claim(['day']);
    expect(claimed.claimed).toEqual(['day']);
    expect(claimed.today.day).toEqual({ kind: 'shown' });
    expect((await claim(['day'])).claimed).toEqual([]);

    await complete(second.id, false);
    expect((await today()).day).toEqual({ kind: 'shown' });
    await complete(second.id);
    expect((await claim(['day'])).claimed).toEqual([]);
  });

  it('does not count a quest without a day as planned for today', async () => {
    const loose = await todo({ title: 'Irgendwann' });
    await complete(loose.id);
    expect((await today()).day).toEqual({
      kind: 'off',
      reason: 'nothing-planned',
    });
    expect((await claim(['day'])).claimed).toEqual([]);

    const planned = await todo({ title: 'Heute', scheduledDate: MONDAY });
    expect((await today()).day).toEqual({ kind: 'open' });
    await complete(planned.id);
    expect((await today()).day).toEqual({ kind: 'due' });
  });

  it('gives a moment to only one of two devices claiming at once', async () => {
    const quest = await todo({ title: 'Eins', scheduledDate: MONDAY });
    await complete(quest.id);
    const answers = await Promise.all([claim(['day']), claim(['day'])]);
    expect(answers.flatMap((answer) => answer.claimed)).toEqual(['day']);
    expect(await db.getRepository(CelebratedDayEntity).count()).toBe(1);
  });

  it('reaches the work goal with any measured time and rests on a day off', async () => {
    await save({ workGoals: [{ weekday: 'monday', minutes: 90 }] }).expect(200);
    await log(at(8), at(9));
    let state = await today();
    expect(state.workGoal).toEqual({ kind: 'open' });
    expect(state.goal).toEqual({
      minutes: 90,
      workedMinutes: 60,
      remainingMilliseconds: null,
    });
    const heute = (await request(server).get('/day-planner/today').expect(200))
      .body as DayPlannerResponseDto;
    expect(heute.workGoal).toEqual(state.goal);

    await log(at(9), at(9, 30));
    state = await today();
    expect(state.workGoal).toEqual({ kind: 'due' });
    expect(state.openToday).toBe(0);

    await request(server).post('/nudges/day-off').expect(200);
    state = await today();
    expect(state.goal).toBeNull();
    expect(state.workGoal).toEqual({ kind: 'off', reason: 'day-off' });
  });

  it('claims day and work goal together for one moment', async () => {
    await save({ workGoals: [{ weekday: 'monday', minutes: 30 }] }).expect(200);
    const quest = await todo({ title: 'Eins', scheduledDate: MONDAY });
    await complete(quest.id);
    await log(at(8), at(9));
    const answer = await claim(['day', 'work-goal']);
    expect(answer.claimed.sort()).toEqual(['day', 'work-goal']);
  });

  it('says nothing for a moment switched off', async () => {
    await save({ dayDone: false }).expect(200);
    const quest = await todo({ title: 'Eins', scheduledDate: MONDAY });
    await complete(quest.id);
    expect((await today()).day).toEqual({
      kind: 'off',
      reason: 'switched-off',
    });
    expect((await claim(['day'])).claimed).toEqual([]);
  });

  it("keeps another person's goals and marks apart", async () => {
    await save({ workGoals: [{ weekday: 'monday', minutes: 30 }] }).expect(200);
    // The other person celebrated today and worked a lot: nothing of it counts here.
    await db
      .getRepository(CelebratedDayEntity)
      .save({ userId: OTHER_USER, date: MONDAY, occasion: 'work-goal' });
    await log(at(6), at(9), OTHER_USER);
    expect((await today()).workGoal).toEqual({ kind: 'open' });
    await log(at(8), at(9));
    expect((await claim(['work-goal'])).claimed).toEqual(['work-goal']);
  });

  it('celebrates a completed campaign once, with its look back', async () => {
    const campaign = await todo({ title: 'Buch', why: 'Weil ich es will' });
    const step = await todo({ title: 'Kapitel 1', parentId: campaign.id });
    await todo({ title: 'Kapitel 2', parentId: campaign.id });
    await db.getRepository(WorkLogEntity).save({
      userId: TEST_USER,
      todoId: step.id,
      occurrenceId: null,
      title: 'Kapitel 1',
      startedAt: at(8),
      endedAt: at(9, 30),
      source: 'manual' as const,
    });

    await request(server)
      .post(`/celebrations/campaigns/${campaign.id}`)
      .expect(409);
    await complete(step.id);
    await complete(campaign.id);

    const first = (
      await request(server)
        .post(`/celebrations/campaigns/${campaign.id}`)
        .expect(200)
    ).body as CampaignMomentResponse;
    expect(first).toEqual({
      claimed: true,
      review: {
        campaign: {
          id: campaign.id,
          title: 'Buch',
          why: 'Weil ich es will',
          color: null,
          icon: null,
        },
        totalMinutes: 90,
        startDate: MONDAY,
        endDate: MONDAY,
        questsDone: 1,
      },
    });
    const again = (
      await request(server)
        .post(`/celebrations/campaigns/${campaign.id}`)
        .expect(200)
    ).body as CampaignMomentResponse;
    expect(again.claimed).toBe(false);
    await request(server)
      .get(`/celebrations/campaigns/${campaign.id}/review`)
      .expect(200);
  });

  it("never shows or claims another person's campaign", async () => {
    const foreign = await db.query<{ id: number }[]>(
      `INSERT INTO todos ("userId", title, completed, "completedAt")
       VALUES ($1, 'Fremd', true, now()) RETURNING id`,
      [OTHER_USER],
    );
    await request(server)
      .post(`/celebrations/campaigns/${foreign[0].id}`)
      .expect(404);
    await request(server)
      .get(`/celebrations/campaigns/${foreign[0].id}/review`)
      .expect(404);
    expect(await db.getRepository(CelebratedCampaignEntity).count()).toBe(0);
  });

  it('plans the phone’s note for the moment a running stopwatch reaches the goal', async () => {
    await save({ workGoals: [{ weekday: 'monday', minutes: 60 }] }).expect(200);
    const quest = await todo({ title: 'Schreiben', scheduledDate: MONDAY });
    await request(server)
      .post('/timers')
      .send({ kind: 'todo', targetId: quest.id })
      .expect(201);
    const schedule = (
      await request(server).get('/reminders/schedule').expect(200)
    ).body as ReminderScheduleResponse;
    const note = schedule.reminders.find(({ kind }) => kind === 'work-goal');
    expect(note).toMatchObject({
      key: `work-goal:${MONDAY}`,
      title: 'Arbeitsziel erreicht',
      body: '1 Std. geschafft, wie vorgenommen.',
      open: '/heute',
      dueAt: new Date(at(11).getTime() - 30_000).toISOString(),
    });
    expect((await today()).goal?.remainingMilliseconds).toBe(
      60 * 60_000 - 30_000,
    );

    // Shown in the app already: the phone has nothing more to say.
    setTime(11 * 60 + 5);
    expect((await claim(['work-goal'])).claimed).toEqual(['work-goal']);
    const later = (await request(server).get('/reminders/schedule').expect(200))
      .body as ReminderScheduleResponse;
    expect(later.reminders.map(({ kind }) => kind)).not.toContain('work-goal');
  });

  it('counts the week review’s days with the goal reached', async () => {
    await save({
      workGoals: [
        { weekday: 'monday', minutes: 60 },
        { weekday: 'tuesday', minutes: 60 },
        { weekday: 'wednesday', minutes: 60 },
      ],
    }).expect(200);
    await log(at(8), at(9));
    setTime(12 * 60, '2026-11-25');
    await log(at(8, 0, '2026-11-24'), at(8, 30, '2026-11-24'));
    const review = (
      await request(server).get(`/week-review?week=${MONDAY}`).expect(200)
    ).body as WeekReviewResponse;
    // Wednesday is not over and not reached yet: two days count.
    expect(review.workGoal).toEqual({ reached: 1, days: 2 });
  });
});
