import { atWallClockMinutes } from '../common/date/local-day';
import { Weekday } from '../habits/enums/weekday.enum';
import {
  dayReached,
  goalDays,
  goalOfDay,
  goalsOn,
  goalTiming,
  momentState,
  sortedGoals,
  suggestedGoals,
  tallyOf,
  workGoalsRefusal,
} from './celebration-rules';

const MONDAY = '2026-11-23';
const at = (h: number, m = 0, day = MONDAY) =>
  atWallClockMinutes(day, h * 60 + m);
const item = (
  status: 'pending' | 'completed' | 'skipped',
  isOverdue = false,
) => ({ status, isOverdue });

describe('Tag geschafft', () => {
  it('is reached when everything planned for today is done', () => {
    expect(dayReached(tallyOf([item('completed'), item('completed')]))).toBe(
      true,
    );
  });

  it('waits while something planned for today is open', () => {
    expect(dayReached(tallyOf([item('completed'), item('pending')]))).toBe(
      false,
    );
  });

  it('is kept from it by a skipped run', () => {
    expect(dayReached(tallyOf([item('completed'), item('skipped')]))).toBe(
      false,
    );
  });

  it('does not count what waits from an earlier day', () => {
    expect(
      dayReached(tallyOf([item('completed'), item('pending', true)])),
    ).toBe(true);
  });

  it('has nothing to celebrate on an empty day', () => {
    expect(dayReached(tallyOf([]))).toBe('nothing-planned');
    expect(dayReached(tallyOf([item('pending', true)]))).toBe(
      'nothing-planned',
    );
  });
});

describe('momentState', () => {
  it('is due once reached, open before', () => {
    expect(momentState({ enabled: true, shown: false, reached: true })).toEqual(
      { kind: 'due' },
    );
    expect(
      momentState({ enabled: true, shown: false, reached: false }),
    ).toEqual({ kind: 'open' });
  });

  it('stays shown after a tick taken back opened the day again', () => {
    expect(momentState({ enabled: true, shown: true, reached: false })).toEqual(
      { kind: 'shown' },
    );
    expect(momentState({ enabled: true, shown: true, reached: true })).toEqual({
      kind: 'shown',
    });
  });

  it('is off when switched off or nothing is there to reach', () => {
    expect(
      momentState({ enabled: false, shown: false, reached: true }),
    ).toEqual({ kind: 'off', reason: 'switched-off' });
    expect(
      momentState({ enabled: true, shown: false, reached: 'day-off' }),
    ).toEqual({ kind: 'off', reason: 'day-off' });
  });
});

describe('the work goal of a day', () => {
  const goals = [
    { weekday: Weekday.MONDAY, minutes: 240 },
    { weekday: Weekday.SATURDAY, minutes: 60 },
  ];

  it('takes the weekday’s value; another weekday is free', () => {
    expect(goalOfDay(goals, MONDAY, false)).toBe(240);
    expect(goalOfDay(goals, '2026-11-24', false)).toBeNull();
    expect(goalOfDay(goals, '2026-11-28', false)).toBe(60);
  });

  it('has no goal on a day off (Auszeit or „Heute frei“) or before setup', () => {
    expect(goalOfDay(goals, MONDAY, true)).toBeNull();
    expect(goalOfDay(null, MONDAY, false)).toBeNull();
  });

  it('reads the version that held on the day', () => {
    const versions = [
      { validFrom: '2026-11-01', goals },
      { validFrom: '2026-11-23', goals: [] },
    ];
    expect(goalsOn(versions, '2026-10-31')).toBeNull();
    expect(goalsOn(versions, '2026-11-16')).toEqual(goals);
    expect(goalsOn(versions, MONDAY)).toEqual([]);
  });
});

describe('goalTiming', () => {
  it('finds when logged time crossed the goal, overlap counted once', () => {
    const timing = goalTiming(
      [
        { startedAt: at(9), endedAt: at(10) },
        { startedAt: at(9, 30), endedAt: at(11) },
      ],
      90,
      at(12),
      false,
    );
    // 9:00–11:00 covered; 90 minutes (minus the half minute of rounding) at 10:29:30.
    expect(timing).toEqual({
      reachedAt: new Date(at(10, 30).getTime() - 30_000),
    });
  });

  it('says when the running stopwatch will reach it', () => {
    expect(
      goalTiming([{ startedAt: at(9), endedAt: at(10) }], 120, at(10), true),
    ).toEqual({ reachesAt: new Date(at(11).getTime() - 30_000) });
  });

  it('has nothing to say while short and not running', () => {
    expect(
      goalTiming([{ startedAt: at(9), endedAt: at(10) }], 120, at(10), false),
    ).toBeNull();
  });
});

describe('setting up the goals', () => {
  it('suggests the length of each day’s work hours, to the minute', () => {
    expect(
      suggestedGoals([
        { weekday: Weekday.FRIDAY, from: '13:00', to: '16:10' },
        { weekday: Weekday.MONDAY, from: '09:00', to: '17:00' },
      ]),
    ).toEqual([
      { weekday: Weekday.MONDAY, minutes: 480 },
      { weekday: Weekday.FRIDAY, minutes: 190 },
    ]);
  });

  it('refuses two goals on one weekday and sorts Monday first', () => {
    expect(
      workGoalsRefusal([
        { weekday: Weekday.MONDAY, minutes: 60 },
        { weekday: Weekday.MONDAY, minutes: 90 },
      ]),
    ).toMatchObject({ status: 400 });
    expect(
      sortedGoals([
        { weekday: Weekday.SUNDAY, minutes: 30 },
        { weekday: Weekday.MONDAY, minutes: 60 },
      ]).map((goal) => goal.weekday),
    ).toEqual([Weekday.MONDAY, Weekday.SUNDAY]);
  });

  it('keeps whether a goal was typed, and leaves it out on older goals', () => {
    expect(
      sortedGoals([
        { weekday: Weekday.TUESDAY, minutes: 300, custom: true },
        { weekday: Weekday.MONDAY, minutes: 480 },
      ]),
    ).toEqual([
      { weekday: Weekday.MONDAY, minutes: 480 },
      { weekday: Weekday.TUESDAY, minutes: 300, custom: true },
    ]);
  });
});

describe('goalDays (week review)', () => {
  const day = (
    date: string,
    goalMinutes: number | null,
    workedMinutes: number,
  ) => ({ date, goalMinutes, workedMinutes });

  it('counts days with a goal that are over, today only once reached', () => {
    expect(
      goalDays(
        [
          day('2026-11-23', 240, 250),
          day('2026-11-24', 240, 100),
          day('2026-11-25', null, 300),
          day('2026-11-26', 240, 10),
          day('2026-11-27', 240, 0),
        ],
        '2026-11-26',
      ),
    ).toEqual({ reached: 1, days: 2 });
    expect(goalDays([day('2026-11-23', 60, 60)], '2026-11-23')).toEqual({
      reached: 1,
      days: 1,
    });
  });

  it('is null without any day to count', () => {
    expect(goalDays([day('2026-11-23', null, 60)], '2026-11-23')).toBeNull();
  });
});
