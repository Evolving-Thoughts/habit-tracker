import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UserEntity } from '../src/auth/auth.entities';
import {
  CalendarConnectionEntity,
  CalendarLinkEntity,
  CalendarSettingsEntity,
} from '../src/calendar/calendar.entities';
import {
  GoogleAccessRevokedError,
  GoogleCalendarClient,
  GoogleEvent,
  GoogleEventInput,
  GoogleEventMissingError,
  GoogleForbiddenError,
} from '../src/calendar/google-calendar.client';
import { Clock } from '../src/common/clock';
import { dayOf } from '../src/common/date/local-day';
import { configureApp } from '../src/configure-app';
import { HabitOccurrenceEntity } from '../src/habit-occurrences/entities/habit-occurrence.entity';
import { TodoEntity } from '../src/todos/entities/todo.entity';
import { WorkLogEntity } from '../src/work-logs/work-log.entity';
import {
  authenticatedRequest as request,
  seedAuth,
  SEEDED_AUTH_TABLES,
  TEST_USER,
} from './auth-fixture';
import { resetDatabase } from './reset-database';
import { holdUserLock, stillPending } from './user-lock';

const OWN = 'own-calendar';
const now = new Date('2026-10-30T06:00:00.000Z');

/** In-memory Google; `updated` moves on with every write. */
class FakeGoogle {
  calendars = new Map<string, GoogleEvent[]>();
  writes: string[] = [];
  /** Every write call with the calendar it went to. */
  calls: { method: 'insert' | 'patch' | 'delete'; calendarId: string }[] = [];
  revoked = false;
  withoutList = false;
  private tick = 0;
  private counter = 0;

  stamp(): string {
    this.tick += 1;
    return new Date(Date.now() + this.tick * 60_000).toISOString();
  }
  events(calendarId: string): GoogleEvent[] {
    return this.calendars.get(calendarId) ?? [];
  }
  add(calendarId: string, event: Partial<GoogleEvent>): GoogleEvent {
    this.counter += 1;
    const stored = {
      id: `event-${this.counter}`,
      updated: this.stamp(),
      ...event,
    };
    this.calendars.set(calendarId, [...this.events(calendarId), stored]);
    return stored;
  }
  configured = () => true;
  authUrl = (state: string) => `https://google.test/auth?state=${state}`;
  exchangeCode = () => Promise.resolve('refresh-secret');
  accessToken = () => {
    if (this.revoked) throw new GoogleAccessRevokedError();
    return Promise.resolve('access');
  };
  revoke = () => Promise.resolve();
  createCalendar = () => Promise.resolve(OWN);
  listCalendars = () =>
    this.withoutList
      ? Promise.reject(new GoogleForbiddenError())
      : Promise.resolve([
          { id: OWN, summary: 'Habit Tracker', selected: true },
          { id: 'primary', summary: 'Ich', primary: true, selected: true },
          { id: 'shared', summary: 'Gemeinsam', selected: true },
          { id: 'hidden', summary: 'Ausgeblendet' },
        ]);
  /** While set, reading this calendar waits until the gate opens. */
  gate: {
    calendarId: string;
    reached: () => void;
    open: Promise<void>;
  } | null = null;
  /** Holds the next reads of a calendar; `reached` says one is waiting. */
  holdReading(calendarId: string): {
    reached: Promise<void>;
    release: () => void;
  } {
    let reached!: () => void;
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => (reached = resolve));
    const open = new Promise<void>((resolve) => (release = resolve));
    this.gate = { calendarId, reached, open };
    return { reached: waiting, release };
  }
  /** A held read that, once released, finds the access withdrawn. */
  revokeHeldRead = false;
  listEvents = async (_token: string, calendarId: string) => {
    if (this.gate?.calendarId === calendarId) {
      const gate = this.gate;
      this.gate = null;
      gate.reached();
      await gate.open;
      if (this.revokeHeldRead) throw new GoogleAccessRevokedError();
    }
    return this.events(calendarId).map((event) => ({ ...event }));
  };
  insertEvent = (
    _token: string,
    calendarId: string,
    input: GoogleEventInput,
  ) => {
    this.writes.push(calendarId);
    this.calls.push({ method: 'insert', calendarId });
    return Promise.resolve({ ...this.add(calendarId, input) });
  };
  patchEvent = (
    _token: string,
    calendarId: string,
    eventId: string,
    input: GoogleEventInput,
  ) => {
    this.writes.push(calendarId);
    this.calls.push({ method: 'patch', calendarId });
    const event = this.events(calendarId).find((item) => item.id === eventId);
    if (!event) return Promise.reject(new GoogleEventMissingError());
    Object.assign(event, input, { updated: this.stamp() });
    return Promise.resolve({ ...event });
  };
  deleteEvent = (_token: string, calendarId: string, eventId: string) => {
    this.writes.push(calendarId);
    this.calls.push({ method: 'delete', calendarId });
    const event = this.events(calendarId).find((item) => item.id === eventId);
    if (!event) return Promise.reject(new GoogleEventMissingError());
    event.status = 'cancelled';
    return Promise.resolve();
  };
}

describe('Google calendar sync (e2e)', () => {
  let app: INestApplication, server: Server, db: DataSource, google: FakeGoogle;
  /** How far the server's clock has moved on from `now`, for stopwatches. */
  let shift = 0;

  const timed = (start: string, end: string) => ({
    start: { dateTime: start },
    end: { dateTime: end },
  });
  const sync = () => request(server).post('/calendar/google/sync').expect(204);
  const todos = () =>
    db.getRepository(TodoEntity).find({ order: { id: 'ASC' } });
  const connect = async (): Promise<void> => {
    const { url } = (
      await request(server).post('/calendar/google/connect').expect(200)
    ).body as { url: string };
    const state = new URL(url).searchParams.get('state')!;
    const callback = await request(server)
      .get(`/calendar/google/callback?code=abc&state=${state}`)
      .expect(302);
    expect(callback.headers.location).toContain('calendar=connected');
  };
  /** An appointment: only those have an event in Google. */
  const scheduledTodo = async (): Promise<number> =>
    (
      (
        await request(server)
          .post('/todos')
          .send({
            title: 'Bericht',
            scheduledDate: '2026-10-30',
            timeOfDay: '11:00',
            plannedDurationMinutes: 60,
          })
          .expect(201)
      ).body as { id: number }
    ).id;

  beforeAll(async () => {
    process.env.GOOGLE_TOKEN_KEY = Buffer.alloc(32, 7).toString('base64');
    google = new FakeGoogle();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue({
        now: () => new Date(now.getTime() + shift),
        today: () => dayOf(now),
      })
      .overrideProvider(GoogleCalendarClient)
      .useValue(google)
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    await seedAuth(app);
    server = app.getHttpServer() as Server;
    db = app.get(DataSource);
  });
  beforeEach(async () => {
    await resetDatabase(db, { keep: SEEDED_AUTH_TABLES });
    google.calendars.clear();
    google.writes = [];
    google.calls = [];
    google.revoked = false;
    google.withoutList = false;
    google.gate = null;
    google.revokeHeldRead = false;
    shift = 0;
  });
  afterAll(() => app.close());

  it('stores the token only encrypted and refuses a replayed state', async () => {
    const { url } = (
      await request(server).post('/calendar/google/connect').expect(200)
    ).body as { url: string };
    const state = new URL(url).searchParams.get('state')!;
    const path = `/calendar/google/callback?code=abc&state=${state}`;
    await request(server).get(path).expect(302);
    const replay = await request(server).get(path).expect(302);
    expect(replay.headers.location).toContain('calendar=failed');

    const [stored] = await db.getRepository(CalendarConnectionEntity).find();
    expect(stored.calendarId).toBe(OWN);
    expect(stored.refreshToken).not.toContain('refresh-secret');
  });

  it('writes a scheduled todo to the own calendar only and once', async () => {
    await connect();
    await scheduledTodo();
    await sync();
    await sync();

    expect(google.events(OWN)).toHaveLength(1);
    expect(google.events(OWN)[0].summary).toBe('Bericht');
    expect(new Set(google.writes)).toEqual(new Set([OWN]));
  });

  describe('quests dragged into the day calendar (docs/timebox.md)', () => {
    const OTHER = '33333333-3333-4333-8333-333333333333';
    const live = () =>
      google.events(OWN).filter((event) => event.status !== 'cancelled');
    const settings = (syncDraggedQuests: boolean) =>
      request(server)
        .put('/calendar/settings')
        .send({ syncDraggedQuests })
        .expect(200);
    /** "Putzen" planned for the day, then dragged onto 10:30. */
    const dragged = async (): Promise<number> => {
      const { id } = (
        await request(server)
          .post('/todos')
          .send({ title: 'Putzen', scheduledDate: '2026-10-30' })
          .expect(201)
      ).body as { id: number };
      await request(server)
        .patch(`/todos/${id}`)
        .send({
          scheduledDate: '2026-10-30',
          timeOfDay: '10:30',
          timeboxed: true,
        })
        .expect(200);
      return id;
    };

    it('stand in Google by default, leave it with the setting off and come back', async () => {
      await connect();
      expect(
        (await request(server).get('/calendar/settings').expect(200)).body,
      ).toEqual({ syncDraggedQuests: true });
      const id = await dragged();
      await scheduledTodo();
      await sync();
      expect(
        live()
          .map((event) => event.summary)
          .sort(),
      ).toEqual(['Bericht', 'Putzen']);
      expect(
        (await db.getRepository(TodoEntity).findOneByOrFail({ id })).timeboxed,
      ).toBe(true);

      await settings(false);
      await sync();
      // Only the dragged-in quest leaves; the appointment from the editor stays.
      expect(live().map((event) => event.summary)).toEqual(['Bericht']);
      const todo = await db.getRepository(TodoEntity).findOneByOrFail({ id });
      expect(todo).toMatchObject({
        timeOfDay: '10:30',
        scheduledDate: '2026-10-30',
      });

      await settings(true);
      await sync();
      expect(
        live()
          .map((event) => event.summary)
          .sort(),
      ).toEqual(['Bericht', 'Putzen']);
    });

    it("follows only the person's own setting", async () => {
      await db.getRepository(UserEntity).save({
        id: OTHER,
        email: 'timebox-other@example.test',
        passwordHash: 'x',
        verifiedAt: new Date(),
      });
      await db
        .getRepository(CalendarSettingsEntity)
        .insert({ userId: OTHER, syncDraggedQuests: false });
      await connect();
      await dragged();
      await sync();
      expect(live().map((event) => event.summary)).toEqual(['Putzen']);
      expect(
        (await request(server).get('/calendar/settings').expect(200)).body,
      ).toEqual({ syncDraggedQuests: true });
      await db.getRepository(UserEntity).delete({ id: OTHER });
    });
  });

  it('writes habit runs with a time and leaves others out', async () => {
    const habit = (title: string, timeOfDay?: string) =>
      request(server)
        .post('/habits')
        .send({
          title,
          timeOfDay,
          plannedDurationMinutes: 20,
          schedule: {
            type: 'interval',
            intervalDays: 1,
            missedOccurrencePolicy: 'carry_over',
          },
        })
        .expect(201);
    await connect();
    await habit('Laufen', '09:00');
    await habit('Lesen');
    await request(server).get('/day-planner/today').expect(200);
    await sync();

    expect(google.events(OWN).map((event) => event.summary)).toEqual([
      'Laufen',
    ]);
    expect(google.events(OWN)[0].start?.dateTime).toBe(
      '2026-10-30T08:00:00.000Z',
    );
  });

  it('turns a new event into an appointment and ignores all-day ones', async () => {
    await connect();
    google.add(OWN, {
      summary: 'Zahnarzt',
      ...timed('2026-10-30T12:00:00.000Z', '2026-10-30T12:45:00.000Z'),
    });
    google.add(OWN, {
      summary: 'Feiertag',
      start: { date: '2026-10-31' },
      end: { date: '2026-11-01' },
    });
    await sync();
    await sync();

    const all = await todos();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      title: 'Zahnarzt',
      scheduledDate: '2026-10-30',
      timeOfDay: '13:00',
      plannedDurationMinutes: 45,
    });
  });

  it('applies the newer change on both sides', async () => {
    await connect();
    const id = await scheduledTodo();
    await request(server)
      .put('/day-planner/order')
      .send({ items: [{ type: 'todo', id }] })
      .expect(204);
    const before = await db.getRepository(TodoEntity).findOneByOrFail({ id });
    expect(before.dayPosition).toBe(0);
    await sync();

    const [event] = google.events(OWN);
    Object.assign(event, {
      ...timed('2026-10-30T14:00:00.000Z', '2026-10-30T14:30:00.000Z'),
      updated: google.stamp(),
    });
    await sync();
    const moved = await db.getRepository(TodoEntity).findOneByOrFail({ id });
    expect(moved).toMatchObject({
      scheduledDate: '2026-10-30',
      timeOfDay: '15:00',
      dayPosition: null,
    });
    expect(moved.plannedDurationMinutes).toBe(30);

    await request(server)
      .patch(`/todos/${id}`)
      .send({ title: 'Bericht neu' })
      .expect(200);
    await sync();
    expect(google.events(OWN)[0].summary).toBe('Bericht neu');
  });

  it('lets a later local change win a conflict', async () => {
    await connect();
    const id = await scheduledTodo();
    await sync();

    const [event] = google.events(OWN);
    event.summary = 'Aus Google';
    event.updated = new Date(Date.now() - 3_600_000).toISOString();
    const link = await db.getRepository(CalendarLinkEntity).findOneByOrFail({
      todoId: id,
    });
    await db
      .getRepository(CalendarLinkEntity)
      .update(link.id, { remoteUpdatedAt: new Date(0) });
    await request(server)
      .patch(`/todos/${id}`)
      .send({ title: 'Aus der App' })
      .expect(200);
    await sync();

    expect(google.events(OWN)[0].summary).toBe('Aus der App');
    const stored = await db.getRepository(TodoEntity).findOneByOrFail({ id });
    expect(stored.title).toBe('Aus der App');
  });

  it('writes only appointments, and removes the event when the time goes', async () => {
    await connect();
    await request(server)
      .post('/todos')
      .send({ title: 'Irgendwann heute', scheduledDate: '2026-10-30' })
      .expect(201);
    const id = await scheduledTodo();
    await sync();
    expect(google.events(OWN).map((event) => event.summary)).toEqual([
      'Bericht',
    ]);

    await request(server)
      .patch(`/todos/${id}`)
      .send({ timeOfDay: null })
      .expect(200);
    await sync();
    expect(google.events(OWN)[0].status).toBe('cancelled');
    expect(await db.getRepository(CalendarLinkEntity).count()).toBe(0);
  });

  it('keeps the todo unplanned when its event is deleted in Google', async () => {
    await connect();
    const id = await scheduledTodo();
    await sync();
    google.events(OWN)[0].status = 'cancelled';
    await sync();

    const stored = await db.getRepository(TodoEntity).findOneByOrFail({ id });
    expect(stored).toMatchObject({ scheduledDate: null, timeOfDay: null });
    expect(await db.getRepository(CalendarLinkEntity).count()).toBe(0);
  });

  it('leaves a deleted fixed event as a todo that can still be completed', async () => {
    await connect();
    google.add(OWN, {
      summary: 'Zahnarzt',
      ...timed('2026-10-30T12:00:00.000Z', '2026-10-30T12:45:00.000Z'),
    });
    await sync();
    const [{ id }] = await todos();
    google.events(OWN)[0].status = 'cancelled';
    await sync();

    await request(server)
      .patch(`/todos/${id}`)
      .send({ completed: true })
      .expect(200);
  });

  it('keeps a run in place while its timer is open', async () => {
    await connect();
    await request(server)
      .post('/habits')
      .send({
        title: 'Laufen',
        timeOfDay: '09:00',
        plannedDurationMinutes: 20,
        schedule: {
          type: 'interval',
          intervalDays: 7,
          missedOccurrencePolicy: 'carry_over',
        },
      })
      .expect(201);
    await request(server).get('/day-planner/today').expect(200);
    await sync();
    const [occurrence] = await db.getRepository(HabitOccurrenceEntity).find();
    await request(server)
      .post('/timers')
      .send({ kind: 'occurrence', targetId: occurrence.id })
      .expect(201);

    Object.assign(google.events(OWN)[0], {
      ...timed('2026-10-31T08:00:00.000Z', '2026-10-31T08:20:00.000Z'),
      updated: google.stamp(),
    });
    await sync();

    const stored = await db
      .getRepository(HabitOccurrenceEntity)
      .findOneByOrFail({ id: occurrence.id });
    expect(stored.movedToDate).toBeNull();
  });

  it('does not move a run of a paused habit from Google', async () => {
    await connect();
    const { id: habitId } = (
      await request(server)
        .post('/habits')
        .send({
          title: 'Laufen',
          timeOfDay: '09:00',
          schedule: {
            type: 'interval',
            intervalDays: 7,
            missedOccurrencePolicy: 'carry_over',
          },
        })
        .expect(201)
    ).body as { id: number };
    await request(server).get('/day-planner/today').expect(200);
    await sync();
    const [occurrence] = await db.getRepository(HabitOccurrenceEntity).find();
    await request(server)
      .patch(`/habits/${habitId}`)
      .send({ isActive: false })
      .expect(200);
    // The same move through the app is refused.
    await request(server)
      .post(`/habit-occurrences/${occurrence.id}/reschedule`)
      .send({ date: '2026-10-31' })
      .expect(409);

    Object.assign(google.events(OWN)[0], {
      ...timed('2026-10-31T08:00:00.000Z', '2026-10-31T08:20:00.000Z'),
      updated: google.stamp(),
    });
    await sync();

    const stored = await db
      .getRepository(HabitOccurrenceEntity)
      .findOneByOrFail({ id: occurrence.id });
    expect(stored.movedToDate).toBeNull();
  });

  it('takes a quest moved in Google out of the Questlog', async () => {
    await connect();
    const id = await scheduledTodo();
    await sync();
    // Back into the Questlog in the app; Google moves it later.
    await request(server)
      .patch(`/todos/${id}`)
      .send({ scheduledDate: null })
      .expect(200);
    const unplanned = await db
      .getRepository(TodoEntity)
      .findOneByOrFail({ id });
    expect(unplanned.backlogPosition).not.toBeNull();
    Object.assign(google.events(OWN)[0], {
      ...timed('2026-10-31T09:00:00.000Z', '2026-10-31T09:30:00.000Z'),
      updated: google.stamp(),
    });
    await sync();

    const moved = await db.getRepository(TodoEntity).findOneByOrFail({ id });
    expect(moved).toMatchObject({
      scheduledDate: '2026-10-31',
      timeOfDay: '10:00',
      backlogPosition: null,
      dayPosition: null,
    });
    const backlog = (await request(server).get('/todos/backlog').expect(200))
      .body as { id: number }[];
    expect(backlog.map((todo) => todo.id)).not.toContain(id);
  });

  it('deletes the event when the todo is deleted in the app', async () => {
    await connect();
    const id = await scheduledTodo();
    await sync();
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
    await sync();

    expect(google.events(OWN)[0].status).toBe('cancelled');
  });

  it('shows main calendar events without writing to that calendar', async () => {
    await connect();
    google.add('primary', {
      summary: 'Besprechung',
      ...timed('2026-10-30T08:00:00.000Z', '2026-10-30T09:00:00.000Z'),
    });
    google.add('primary', {
      summary: 'Nur Info',
      transparency: 'transparent',
      ...timed('2026-10-30T10:00:00.000Z', '2026-10-30T11:00:00.000Z'),
    });
    await sync();

    const planner = await request(server).get('/day-planner/today').expect(200);
    expect(
      (planner.body as { externalEvents: { title: string }[] }).externalEvents,
    ).toHaveLength(2);
    expect(google.writes).not.toContain('primary');

    const month = await request(server)
      .get('/history?date=2026-10-30&view=month')
      .expect(200);
    const { days } = month.body as {
      days: { date: string; external?: { title: string }[] }[];
    };
    expect(
      days.find((day) => day.date === '2026-10-30')?.external,
    ).toHaveLength(2);
  });

  it('keeps the place an event was sorted into across syncs', async () => {
    await connect();
    google.add('primary', {
      summary: 'Besprechung',
      ...timed('2026-10-30T08:00:00.000Z', '2026-10-30T09:00:00.000Z'),
    });
    await sync();
    type Planner = {
      externalEvents: {
        id: number;
        title: string;
        dayPosition: number | null;
      }[];
    };
    const read = async () =>
      (
        (await request(server).get('/day-planner/today').expect(200))
          .body as Planner
      ).externalEvents;
    const [event] = await read();
    expect(event.dayPosition).toBeNull();
    const todo = await request(server)
      .post('/todos')
      .send({ title: 'Bewerbung', scheduledDate: '2026-10-30' })
      .expect(201);

    await request(server)
      .put('/day-planner/order')
      .send({
        items: [
          { type: 'todo', id: (todo.body as { id: number }).id },
          { type: 'event', id: event.id },
        ],
      })
      .expect(204);
    expect((await read())[0].dayPosition).toBe(1);
    // The Plan shows it at the same place, as an entry of the day.
    const plan = await request(server)
      .get('/day-planner/plan?from=2026-10-30&days=1')
      .expect(200);
    expect(
      (
        plan.body as {
          days: { entries: { type: string; title: string }[] }[];
        }
      ).days[0].entries.map(({ type, title }) => [type, title]),
    ).toEqual([
      ['todo', 'Bewerbung'],
      ['event', 'Besprechung'],
    ]);

    // A sync keeps the row: same id, same place.
    await sync();
    expect(await read()).toEqual([
      expect.objectContaining({ id: event.id, dayPosition: 1 }),
    ]);
    // An id that is not the user's event is not found, and nothing is written.
    await request(server)
      .put('/day-planner/order')
      .send({
        items: [
          { type: 'event', id: event.id },
          { type: 'event', id: 2147483647 },
        ],
      })
      .expect(404);
    expect((await read())[0].dayPosition).toBe(1);
  });

  it('ticks an event off in the app only, and keeps the tick across syncs', async () => {
    await connect();
    google.add('primary', {
      summary: 'Vermittlungsgespräch',
      ...timed('2026-10-30T07:00:00.000Z', '2026-10-30T08:00:00.000Z'),
    });
    await sync();
    type Planner = {
      externalEvents: { id: number; title: string; done: boolean }[];
    };
    const read = async () =>
      (
        (await request(server).get('/day-planner/today').expect(200))
          .body as Planner
      ).externalEvents;
    const [event] = await read();
    expect(event.done).toBe(false);
    const writesBefore = google.writes.length;

    await request(server)
      .put(`/day-planner/events/${event.id}/done`)
      .send({ done: true })
      .expect(204);
    expect((await read())[0].done).toBe(true);
    // The Plan lists it as done; Google heard nothing of it.
    const plan = await request(server)
      .get('/day-planner/plan?from=2026-10-30&days=1')
      .expect(200);
    expect(
      (
        plan.body as { days: { entries: { type: string; status: string }[] }[] }
      ).days[0].entries.map(({ type, status }) => [type, status]),
    ).toEqual([['event', 'completed']]);
    expect(google.writes).toHaveLength(writesBefore);

    // A sync keeps the row and its tick.
    await sync();
    const [again] = await read();
    expect(again).toMatchObject({ id: event.id, done: true });
    await request(server)
      .put(`/day-planner/events/${again.id}/done`)
      .send({ done: false })
      .expect(204);
    expect((await read())[0].done).toBe(false);

    // Only true or false; a gone row or another user's is not found.
    await request(server)
      .put(`/day-planner/events/${again.id}/done`)
      .send({ done: 'ja' })
      .expect(400);
    await request(server)
      .put('/day-planner/events/2147483647/done')
      .send({ done: true })
      .expect(404);
  });

  describe('external events keep their identity', () => {
    type Event = {
      id: number;
      title: string;
      start: string;
      done: boolean;
      dayPosition: number | null;
    };
    const read = async (): Promise<Event[]> =>
      (
        (await request(server).get('/day-planner/today').expect(200)).body as {
          externalEvents: Event[];
        }
      ).externalEvents;
    const tick = (id: number, done = true) =>
      request(server).put(`/day-planner/events/${id}/done`).send({ done });
    const meeting = (summary: string, start: string, end: string) =>
      google.add('primary', { summary, ...timed(start, end) });

    it('a ticked external event keeps its id and its tick across a sync', async () => {
      await connect();
      const renamed = meeting(
        'Vermittlung',
        '2026-10-30T07:00:00.000Z',
        '2026-10-30T08:00:00.000Z',
      );
      await sync();
      const [event] = await read();
      await tick(event.id).expect(204);

      renamed.summary = 'Vermittlung (Raum 2)';
      renamed.updated = google.stamp();
      await sync();
      await sync();

      expect(await read()).toEqual([
        expect.objectContaining({
          id: event.id,
          title: 'Vermittlung (Raum 2)',
          done: true,
        }),
      ]);
    });

    it('an event moved in Google keeps its id and place', async () => {
      await connect();
      const moving = meeting(
        'Besprechung',
        '2026-10-30T08:00:00.000Z',
        '2026-10-30T09:00:00.000Z',
      );
      await sync();
      const [event] = await read();
      const todo = await request(server)
        .post('/todos')
        .send({ title: 'Bewerbung', scheduledDate: '2026-10-30' })
        .expect(201);
      await request(server)
        .put('/day-planner/order')
        .send({
          items: [
            { type: 'todo', id: (todo.body as { id: number }).id },
            { type: 'event', id: event.id },
          ],
        })
        .expect(204);

      Object.assign(moving, {
        ...timed('2026-10-30T12:00:00.000Z', '2026-10-30T13:30:00.000Z'),
        updated: google.stamp(),
      });
      await sync();

      expect(await read()).toEqual([
        expect.objectContaining({
          id: event.id,
          start: '2026-10-30T12:00:00.000Z',
          dayPosition: 1,
        }),
      ]);
    });

    it('an event deleted in Google is removed', async () => {
      await connect();
      const leaving = meeting(
        'Abgesagt',
        '2026-10-30T08:00:00.000Z',
        '2026-10-30T09:00:00.000Z',
      );
      meeting('Bleibt', '2026-10-30T10:00:00.000Z', '2026-10-30T11:00:00.000Z');
      await sync();
      const before = await read();
      const gone = before.find(({ title }) => title === 'Abgesagt')!;
      const stays = before.find(({ title }) => title === 'Bleibt')!;

      leaving.status = 'cancelled';
      await sync();

      expect(await read()).toEqual([
        expect.objectContaining({ id: stays.id, title: 'Bleibt' }),
      ]);
      await tick(gone.id).expect(404);
      // Gone from the listing entirely is the same.
      google.calendars.set('primary', []);
      await sync();
      expect(await read()).toEqual([]);
    });

    it('a tick while a sync runs is not lost', async () => {
      await connect();
      meeting('Termin', '2026-10-30T08:00:00.000Z', '2026-10-30T09:00:00.000Z');
      await sync();
      const [event] = await read();

      // The sync is reading Google; the tick comes in meanwhile.
      const { reached, release } = google.holdReading('primary');
      const syncing = sync().then(() => undefined);
      await reached;
      await tick(event.id).expect(204);
      release();
      await syncing;

      expect(await read()).toEqual([
        expect.objectContaining({ id: event.id, done: true }),
      ]);
    });

    it('a tick waits for a change in progress', async () => {
      await connect();
      meeting('Termin', '2026-10-30T08:00:00.000Z', '2026-10-30T09:00:00.000Z');
      await sync();
      const [event] = await read();

      const releaseLock = await holdUserLock(db, TEST_USER);
      const ticking = tick(event.id)
        .expect(204)
        .then(() => undefined);
      try {
        expect(await stillPending(ticking, 300)).toBe(true);
      } finally {
        await releaseLock();
      }
      await ticking;
      expect((await read())[0].done).toBe(true);
    });
  });

  it('counts events by the time they occupy, not by their start', async () => {
    await connect();
    google.add('primary', {
      summary: 'Nacht',
      ...timed('2026-10-29T22:00:00.000Z', '2026-10-30T00:30:00.000Z'),
    });
    google.add('primary', {
      summary: 'Morgen',
      ...timed('2026-10-30T23:00:00.000Z', '2026-10-30T23:30:00.000Z'),
    });
    await sync();

    const planner = await request(server).get('/day-planner/today').expect(200);
    expect(
      (
        planner.body as { externalEvents: { title: string }[] }
      ).externalEvents.map(({ title }) => title),
    ).toEqual(['Nacht']);
  });

  it('reads all shown calendars and lists them', async () => {
    await connect();
    google.add('shared', {
      summary: 'Familie',
      ...timed('2026-10-30T08:00:00.000Z', '2026-10-30T09:00:00.000Z'),
    });
    google.add('hidden', {
      summary: 'Unsichtbar',
      ...timed('2026-10-30T12:00:00.000Z', '2026-10-30T13:00:00.000Z'),
    });
    await sync();

    const planner = await request(server).get('/day-planner/today').expect(200);
    expect(
      (planner.body as { externalEvents: { title: string }[] }).externalEvents,
    ).toEqual([expect.objectContaining({ title: 'Familie' })]);
    const status = await request(server).get('/calendar/google').expect(200);
    expect((status.body as { calendars: unknown[] }).calendars).toEqual([
      { id: 'primary', title: 'Ich', primary: true },
      { id: 'shared', title: 'Gemeinsam', primary: false },
    ]);
  });

  it('keeps reading the main calendar with an older token', async () => {
    await connect();
    google.withoutList = true;
    google.add('primary', {
      summary: 'Besprechung',
      ...timed('2026-10-30T08:00:00.000Z', '2026-10-30T09:00:00.000Z'),
    });
    await sync();

    const status = await request(server).get('/calendar/google').expect(200);
    expect(status.body).toMatchObject({ connected: true, needsConsent: true });
    const planner = await request(server).get('/day-planner/today').expect(200);
    expect(
      (planner.body as { externalEvents: unknown[] }).externalEvents,
    ).toHaveLength(1);
  });

  it('reports withdrawn access and offers reconnecting', async () => {
    await connect();
    google.revoked = true;
    await sync();

    const status = await request(server).get('/calendar/google').expect(200);
    expect(status.body).toMatchObject({ connected: false, revoked: true });
  });

  it('disconnecting removes links and copies but keeps todos', async () => {
    await connect();
    await scheduledTodo();
    await sync();
    await request(server).delete('/calendar/google').expect(204);

    expect(await db.getRepository(CalendarLinkEntity).count()).toBe(0);
    expect(await todos()).toHaveLength(1);
  });

  it('a sync that runs while disconnecting stores nothing afterwards', async () => {
    await connect();
    await scheduledTodo();
    await sync();
    const { reached, release } = google.holdReading('primary');
    const syncing = sync().then(() => undefined);
    await reached;
    await request(server).delete('/calendar/google').expect(204);
    release();
    await syncing;

    // The event of the own calendar is not taken over as a new appointment.
    expect(await todos()).toHaveLength(1);
    expect(await db.getRepository(CalendarLinkEntity).count()).toBe(0);
    expect(await db.getRepository(CalendarConnectionEntity).count()).toBe(0);
  });

  it('a sync of the old connection does not mark a new one as revoked', async () => {
    await connect();
    const connections = db.getRepository(CalendarConnectionEntity);
    const before = (await connections.find())[0].refreshToken;
    const { reached, release } = google.holdReading('primary');
    google.revokeHeldRead = true;
    const syncing = sync().then(() => undefined);
    await reached;
    const reconnecting = connect();
    while ((await connections.find())[0]?.refreshToken === before)
      await new Promise((resolve) => setTimeout(resolve, 20));
    release();
    await Promise.all([syncing, reconnecting]);

    const status = await request(server).get('/calendar/google').expect(200);
    expect(status.body).toMatchObject({ connected: true, revoked: false });
  });

  describe('Logbuch', () => {
    /** A quest without a day: it has no event of its own. */
    const quest = async (
      title = 'Schreiben',
      parentId?: number,
    ): Promise<number> =>
      (
        (
          await request(server)
            .post('/todos')
            .send({ title, parentId })
            .expect(201)
        ).body as { id: number }
      ).id;
    const addLog = async (
      todoId: number,
      startedAt: string,
      endedAt: string,
    ): Promise<number> =>
      (
        (
          await request(server)
            .post('/work-logs')
            .send({ kind: 'todo', targetId: todoId, startedAt, endedAt })
            .expect(201)
        ).body as { id: number }
      ).id;
    const correct = (log: number, startedAt: string, endedAt: string) =>
      request(server)
        .patch(`/work-logs/${log}`)
        .send({ startedAt, endedAt })
        .expect(200);
    const live = () =>
      google.events(OWN).filter((event) => event.status !== 'cancelled');
    const description = (event: GoogleEvent) =>
      (event as GoogleEvent & { description?: string }).description;

    it('writes a finished stretch of five minutes or more, not a shorter one', async () => {
      await connect();
      const id = await quest();
      await addLog(id, '2026-10-30T05:00:00.000Z', '2026-10-30T05:30:00.000Z');
      await addLog(id, '2026-10-30T05:40:00.000Z', '2026-10-30T05:44:59.000Z');
      await sync();
      await sync();

      // The quest itself has no time, so only the long stretch goes out.
      expect(google.events(OWN)).toHaveLength(1);
      const [event] = google.events(OWN);
      expect(event).toMatchObject({
        summary: 'Schreiben',
        start: { dateTime: '2026-10-30T05:00:00.000Z' },
        end: { dateTime: '2026-10-30T05:30:00.000Z' },
      });
      expect(description(event)).toBe('Logbuch · gemessene Arbeitszeit');
    });

    it('names the campaign of the stretch in the event', async () => {
      await connect();
      const chapter = await quest('Kapitel 1', await quest('Buch'));
      await addLog(
        chapter,
        '2026-10-30T05:00:00.000Z',
        '2026-10-30T05:30:00.000Z',
      );
      await sync();

      expect(description(google.events(OWN)[0])).toBe(
        'Logbuch · gemessene Arbeitszeit\nKampagne: Buch',
      );
    });

    it('moves the event with a correction and removes it with the log', async () => {
      await connect();
      const id = await quest();
      const log = await addLog(
        id,
        '2026-10-30T05:00:00.000Z',
        '2026-10-30T05:30:00.000Z',
      );
      const short = await addLog(
        id,
        '2026-10-30T04:00:00.000Z',
        '2026-10-30T04:20:00.000Z',
      );
      await sync();
      expect(live()).toHaveLength(2);

      await correct(
        log,
        '2026-10-30T05:10:00.000Z',
        '2026-10-30T05:50:00.000Z',
      );
      // An already exported event keeps following the corrected times.
      await correct(
        short,
        '2026-10-30T04:00:00.000Z',
        '2026-10-30T04:03:00.000Z',
      );
      await sync();
      expect(live()).toHaveLength(2);
      expect(live().map((event) => event.end?.dateTime)).toContain(
        '2026-10-30T04:03:00.000Z',
      );
      expect(
        live().find(
          (event) => event.end?.dateTime === '2026-10-30T05:50:00.000Z',
        ),
      ).toMatchObject({
        start: { dateTime: '2026-10-30T05:10:00.000Z' },
        end: { dateTime: '2026-10-30T05:50:00.000Z' },
      });

      await request(server).delete(`/work-logs/${log}`).expect(204);
      await request(server).delete(`/work-logs/${short}`).expect(204);
      await sync();
      expect(live()).toEqual([]);
      expect(await db.getRepository(CalendarLinkEntity).count()).toBe(0);
    });

    it('extends the event of a stopwatch block resumed within a minute', async () => {
      await connect();
      const id = await quest();
      const timer = (
        (
          await request(server)
            .post('/timers')
            .send({ kind: 'todo', targetId: id })
            .expect(201)
        ).body as { timer: { id: string } }
      ).timer.id;
      const step = (kind: string, minutes: number) => {
        shift += minutes * 60_000;
        return request(server)
          .post(`/timers/${timer}/${kind}`)
          .send({})
          .expect(201);
      };
      await step('pause', 10);
      await sync();
      expect(live()).toHaveLength(1);

      await step('resume', 0.5);
      await step('pause', 5);
      await sync();
      expect(google.calls.map((call) => call.method)).toEqual([
        'insert',
        'patch',
      ]);
      expect(live()[0]).toMatchObject({
        start: { dateTime: '2026-10-30T06:00:00.000Z' },
        end: { dateTime: '2026-10-30T06:15:30.000Z' },
      });
    });

    it('never takes a change from Google and does not bring a deleted event back', async () => {
      await connect();
      const id = await quest();
      const log = await addLog(
        id,
        '2026-10-30T05:00:00.000Z',
        '2026-10-30T05:30:00.000Z',
      );
      await sync();
      const before = await db
        .getRepository(WorkLogEntity)
        .findOneByOrFail({ id: log });
      const calls = google.calls.length;

      Object.assign(google.events(OWN)[0], {
        summary: 'Umbenannt in Google',
        ...timed('2026-10-30T09:00:00.000Z', '2026-10-30T10:00:00.000Z'),
        updated: google.stamp(),
      });
      await sync();
      expect(
        await db.getRepository(WorkLogEntity).findOneByOrFail({ id: log }),
      ).toEqual(before);
      expect((await todos()).map((todo) => todo.title)).toEqual(['Schreiben']);
      expect(google.calls).toHaveLength(calls);

      google.events(OWN)[0].status = 'cancelled';
      await sync();
      await sync();
      expect(live()).toEqual([]);
      expect(google.calls).toHaveLength(calls);

      // A later correction does not write it again either.
      await correct(
        log,
        '2026-10-30T05:05:00.000Z',
        '2026-10-30T05:30:00.000Z',
      );
      await sync();
      expect(google.calls).toHaveLength(calls);

      // Once the log is gone, so is its link, without a call.
      await request(server).delete(`/work-logs/${log}`).expect(204);
      await sync();
      expect(await db.getRepository(CalendarLinkEntity).count()).toBe(0);
      expect(google.calls).toHaveLength(calls);
    });

    it('keeps an event deleted in Google outside the read window deleted', async () => {
      await connect();
      const id = await quest();
      const log = await addLog(
        id,
        '2026-10-30T05:00:00.000Z',
        '2026-10-30T05:30:00.000Z',
      );
      await sync();
      // Gone without a trace, like a past event the sync no longer reads.
      google.calendars.set(OWN, []);
      await correct(
        log,
        '2026-10-30T05:05:00.000Z',
        '2026-10-30T05:30:00.000Z',
      );
      await sync();
      await sync();

      expect(google.events(OWN)).toEqual([]);
      expect(
        await db.getRepository(CalendarLinkEntity).findOneByOrFail({
          workLogId: log,
        }),
      ).toMatchObject({ suppressed: true });
    });

    it('does not adopt a Logbuch event that lost its link as a quest', async () => {
      await connect();
      const id = await quest();
      await addLog(id, '2026-10-30T05:00:00.000Z', '2026-10-30T05:30:00.000Z');
      await sync();
      await db.getRepository(CalendarLinkEntity).clear();
      await sync();

      expect((await todos()).map((todo) => todo.title)).toEqual(['Schreiben']);
    });

    it('writes only into its own calendar, also with shared ones connected', async () => {
      await connect();
      google.add('shared', {
        summary: 'Familie',
        ...timed('2026-10-30T08:00:00.000Z', '2026-10-30T09:00:00.000Z'),
      });
      google.add('primary', {
        summary: 'Besprechung',
        ...timed('2026-10-30T10:00:00.000Z', '2026-10-30T11:00:00.000Z'),
      });
      const appointment = await scheduledTodo();
      const log = await addLog(
        await quest(),
        '2026-10-30T05:00:00.000Z',
        '2026-10-30T05:30:00.000Z',
      );
      await sync();
      await request(server)
        .patch(`/todos/${appointment}`)
        .send({ title: 'Bericht neu' })
        .expect(200);
      await correct(
        log,
        '2026-10-30T05:10:00.000Z',
        '2026-10-30T05:30:00.000Z',
      );
      await sync();
      await request(server)
        .patch(`/todos/${appointment}`)
        .send({ timeOfDay: null })
        .expect(200);
      await request(server).delete(`/work-logs/${log}`).expect(204);
      await sync();

      expect(google.calls.map(({ method }) => method).sort()).toEqual([
        'delete',
        'delete',
        'insert',
        'insert',
        'patch',
        'patch',
      ]);
      expect(google.calls.every(({ calendarId }) => calendarId === OWN)).toBe(
        true,
      );
      expect(google.events('shared')).toHaveLength(1);
      expect(google.events('primary')).toHaveLength(1);
    });
  });
});
