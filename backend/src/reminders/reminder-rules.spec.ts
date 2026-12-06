import { atWallClockMinutes } from '../common/date/local-day';
import { Weekday } from '../habits/enums/weekday.enum';
import {
  challengePlan,
  dayBestPlan,
  reminderKey,
  durationText,
  timerPlan,
  workGoalPlan,
  workStartPlan,
  type WorkStartState,
} from './reminder-rules';

const MONDAY = '2026-11-23';
const at = (minutes: number, day = MONDAY) => atWallClockMinutes(day, minutes);
const hm = (h: number, m = 0) => h * 60 + m;

describe('timerPlan', () => {
  const reachesAt = at(hm(10, 25));

  it('plans a running stopwatch with a Soll at the moment it reaches it', () => {
    expect(
      timerPlan(at(hm(10)), { running: true, reachesAt, reachedAt: null }),
    ).toEqual({
      kind: 'planned',
      dueAt: reachesAt,
      expiresAt: at(hm(10, 35)),
    });
  });

  it('still plans one the server marked reached, within ten minutes', () => {
    const plan = timerPlan(at(hm(10, 30)), {
      running: true,
      reachesAt: null,
      reachedAt: reachesAt,
    });
    expect(plan).toMatchObject({ kind: 'planned', dueAt: reachesAt });
    expect(
      timerPlan(at(hm(10, 35)), {
        running: true,
        reachesAt: null,
        reachedAt: reachesAt,
      }),
    ).toEqual({ kind: 'none', reason: 'missed' });
  });

  it.each([
    ['no stopwatch', null],
    ['a paused one', { running: false, reachesAt, reachedAt: null }],
    ['one without a Soll', { running: true, reachesAt: null, reachedAt: null }],
  ])('plans nothing for %s', (_label, timer) => {
    expect(timerPlan(at(hm(10)), timer)).toEqual({
      kind: 'none',
      reason: 'off',
    });
  });
});

describe('dayBestPlan', () => {
  const state = { reminderEnabled: true, cardMinutes: hm(20), hasEntry: false };

  it('plans an hour after the card time, for an hour', () => {
    expect(dayBestPlan(at(hm(9)), state)).toEqual({
      kind: 'planned',
      dueAt: at(hm(21)),
      expiresAt: at(hm(22)),
    });
  });

  it('is settled by the line, off when switched off, missed after its hour', () => {
    expect(dayBestPlan(at(hm(9)), { ...state, hasEntry: true })).toEqual({
      kind: 'none',
      reason: 'settled',
    });
    expect(
      dayBestPlan(at(hm(9)), { ...state, reminderEnabled: false }),
    ).toEqual({ kind: 'none', reason: 'off' });
    expect(dayBestPlan(at(hm(22)), state)).toEqual({
      kind: 'none',
      reason: 'missed',
    });
  });
});

describe('challengePlan', () => {
  it('plans the reminder time while today’s run is open', () => {
    expect(
      challengePlan(at(hm(8)), { reminderMinutes: hm(18), runOpen: true }),
    ).toMatchObject({ kind: 'planned', dueAt: at(hm(18)) });
  });

  it('is settled by a done run and off without a reminder', () => {
    expect(
      challengePlan(at(hm(8)), { reminderMinutes: hm(18), runOpen: false }),
    ).toEqual({ kind: 'none', reason: 'settled' });
    expect(
      challengePlan(at(hm(8)), { reminderMinutes: null, runOpen: true }),
    ).toEqual({ kind: 'none', reason: 'off' });
  });
});

describe('workStartPlan', () => {
  const state: WorkStartState = {
    enabled: true,
    workHours: [{ weekday: Weekday.MONDAY, from: '09:00', to: '17:00' }],
    dayOff: false,
    stopwatchRunning: false,
    logs: [],
  };

  it('plans 15 minutes into the work hours, for an hour', () => {
    expect(workStartPlan(at(hm(7)), state)).toEqual({
      kind: 'planned',
      dueAt: at(hm(9, 15)),
      expiresAt: at(hm(10, 15)),
    });
  });

  it('never runs past the end of short work hours', () => {
    const short = {
      ...state,
      workHours: [{ weekday: Weekday.MONDAY, from: '09:00', to: '09:40' }],
    };
    expect(workStartPlan(at(hm(7)), short)).toMatchObject({
      expiresAt: at(hm(9, 40)),
    });
    const tiny = {
      ...state,
      workHours: [{ weekday: Weekday.MONDAY, from: '09:00', to: '09:15' }],
    };
    expect(workStartPlan(at(hm(7)), tiny)).toEqual({
      kind: 'none',
      reason: 'off',
    });
  });

  it('is settled by a running stopwatch, also one started before the work hours', () => {
    expect(
      workStartPlan(at(hm(9, 15)), { ...state, stopwatchRunning: true }),
    ).toEqual({ kind: 'none', reason: 'settled' });
  });

  it('is settled by a stretch logged after the start, not by one before it', () => {
    const before = { startedAt: at(hm(7)), endedAt: at(hm(8, 30)) };
    const after = { startedAt: at(hm(8, 50)), endedAt: at(hm(9, 5)) };
    expect(
      workStartPlan(at(hm(9, 15)), { ...state, logs: [before] }),
    ).toMatchObject({ kind: 'planned' });
    expect(
      workStartPlan(at(hm(9, 15)), { ...state, logs: [before, after] }),
    ).toEqual({ kind: 'none', reason: 'settled' });
  });

  it('stays quiet on a day off, when switched off and without hours today', () => {
    expect(workStartPlan(at(hm(9)), { ...state, dayOff: true })).toEqual({
      kind: 'none',
      reason: 'day-off',
    });
    expect(workStartPlan(at(hm(9)), { ...state, enabled: false })).toEqual({
      kind: 'none',
      reason: 'off',
    });
    expect(workStartPlan(at(hm(9), '2026-11-24'), state)).toEqual({
      kind: 'none',
      reason: 'off',
    });
  });

  it('is missed once its hour passed', () => {
    expect(workStartPlan(at(hm(10, 15)), state)).toEqual({
      kind: 'none',
      reason: 'missed',
    });
  });
});

describe('reminderKey', () => {
  it('names a daily reminder by its day and a Soll by its timer and moment', () => {
    expect(reminderKey('work-start', MONDAY, at(hm(9, 15)))).toBe(
      'work-start:2026-11-23',
    );
    const first = reminderKey('timer', MONDAY, at(hm(10)), 'abc');
    const raised = reminderKey('timer', MONDAY, at(hm(10, 30)), 'abc');
    expect(first).not.toBe(raised);
  });
});

describe('workGoalPlan', () => {
  const state = {
    enabled: true,
    dayOff: false,
    celebrated: false,
    goal: { reachedAt: null, reachesAt: at(hm(13)) },
  };

  it('plans the moment the running stopwatch will reach the goal', () => {
    expect(workGoalPlan(at(hm(11)), state)).toEqual({
      kind: 'planned',
      dueAt: at(hm(13)),
      expiresAt: at(hm(14)),
    });
  });

  it('still says a goal reached by logged time within the hour', () => {
    const plan = workGoalPlan(at(hm(12, 30)), {
      ...state,
      goal: { reachedAt: at(hm(12)), reachesAt: null },
    });
    expect(plan).toMatchObject({ kind: 'planned', dueAt: at(hm(12)) });
    expect(
      workGoalPlan(at(hm(13, 1)), {
        ...state,
        goal: { reachedAt: at(hm(12)), reachesAt: null },
      }),
    ).toEqual({ kind: 'none', reason: 'missed' });
  });

  it('stays quiet when off, on a free day, once celebrated or without a goal', () => {
    const now = at(hm(11));
    expect(workGoalPlan(now, { ...state, enabled: false })).toEqual({
      kind: 'none',
      reason: 'off',
    });
    expect(workGoalPlan(now, { ...state, dayOff: true })).toEqual({
      kind: 'none',
      reason: 'day-off',
    });
    expect(workGoalPlan(now, { ...state, celebrated: true })).toEqual({
      kind: 'none',
      reason: 'settled',
    });
    expect(workGoalPlan(now, { ...state, goal: null })).toEqual({
      kind: 'none',
      reason: 'off',
    });
    expect(
      workGoalPlan(now, {
        ...state,
        goal: { reachedAt: null, reachesAt: null },
      }),
    ).toEqual({ kind: 'none', reason: 'off' });
  });

  it('writes durations as the app does', () => {
    expect(durationText(240)).toBe('4 Std.');
    expect(durationText(90)).toBe('1 Std. 30 Min.');
    expect(durationText(45)).toBe('45 Min.');
  });
});
