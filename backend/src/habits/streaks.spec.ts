import type { SkipCause } from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitOccurrenceStatus as Status } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { ScheduleDto } from './dto/schedule.dto';
import { HabitScheduleVersionEntity } from './entities/habit-schedule-version.entity';
import { buildVersion, normalizeSchedule } from './scheduling/schedule-rules';
import { habitStreak } from './streaks';

// Friday 2026-11-20, 11:00 in Berlin.
const NOW = new Date('2026-11-20T10:00:00.000Z');

const version = (
  id: number,
  schedule: ScheduleDto,
  effectiveAt = new Date('2026-10-31T23:00:00.000Z'),
  overrides: Partial<HabitScheduleVersionEntity> = {},
): HabitScheduleVersionEntity =>
  Object.assign(buildVersion(1, normalizeSchedule(schedule), effectiveAt), {
    id,
    endsAt: null,
    cancelledAt: null,
    ...overrides,
  });

const daily = (policy: 'skip' | 'carry_over' = 'skip') =>
  version(1, {
    type: 'interval',
    intervalDays: 1,
    missedOccurrencePolicy: policy,
  } as ScheduleDto);

const run = (
  scheduledDate: string,
  status: Status,
  resolvedDate: string | null = status === Status.PENDING
    ? null
    : scheduledDate,
  scheduleVersionId = 1,
  skippedBy: SkipCause | null = status === Status.SKIPPED ? 'person' : null,
) => ({ scheduleVersionId, scheduledDate, status, resolvedDate, skippedBy });

const done = (day: string) => run(day, Status.COMPLETED);
/** Skipped by hand on its day, while it could still be done. */
const skipped = (day: string) => run(day, Status.SKIPPED);
/** Skipped by the scheduler once its window was over: missed. */
const missed = (day: string, noticed: string) =>
  run(day, Status.SKIPPED, noticed, 1, 'scheduler');

describe('habitStreak', () => {
  it('counts completed runs in a row up to today', () => {
    expect(
      habitStreak(
        [daily()],
        [done('2026-11-17'), done('2026-11-18'), done('2026-11-19')],
        NOW,
      ),
    ).toMatchObject({ current: 3, best: 3 });
  });

  it("does not break on today's open run", () => {
    expect(
      habitStreak(
        [daily()],
        [
          done('2026-11-18'),
          done('2026-11-19'),
          run('2026-11-20', Status.PENDING),
        ],
        NOW,
      ),
    ).toMatchObject({ current: 2, best: 2 });
  });

  it('breaks on a missed run and keeps the best', () => {
    expect(
      habitStreak(
        [daily()],
        [
          done('2026-11-14'),
          done('2026-11-15'),
          done('2026-11-16'),
          missed('2026-11-17', '2026-11-18'),
          done('2026-11-18'),
          done('2026-11-19'),
        ],
        NOW,
      ),
    ).toMatchObject({ current: 2, best: 3 });
  });

  it('neither counts nor breaks a hand skip from before its history', () => {
    expect(
      habitStreak(
        [daily()],
        [done('2026-11-17'), skipped('2026-11-18'), done('2026-11-19')],
        NOW,
      ),
    ).toMatchObject({ current: 2, best: 2 });
  });

  it('treats a stale open run whose window is over as missed', () => {
    expect(
      habitStreak(
        [daily()],
        [
          done('2026-11-17'),
          run('2026-11-18', Status.PENDING),
          done('2026-11-19'),
        ],
        NOW,
      ),
    ).toMatchObject({ current: 1, best: 1 });
  });

  it('keeps a carried-over run open within its window', () => {
    const everyThird = version(1, {
      type: 'interval',
      intervalDays: 3,
      missedOccurrencePolicy: 'carry_over',
    } as ScheduleDto);
    // Slots 11-13, 11-16, 11-19: the run of the 19th may wait until the 21st.
    expect(
      habitStreak(
        [everyThird],
        [
          done('2026-11-13'),
          done('2026-11-16'),
          run('2026-11-19', Status.PENDING),
        ],
        NOW,
      ),
    ).toMatchObject({ current: 2, best: 2 });
  });

  it('tells a hand skip from a missed run by who skipped it, not by the day', () => {
    const everyThird = version(1, {
      type: 'interval',
      intervalDays: 3,
      missedOccurrencePolicy: 'carry_over',
    } as ScheduleDto);
    expect(
      habitStreak(
        [everyThird],
        [
          done('2026-11-10'),
          // Skipped by hand two days after its slot, still in its window.
          run('2026-11-13', Status.SKIPPED, '2026-11-15'),
          done('2026-11-16'),
        ],
        NOW,
      ).current,
    ).toBe(2);
    expect(
      habitStreak(
        [everyThird],
        [
          done('2026-11-10'),
          // The scheduler skipped it once its window was over.
          run('2026-11-13', Status.SKIPPED, '2026-11-15', 1, 'scheduler'),
          done('2026-11-16'),
        ],
        NOW,
      ).current,
    ).toBe(1);
  });

  it('ignores cancelled runs', () => {
    expect(
      habitStreak(
        [daily()],
        [done('2026-11-18'), run('2026-11-19', Status.CANCELLED, '2026-11-19')],
        NOW,
      ),
    ).toMatchObject({ current: 1, best: 1 });
  });

  it('counts completed runs at their slot, even when done late', () => {
    expect(
      habitStreak(
        [daily('carry_over')],
        [run('2026-11-18', Status.COMPLETED, '2026-11-19'), done('2026-11-19')],
        NOW,
      ),
    ).toMatchObject({ current: 2, best: 2 });
  });

  it('is empty without runs', () => {
    expect(habitStreak([daily()], [], NOW)).toEqual({
      mode: 'streak',
      difficulty: 'adventure',
      current: 0,
      best: 0,
      unit: 'runs',
      jokers: 0,
      held: null,
      level: null,
      levelSteps: null,
      missesInARow: 0,
      levelIfDone: null,
      raiseFrom: null,
    });
  });

  describe('a weekly goal counts weeks', () => {
    const weekly = (effectiveAt = new Date('2026-10-25T23:00:00.000Z')) =>
      version(
        2,
        { type: 'weekly_target', weeklyTarget: 2 } as ScheduleDto,
        effectiveAt,
      );
    const target = (day: string, status: Status, resolved?: string | null) =>
      run(
        day,
        status,
        resolved === undefined
          ? status === Status.PENDING
            ? null
            : day
          : resolved,
        2,
      );

    it('counts weeks that met the goal; the running week breaks nothing', () => {
      // Weeks from 10-26, 11-02, 11-09 and 11-16 (this one, not met yet).
      expect(
        habitStreak(
          [weekly()],
          [
            target('2026-10-27', Status.COMPLETED),
            target('2026-10-29', Status.COMPLETED),
            target('2026-11-03', Status.COMPLETED),
            target('2026-11-05', Status.COMPLETED),
            target('2026-11-10', Status.COMPLETED),
            target('2026-11-11', Status.SKIPPED, '2026-11-12'),
            target('2026-11-12', Status.COMPLETED),
            target('2026-11-20', Status.PENDING),
          ],
          NOW,
        ),
      ).toMatchObject({ current: 3, best: 3 });
    });

    it('breaks on a past week below the goal', () => {
      expect(
        habitStreak(
          [weekly()],
          [
            target('2026-10-27', Status.COMPLETED),
            target('2026-10-29', Status.COMPLETED),
            target('2026-11-03', Status.COMPLETED),
            target('2026-11-04', Status.SKIPPED, '2026-11-05'),
            target('2026-11-10', Status.COMPLETED),
            target('2026-11-12', Status.COMPLETED),
          ],
          NOW,
        ),
      ).toMatchObject({ current: 1, best: 1 });
    });

    it('does not break on a first week the goal covered only in part', () => {
      // Begun on Thursday 10-29: that week ends below the goal.
      expect(
        habitStreak(
          [weekly(new Date('2026-10-28T23:00:00.000Z'))],
          [
            target('2026-10-29', Status.COMPLETED),
            target('2026-11-03', Status.COMPLETED),
            target('2026-11-05', Status.COMPLETED),
          ],
          NOW,
        ),
      ).toMatchObject({ current: 1, best: 1 });
    });

    it('counts a running week once its goal is met', () => {
      expect(
        habitStreak(
          [weekly()],
          [
            target('2026-11-16', Status.COMPLETED),
            target('2026-11-18', Status.COMPLETED),
          ],
          NOW,
        ),
      ).toMatchObject({ current: 1, best: 1, unit: 'weeks' });
    });
  });

  it('carries the series across a change of rhythm', () => {
    const before = version(
      1,
      {
        type: 'interval',
        intervalDays: 1,
        missedOccurrencePolicy: 'skip',
      } as ScheduleDto,
      new Date('2026-10-31T23:00:00.000Z'),
      { endsAt: new Date('2026-11-17T23:00:00.000Z') },
    );
    const after = version(
      3,
      {
        type: 'fixed_weekdays',
        weekdays: ['thursday'],
        missedOccurrencePolicy: 'skip',
      } as ScheduleDto,
      new Date('2026-11-17T23:00:00.000Z'),
    );
    expect(
      habitStreak(
        [before, after],
        [
          done('2026-11-16'),
          done('2026-11-17'),
          run('2026-11-19', Status.COMPLETED, '2026-11-19', 3),
        ],
        NOW,
      ),
    ).toMatchObject({ current: 3, best: 3 });
  });

  describe('with its history and Auszeiten', () => {
    const since = (
      day: string,
      difficulty: 'hardcore' | 'adventure' | 'relaxed' = 'adventure',
    ) => [
      { day, mode: 'streak' as const, difficulty, reason: 'chosen' as const },
    ];

    it('counts a hand skip as missed once its history began', () => {
      expect(
        habitStreak(
          [daily()],
          [done('2026-11-17'), skipped('2026-11-18'), done('2026-11-19')],
          NOW,
          { changes: since('2026-11-01') },
        ),
      ).toMatchObject({
        current: 1,
        held: { since: '2026-11-18', from: 'adventure' },
      });
    });

    it('keeps a pause neutral on Hardcore: the run open then and those skipped by it', () => {
      const hardcore = { changes: since('2026-11-01', 'hardcore') };
      // Paused on the 18th while its run was open; still paused now.
      expect(
        habitStreak(
          [daily()],
          [
            done('2026-11-16'),
            done('2026-11-17'),
            run('2026-11-18', Status.PENDING),
          ],
          NOW,
          { ...hardcore, pausedAt: new Date('2026-11-18T09:00:00.000Z') },
        ),
      ).toMatchObject({ current: 2, held: null });
      // Resumed today: what ran out meanwhile was skipped by the pause.
      expect(
        habitStreak(
          [daily()],
          [
            done('2026-11-16'),
            done('2026-11-17'),
            run('2026-11-18', Status.SKIPPED, '2026-11-20', 1, 'pause'),
            run('2026-11-19', Status.SKIPPED, '2026-11-20', 1, 'pause'),
            done('2026-11-20'),
          ],
          NOW,
          hardcore,
        ),
      ).toMatchObject({ current: 3, held: null });
    });

    it('holds a series a missed run would end, kept by the next difficulty that holds it', () => {
      expect(
        habitStreak(
          [daily()],
          [
            done('2026-11-17'),
            missed('2026-11-18', '2026-11-19'),
            done('2026-11-19'),
          ],
          NOW,
          { changes: since('2026-11-01', 'hardcore') },
        ),
      ).toMatchObject({
        current: 1,
        held: {
          since: '2026-11-18',
          from: 'hardcore',
          keepDifficulty: 'relaxed',
        },
      });
    });

    it('makes the runs of an Auszeit neutral, but a done one counts', () => {
      const streak = habitStreak(
        [daily()],
        [
          done('2026-11-15'),
          missed('2026-11-16', '2026-11-17'),
          done('2026-11-17'),
          missed('2026-11-18', '2026-11-19'),
          done('2026-11-19'),
        ],
        NOW,
        {
          changes: since('2026-11-01', 'hardcore'),
          absences: [{ startDate: '2026-11-16', endDate: '2026-11-18' }],
          includeRecentDays: true,
        },
      );
      expect(streak).toMatchObject({ current: 3, held: null });
      expect(streak.recentDays?.slice(-6).map((day) => day.state)).toEqual([
        'done',
        'free',
        'done',
        'free',
        'done',
        'free',
      ]);
    });

    it('keeps an Auszeit taken before a switch to Hardcore neutral after it', () => {
      const streak = habitStreak(
        [daily()],
        [
          done('2026-11-16'),
          done('2026-11-17'),
          missed('2026-11-18', '2026-11-19'),
          done('2026-11-19'),
        ],
        NOW,
        {
          changes: [
            ...since('2026-11-01'),
            {
              day: '2026-11-17',
              mode: 'streak',
              difficulty: 'hardcore',
              reason: 'new_hardcore_series',
            },
          ],
          absences: [{ startDate: '2026-11-18', endDate: '2026-11-18' }],
        },
      );
      expect(streak).toMatchObject({ difficulty: 'hardcore', held: null });
      expect(streak.current).toBeGreaterThan(0);
    });

    it('leaves a weekly goal week touched by an Auszeit unsettled', () => {
      const weekly = version(
        2,
        {
          type: 'weekly_target',
          weeklyTarget: 2,
        } as ScheduleDto,
        new Date('2026-10-25T23:00:00.000Z'),
      );
      const target = (day: string) => run(day, Status.COMPLETED, day, 2);
      expect(
        habitStreak(
          [weekly],
          [target('2026-11-03'), target('2026-11-04'), target('2026-11-10')],
          NOW,
          {
            changes: since('2026-11-01', 'hardcore'),
            absences: [{ startDate: '2026-11-14', endDate: '2026-11-15' }],
          },
        ),
      ).toMatchObject({ current: 1, held: null, unit: 'weeks' });
    });

    it('counts weeks on Entspannt and shows the level only in its mode', () => {
      const runs = [
        done('2026-11-09'),
        done('2026-11-10'),
        missed('2026-11-11', '2026-11-12'),
        done('2026-11-12'),
        done('2026-11-16'),
      ];
      expect(
        habitStreak([daily()], runs, NOW, {
          changes: since('2026-11-01', 'relaxed'),
        }),
      ).toMatchObject({ current: 2, unit: 'weeks', level: null });
      const level = habitStreak([daily()], runs, NOW, {
        changes: [
          {
            day: '2026-11-01',
            mode: 'level',
            difficulty: 'adventure',
            reason: 'chosen',
          },
        ],
      });
      expect(level).toMatchObject({ current: 0, best: 0, mode: 'level' });
      expect(level.level).toBeGreaterThan(0);
    });

    it('gives the level its steps, the misses in a row and the value once done', () => {
      expect(
        habitStreak(
          [daily()],
          [
            done('2026-11-18'),
            missed('2026-11-19', '2026-11-20'),
            run('2026-11-20', Status.PENDING),
          ],
          NOW,
          {
            changes: [
              {
                day: '2026-11-01',
                mode: 'level',
                difficulty: 'adventure',
                reason: 'chosen',
              },
            ],
          },
        ),
      ).toMatchObject({
        level: 5,
        levelSteps: [
          { at: '2026-11-18', outcome: 'done', before: 0, after: 5 },
          { at: '2026-11-19', outcome: 'missed', before: 5, after: 5 },
        ],
        missesInARow: 1,
        levelIfDone: 10,
      });
    });
  });
});
