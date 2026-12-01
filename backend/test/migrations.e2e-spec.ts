import { DataSource, MigrationInterface } from 'typeorm';
import { ENTITY_FILES } from '../src/database/data-source';
import { databaseOptions } from '../src/database/database.options';
import { Baseline1793522450873 } from '../src/database/migrations/1793522450873-Baseline';
import { WeeklyQuestTargets1796000000000 } from '../src/database/migrations/1796000000000-WeeklyQuestTargets';
import { ExternalEventIdentity1797200000000 } from '../src/database/migrations/1797200000000-ExternalEventIdentity';
import { OccurrenceStates1798000000000 } from '../src/database/migrations/1798000000000-OccurrenceStates';
import { HabitPause1798100000000 } from '../src/database/migrations/1798100000000-HabitPause';
import { TodoStates1798200000000 } from '../src/database/migrations/1798200000000-TodoStates';
import { ScheduleVersionOverlap1798300000000 } from '../src/database/migrations/1798300000000-ScheduleVersionOverlap';

const MIGRATION_DB = 'habit_tracker_migration_test';

describe('Migrations (e2e)', () => {
  const options = databaseOptions((key) => process.env[key]);
  const allMigrations = options.migrations as (new () => MigrationInterface)[];
  const admin = new DataSource(options);
  const target = (): DataSource =>
    new DataSource({
      ...options,
      database: MIGRATION_DB,
      entities: [ENTITY_FILES],
    });
  let db: DataSource;

  beforeAll(async () => {
    await admin.initialize();
  });
  beforeEach(async () => {
    await admin.query(`DROP DATABASE IF EXISTS ${MIGRATION_DB}`);
    await admin.query(`CREATE DATABASE ${MIGRATION_DB}`);
    db = target();
    await db.initialize();
  });
  afterEach(async () => {
    await db.destroy();
  });
  afterAll(async () => {
    await admin.query(`DROP DATABASE IF EXISTS ${MIGRATION_DB}`);
    await admin.destroy();
  });

  const remainingChanges = async (): Promise<string[]> =>
    (await db.driver.createSchemaBuilder().log()).upQueries.map(
      ({ query }) => query,
    );

  it('builds the full schema on an empty database', async () => {
    await db.runMigrations();
    expect(await remainingChanges()).toEqual([]);
  });

  it('moves the overall weekly goal into its history', async () => {
    // The schema just before the history: the goal is a column on users.
    const before = new DataSource({
      ...options,
      database: MIGRATION_DB,
      migrations: allMigrations.slice(
        0,
        allMigrations.indexOf(WeeklyQuestTargets1796000000000),
      ),
    });
    await before.initialize();
    await before.runMigrations();
    const [{ id: withGoal }] = await before.query<{ id: string }[]>(
      `INSERT INTO users (email, "passwordHash", "weeklyQuestTargetMinutes")
       VALUES ('ziel@example.test', 'x', 1200) RETURNING id`,
    );
    await before.query(
      `INSERT INTO users (email, "passwordHash") VALUES ('ohne@example.test', 'x')`,
    );
    await before.destroy();

    expect((await db.runMigrations()).map(({ name }) => name)).toContain(
      'WeeklyQuestTargets1796000000000',
    );
    expect(await remainingChanges()).toEqual([]);
    // One row from long ago carries the goal; no goal needs no row.
    expect(
      await db.query(
        `SELECT "userId", "validFrom"::text AS "validFrom", minutes
         FROM weekly_quest_targets`,
      ),
    ).toEqual([{ userId: withGoal, validFrom: '2000-01-03', minutes: 1200 }]);
  });

  it('keeps one row per Google event, the one with its tick or place', async () => {
    // The schema just before: every sync replaced the rows.
    const before = new DataSource({
      ...options,
      database: MIGRATION_DB,
      migrations: allMigrations.slice(
        0,
        allMigrations.indexOf(ExternalEventIdentity1797200000000),
      ),
    });
    await before.initialize();
    await before.runMigrations();
    const [{ id: userId }] = await before.query<{ id: string }[]>(
      `INSERT INTO users (email, "passwordHash")
       VALUES ('termine@example.test', 'x') RETURNING id`,
    );
    const insert = (
      calendarId: string,
      eventId: string,
      title: string,
      dayPosition: number | null,
      doneAt: string | null,
    ) =>
      before.query(
        `INSERT INTO external_events
           ("userId", "calendarId", "eventId", title, start, "end",
            "dayPosition", "doneAt")
         VALUES ($1, $2, $3, $4, '2026-11-20T08:00:00Z',
                 '2026-11-20T09:00:00Z', $5, $6)`,
        [userId, calendarId, eventId, title, dayPosition, doneAt],
      );
    await insert('primary', 'a', 'a, plain', null, null);
    await insert('primary', 'a', 'a, ticked', 3, '2026-11-20T10:00:00Z');
    await insert('primary', 'a', 'a, placed', 2, null);
    await insert('primary', 'b', 'b, first', null, null);
    await insert('primary', 'b', 'b, second', null, null);
    await insert('shared', 'a', 'a in another calendar', null, null);
    await insert('primary', '', 'from before ids', null, null);
    await insert('primary', '', 'also from before', null, null);
    await before.destroy();

    expect((await db.runMigrations()).map(({ name }) => name)).toContain(
      'ExternalEventIdentity1797200000000',
    );
    expect(await remainingChanges()).toEqual([]);
    expect(
      (
        await db.query<{ title: string }[]>(
          `SELECT title FROM external_events ORDER BY id`,
        )
      ).map(({ title }) => title),
    ).toEqual([
      'a, ticked',
      'b, first',
      'a in another calendar',
      'from before ids',
      'also from before',
    ]);
    await expect(
      db.query(
        `INSERT INTO external_events
           ("userId", "calendarId", "eventId", title, start, "end")
         VALUES ($1, 'primary', 'b', 'again', now(), now())`,
        [userId],
      ),
    ).rejects.toThrow();
  });

  it('adopts a database from before migrations and converts its data', async () => {
    // Such a database has the baseline schema but no record of a migration.
    const before = new DataSource({
      ...options,
      database: MIGRATION_DB,
      migrations: [Baseline1793522450873],
    });
    await before.initialize();
    await before.runMigrations();
    await before.query('DELETE FROM migrations');
    await before.destroy();

    const [{ id }] = await db.query<{ id: string }[]>(
      `INSERT INTO users (email, "passwordHash") VALUES ('a@example.test', 'x')
       RETURNING id`,
    );
    const [{ id: root }] = await db.query<{ id: number }[]>(
      `INSERT INTO todos ("userId", title, "scheduledAt", "isFixed")
       VALUES ($1, 'Termin', '2026-03-10T09:30:00Z', true) RETURNING id`,
      [id],
    );
    await db.query(
      `INSERT INTO todos ("userId", title, "parentId", "scheduledAt")
       VALUES ($1, 'Spät am Abend', $2, '2026-03-10T23:30:00Z'),
              ($1, 'Ohne Tag', $2, NULL)`,
      [id, root],
    );

    // One timer of each kind the countdown model knew.
    await db.query(
      `INSERT INTO timers
         ("userId", "todoId", title, state, "durationMinutes",
          "remainingMilliseconds", "endsAt", "segmentStartedAt", "finishedAt")
       VALUES
         ($1, $2, 'Pausiert', 'paused', 30, 600000, NULL, NULL, NULL),
         ($1, $2, 'Abgelaufen', 'finished', 10, 0, NULL, NULL, '2026-03-10T09:00:00Z'),
         ($1, $2, 'Gestoppt', 'stopped', 5, 240000, NULL, NULL, NULL)`,
      [id, root],
    );

    // A snapshot that still counted the campaign itself.
    await db.query(
      `INSERT INTO goal_snapshots
         ("userId", "rootTodoId", date, "doneCount", "totalCount",
          "doneMinutes", "totalMinutes")
       VALUES ($1, $2, '2026-03-09', 1, 3, 0, 0)`,
      [id, root],
    );

    const applied = await db.runMigrations();

    expect(applied).toHaveLength(allMigrations.length);
    expect(await remainingChanges()).toEqual([]);
    // Progress no longer counts the campaign: the old rows are gone.
    expect(await db.query('SELECT id FROM goal_snapshots')).toEqual([]);

    expect(
      await db.query(
        `SELECT title, state, "targetMinutes", "elapsedMilliseconds",
                "targetReachedAt" IS NOT NULL AS reached
         FROM timers ORDER BY "createdAt", title`,
      ),
    ).toEqual(
      expect.arrayContaining([
        // A paused countdown stays paused with the time already worked.
        {
          title: 'Pausiert',
          state: 'paused',
          targetMinutes: 30,
          elapsedMilliseconds: 1200000,
          reached: false,
        },
        {
          title: 'Abgelaufen',
          state: 'stopped',
          targetMinutes: 10,
          elapsedMilliseconds: 600000,
          reached: true,
        },
        {
          title: 'Gestoppt',
          state: 'stopped',
          targetMinutes: 5,
          elapsedMilliseconds: 60000,
          reached: false,
        },
      ]),
    );
    expect(
      await db.query(
        `SELECT title, "parentId", "scheduledDate"::text, "timeOfDay", "dayPosition"
         FROM todos ORDER BY id`,
      ),
    ).toEqual([
      // An appointment keeps its Berlin wall clock.
      {
        title: 'Termin',
        parentId: null,
        scheduledDate: '2026-03-10',
        timeOfDay: '10:30',
        dayPosition: null,
      },
      // A flexible todo keeps only its Berlin day.
      {
        title: 'Spät am Abend',
        parentId: root,
        scheduledDate: '2026-03-11',
        timeOfDay: null,
        dayPosition: null,
      },
      {
        title: 'Ohne Tag',
        parentId: root,
        scheduledDate: null,
        timeOfDay: null,
        dayPosition: null,
      },
    ]);
  });

  /** The schema just before `migration`, for rows written by older code. */
  async function schemaBefore(
    migration: new () => MigrationInterface,
  ): Promise<DataSource> {
    const before = new DataSource({
      ...options,
      database: MIGRATION_DB,
      migrations: allMigrations.slice(0, allMigrations.indexOf(migration)),
    });
    await before.initialize();
    await before.runMigrations();
    return before;
  }

  it('ends an overlapping schedule version where the next begins and refuses new overlaps', async () => {
    const before = await schemaBefore(ScheduleVersionOverlap1798300000000);
    const [{ id: userId }] = await before.query<{ id: string }[]>(
      `INSERT INTO users (email, "passwordHash")
       VALUES ('versionen@example.test', 'x') RETURNING id`,
    );
    const [{ id: habitId }] = await before.query<{ id: number }[]>(
      `INSERT INTO habits ("userId", title) VALUES ($1, 'Lesen') RETURNING id`,
      [userId],
    );
    const version = (effectiveAt: string, endsAt: string | null) =>
      `($1, 'interval', '${effectiveAt}', ${endsAt ? `'${endsAt}'` : 'NULL'},
        '2026-11-01', 1, 'skip')`;
    await before.query(
      `INSERT INTO habit_schedule_versions
         ("habitId", type, "effectiveAt", "endsAt", "firstDueDate",
          "intervalDays", "missedOccurrencePolicy")
       VALUES ${version('2026-11-01T00:00:00Z', '2026-11-20T00:00:00Z')},
              ${version('2026-11-10T00:00:00Z', null)}`,
      [habitId],
    );
    await before.destroy();

    await db.runMigrations();
    expect(await remainingChanges()).toEqual([]);
    expect(
      await db.query(
        `SELECT "effectiveAt", "endsAt" FROM habit_schedule_versions ORDER BY id`,
      ),
    ).toEqual([
      {
        effectiveAt: new Date('2026-11-01T00:00:00Z'),
        endsAt: new Date('2026-11-10T00:00:00Z'),
      },
      { effectiveAt: new Date('2026-11-10T00:00:00Z'), endsAt: null },
    ]);
    const insert = (effectiveAt: string, cancelledAt: string | null) =>
      db.query(
        `INSERT INTO habit_schedule_versions
           ("habitId", type, "effectiveAt", "endsAt", "cancelledAt",
            "firstDueDate", "intervalDays", "missedOccurrencePolicy")
         VALUES ($1, 'interval', $2, '2026-11-12T00:00:00Z', $3,
                 '2026-11-01', 1, 'skip')`,
        [habitId, effectiveAt, cancelledAt],
      );
    await expect(insert('2026-11-05T00:00:00Z', null)).rejects.toThrow();
    // A cancelled version takes no time.
    await insert('2026-11-05T00:00:00Z', '2026-11-04T00:00:00Z');
  });

  it('brings quests in line with their completion before checking it', async () => {
    const before = await schemaBefore(TodoStates1798200000000);
    const [{ id: userId }] = await before.query<{ id: string }[]>(
      `INSERT INTO users (email, "passwordHash")
       VALUES ('quests@example.test', 'x') RETURNING id`,
    );
    await before.query(
      `INSERT INTO todos ("userId", title, completed, "completedAt", blocked,
                          "postponedCount", "postponedSince", "postponedThrough",
                          "updatedAt")
       VALUES ($1, 'fertig ohne Zeit', true, NULL, true, 2, '2026-11-01', '2026-11-02',
               '2026-11-05T10:00:00Z'),
              ($1, 'offen mit Zeit', false, '2026-11-03T10:00:00Z', false, 0, NULL, NULL,
               '2026-11-05T10:00:00Z'),
              ($1, 'Zähler ohne Tage', false, NULL, true, 3, NULL, NULL,
               '2026-11-05T10:00:00Z')`,
      [userId],
    );
    await before.destroy();

    await db.runMigrations();
    expect(await remainingChanges()).toEqual([]);
    expect(
      await db.query(
        `SELECT title, completed, "completedAt", blocked, "postponedCount",
                "postponedSince"
         FROM todos ORDER BY id`,
      ),
    ).toEqual([
      {
        title: 'fertig ohne Zeit',
        completed: true,
        completedAt: new Date('2026-11-05T10:00:00Z'),
        blocked: false,
        postponedCount: 0,
        postponedSince: null,
      },
      {
        title: 'offen mit Zeit',
        completed: false,
        completedAt: null,
        blocked: false,
        postponedCount: 0,
        postponedSince: null,
      },
      {
        title: 'Zähler ohne Tage',
        completed: false,
        completedAt: null,
        blocked: true,
        postponedCount: 0,
        postponedSince: null,
      },
    ]);
  });

  it('gives paused Dailies the start of their pause and pauses retired ones', async () => {
    const before = await schemaBefore(HabitPause1798100000000);
    const [{ id: userId }] = await before.query<{ id: string }[]>(
      `INSERT INTO users (email, "passwordHash")
       VALUES ('pause@example.test', 'x') RETURNING id`,
    );
    await before.query(
      `INSERT INTO habits ("userId", title, "isActive", "retiredAt", "updatedAt")
       VALUES ($1, 'aktiv', true, NULL, '2026-11-01T10:00:00Z'),
              ($1, 'pausiert', false, NULL, '2026-11-02T10:00:00Z'),
              ($1, 'abgelegt', true, '2026-11-03T10:00:00Z', '2026-11-04T10:00:00Z')`,
      [userId],
    );
    await before.destroy();

    await db.runMigrations();
    expect(await remainingChanges()).toEqual([]);
    expect(
      await db.query(
        `SELECT title, "isActive", "pausedAt" FROM habits ORDER BY id`,
      ),
    ).toEqual([
      { title: 'aktiv', isActive: true, pausedAt: null },
      {
        title: 'pausiert',
        isActive: false,
        pausedAt: new Date('2026-11-02T10:00:00Z'),
      },
      {
        title: 'abgelegt',
        isActive: false,
        pausedAt: new Date('2026-11-03T10:00:00Z'),
      },
    ]);
  });

  it('stores who skipped a run and brings run fields in line with their status', async () => {
    const before = await schemaBefore(OccurrenceStates1798000000000);
    const [{ id: userId }] = await before.query<{ id: string }[]>(
      `INSERT INTO users (email, "passwordHash")
       VALUES ('laeufe@example.test', 'x') RETURNING id`,
    );
    const habit = async (
      schedule: string,
      values: string,
    ): Promise<{ habitId: number; versionId: number }> => {
      const [{ id: habitId }] = await before.query<{ id: number }[]>(
        `INSERT INTO habits ("userId", title) VALUES ($1, $2) RETURNING id`,
        [userId, schedule],
      );
      const [{ id: versionId }] = await before.query<{ id: number }[]>(
        `INSERT INTO habit_schedule_versions
           ("habitId", "effectiveAt", type, "firstDueDate", "intervalDays",
            weekdays, "missedOccurrencePolicy")
         VALUES ($1, '2026-11-01T00:00:00Z', ${values}) RETURNING id`,
        [habitId],
      );
      return { habitId, versionId };
    };
    const daily = await habit(
      'täglich',
      `'interval', '2026-11-01', 1, NULL, 'skip'`,
    );
    const everyThird = await habit(
      'alle drei Tage',
      `'interval', '2026-11-01', 3, NULL, 'carry_over'`,
    );
    const weekdays = await habit(
      'Mo und Do',
      `'fixed_weekdays', NULL, NULL, '{monday,thursday}', 'carry_over'`,
    );
    const run = (
      { habitId, versionId }: { habitId: number; versionId: number },
      day: string,
      status: string,
      resolvedDate: string | null,
      cancellationReason: string | null = null,
    ) =>
      before.query(
        `INSERT INTO habit_occurrences
           ("habitId", "scheduleVersionId", "scheduledDate", status,
            "resolvedDate", "cancellationReason")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [habitId, versionId, day, status, resolvedDate, cancellationReason],
      );
    await run(daily, '2026-11-10', 'skipped', '2026-11-10');
    await run(daily, '2026-11-11', 'skipped', '2026-11-12');
    await run(daily, '2026-11-12', 'skipped', null);
    await run(daily, '2026-11-13', 'cancelled', '2026-11-13');
    await run(daily, '2026-11-14', 'pending', '2026-11-14');
    await run(everyThird, '2026-11-13', 'skipped', '2026-11-15');
    await run(everyThird, '2026-11-16', 'skipped', '2026-11-19');
    // Monday 11-16 and Thursday 11-19: the window runs to the next slot.
    await run(weekdays, '2026-11-16', 'skipped', '2026-11-18');
    await run(weekdays, '2026-11-19', 'skipped', '2026-11-23');
    await before.destroy();

    await db.runMigrations();
    expect(await remainingChanges()).toEqual([]);
    expect(
      await db.query(
        `SELECT h.title, o."scheduledDate"::text AS day, o.status,
                o."resolvedDate"::text AS "resolvedDate",
                o."cancellationReason", o."skippedBy"
         FROM habit_occurrences o JOIN habits h ON h.id = o."habitId"
         ORDER BY h.id, o."scheduledDate"`,
      ),
    ).toEqual([
      {
        title: 'täglich',
        day: '2026-11-10',
        status: 'skipped',
        resolvedDate: '2026-11-10',
        cancellationReason: null,
        skippedBy: 'person',
      },
      {
        title: 'täglich',
        day: '2026-11-11',
        status: 'skipped',
        resolvedDate: '2026-11-12',
        cancellationReason: null,
        skippedBy: 'scheduler',
      },
      {
        title: 'täglich',
        day: '2026-11-12',
        status: 'skipped',
        resolvedDate: '2026-11-12',
        cancellationReason: null,
        skippedBy: 'person',
      },
      {
        title: 'täglich',
        day: '2026-11-13',
        status: 'cancelled',
        resolvedDate: '2026-11-13',
        cancellationReason: 'schedule_changed',
        skippedBy: null,
      },
      {
        title: 'täglich',
        day: '2026-11-14',
        status: 'pending',
        resolvedDate: null,
        cancellationReason: null,
        skippedBy: null,
      },
      {
        title: 'alle drei Tage',
        day: '2026-11-13',
        status: 'skipped',
        resolvedDate: '2026-11-15',
        cancellationReason: null,
        skippedBy: 'person',
      },
      {
        title: 'alle drei Tage',
        day: '2026-11-16',
        status: 'skipped',
        resolvedDate: '2026-11-19',
        cancellationReason: null,
        skippedBy: 'scheduler',
      },
      {
        title: 'Mo und Do',
        day: '2026-11-16',
        status: 'skipped',
        resolvedDate: '2026-11-18',
        cancellationReason: null,
        skippedBy: 'person',
      },
      {
        title: 'Mo und Do',
        day: '2026-11-19',
        status: 'skipped',
        resolvedDate: '2026-11-23',
        cancellationReason: null,
        skippedBy: 'scheduler',
      },
    ]);
  });
});
