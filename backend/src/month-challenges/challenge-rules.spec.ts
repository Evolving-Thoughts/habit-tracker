import { BadRequestException } from '@nestjs/common';
import { atWallClockMinutes } from '../common/date/local-day';
import {
  adoptionRefusal,
  assertChallengeMonth,
  challengeDay,
  challengePhase,
  challengeReminderDecision,
  challengeStatus,
  challengeWindow,
  closedAt,
  habitStartDate,
  holdsDaily,
  isClosed,
  monthEnd,
  monthFromKey,
  monthOf,
  needsAnswer,
  nextMonth,
  startDateFor,
  type ChallengeReminderState,
} from './challenge-rules';

describe('Monats-Challenge: month and days', () => {
  it('finds the month, the next one and its last day', () => {
    expect(monthOf('2026-11-23')).toBe('2026-11-01');
    expect(nextMonth('2026-11-01')).toBe('2026-12-01');
    expect(nextMonth('2026-12-01')).toBe('2027-01-01');
    expect(nextMonth('2027-01-01')).toBe('2027-02-01');
    expect(monthEnd('2026-11-01')).toBe('2026-11-30');
    expect(monthEnd('2027-02-01')).toBe('2027-02-28');
    expect(monthEnd('2028-02-01')).toBe('2028-02-29');
    expect(monthEnd('2026-12-01')).toBe('2026-12-31');
  });

  it('takes this month or the next, nothing else', () => {
    expect(monthFromKey('2026-12')).toBe('2026-12-01');
    expect(() => monthFromKey('2026-13')).toThrow(BadRequestException);
    expect(() =>
      assertChallengeMonth('2026-11-01', '2026-11-23'),
    ).not.toThrow();
    expect(() =>
      assertChallengeMonth('2026-12-01', '2026-11-23'),
    ).not.toThrow();
    expect(() => assertChallengeMonth('2027-01-01', '2026-11-23')).toThrow(
      'Eine Monats-Challenge gibt es nur für diesen oder den nächsten Monat.',
    );
    expect(() => assertChallengeMonth('2026-10-01', '2026-11-23')).toThrow(
      BadRequestException,
    );
  });

  it('begins today in the running month, on the first in the next', () => {
    expect(startDateFor('2026-11-01', '2026-11-23')).toBe('2026-11-23');
    expect(startDateFor('2026-12-01', '2026-11-23')).toBe('2026-12-01');
  });

  it('counts to the month end, or to the day it was ended', () => {
    const running = {
      month: '2026-11-01',
      startDate: '2026-11-05',
      endedAt: null,
    };
    expect(challengeWindow(running)).toEqual({
      first: '2026-11-05',
      last: '2026-11-30',
    });
    expect(
      challengeWindow({
        ...running,
        endedAt: atWallClockMinutes('2026-11-14', 21 * 60),
      }),
    ).toEqual({ first: '2026-11-05', last: '2026-11-14' });
    expect(
      challengeDay({ first: '2026-11-05', last: '2026-11-30' }, '2026-11-16'),
    ).toBe(12);
    expect(
      challengeDay({ first: '2026-11-05', last: '2026-11-30' }, '2026-11-04'),
    ).toBeNull();
  });

  it('is done only at 100 % once the month is over', () => {
    const challenge = {
      month: '2026-11-01',
      startDate: '2026-11-01',
      endedAt: null,
      doneCount: null,
      dueCount: null,
    };
    expect(challengeStatus(challenge, '2026-10-20')).toBe('upcoming');
    expect(challengeStatus(challenge, '2026-11-30')).toBe('running');
    expect(
      challengeStatus(
        { ...challenge, doneCount: 30, dueCount: 30 },
        '2026-12-01',
      ),
    ).toBe('succeeded');
    expect(
      challengeStatus(
        { ...challenge, doneCount: 27, dueCount: 30 },
        '2026-12-01',
      ),
    ).toBe('finished');
    // Nothing was ever due: no success to claim.
    expect(
      challengeStatus(
        { ...challenge, doneCount: 0, dueCount: 0 },
        '2026-12-01',
      ),
    ).toBe('finished');
    expect(
      challengeStatus(
        { ...challenge, endedAt: new Date('2026-11-10T10:00:00Z') },
        '2026-11-12',
      ),
    ).toBe('ended');
  });

  it('closes in one place, at a moment that does not depend on the reader', () => {
    const november = {
      month: '2026-11-01',
      startDate: '2026-11-05',
      endedAt: null,
      doneCount: null,
      dueCount: null,
    };
    const ended = { ...november, endedAt: new Date('2026-11-10T10:00:00Z') };
    for (const challenge of [november, ended])
      for (const day of [
        '2026-11-01',
        '2026-11-10',
        '2026-11-30',
        '2026-12-01',
      ])
        expect(isClosed(challenge, day)).toBe(
          challengePhase(challenge, day) === 'closed' &&
            ['ended', 'succeeded', 'finished'].includes(
              challengeStatus(challenge, day),
            ),
        );
    // Midnight after the 30th, Berlin time.
    expect(closedAt(november)).toEqual(new Date('2026-11-30T23:00:00Z'));
    expect(closedAt(ended)).toEqual(ended.endedAt);
  });
});

describe('Monats-Challenge: the daily reminder', () => {
  const state = (
    change: Partial<ChallengeReminderState> = {},
  ): ChallengeReminderState => ({
    reminderMinutes: 19 * 60,
    remindedOn: null,
    running: true,
    runOpen: true,
    ...change,
  });
  const at = (day: string, minutes: number) => atWallClockMinutes(day, minutes);

  it('comes at its time while the run of today is open', () => {
    const day = '2026-11-23';
    expect(challengeReminderDecision(at(day, 19 * 60 - 1), state())).toEqual({
      kind: 'wait',
      day,
    });
    expect(challengeReminderDecision(at(day, 19 * 60), state())).toEqual({
      kind: 'send',
      day,
      dueAt: at(day, 19 * 60),
      expiresAt: at(day, 20 * 60),
    });
  });

  it('stays away when off, handled today, not running, or the run is done', () => {
    const day = '2026-11-23';
    const due = at(day, 19 * 60 + 5);
    expect(
      challengeReminderDecision(due, state({ reminderMinutes: null })).kind,
    ).toBe('none');
    expect(
      challengeReminderDecision(due, state({ remindedOn: day })).kind,
    ).toBe('none');
    expect(challengeReminderDecision(due, state({ running: false })).kind).toBe(
      'none',
    );
    // Done, skipped or not due today: handled without a push.
    expect(challengeReminderDecision(due, state({ runOpen: false }))).toEqual({
      kind: 'settled',
      day,
    });
    // Yesterday's handling does not hold today.
    expect(
      challengeReminderDecision(due, state({ remindedOn: '2026-11-22' })).kind,
    ).toBe('send');
  });

  it('is not caught up once its hour passed unsent', () => {
    const day = '2026-11-23';
    expect(challengeReminderDecision(at(day, 20 * 60), state())).toEqual({
      kind: 'missed',
      day,
    });
  });

  it('keeps its wall-clock time across daylight saving', () => {
    // Saturday before the spring change (CET), the Sunday of it (CEST).
    expect(
      challengeReminderDecision(new Date('2026-03-28T18:00:00Z'), state()),
    ).toMatchObject({ kind: 'send', dueAt: new Date('2026-03-28T18:00:00Z') });
    expect(
      challengeReminderDecision(new Date('2026-03-29T17:00:00Z'), state()),
    ).toMatchObject({ kind: 'send', dueAt: new Date('2026-03-29T17:00:00Z') });
    // 18:00 UTC on that Sunday is 20:00 in Berlin: its hour is over.
    expect(
      challengeReminderDecision(new Date('2026-03-29T18:00:00Z'), state()).kind,
    ).toBe('missed');
    // The autumn change (back to CET) on Sunday 25 October.
    expect(
      challengeReminderDecision(new Date('2026-10-25T17:59:00Z'), state()).kind,
    ).toBe('wait');
    expect(
      challengeReminderDecision(new Date('2026-10-25T18:00:00Z'), state()),
    ).toMatchObject({ kind: 'send', dueAt: new Date('2026-10-25T18:00:00Z') });
  });

  it('never runs past midnight', () => {
    const day = '2026-11-23';
    const late = state({ reminderMinutes: 23 * 60 + 30 });
    expect(
      challengeReminderDecision(at(day, 23 * 60 + 40), late),
    ).toMatchObject({
      kind: 'send',
      expiresAt: at('2026-11-24', 0),
    });
  });
});

describe('Monats-Challenge: in den Alltag übernehmen', () => {
  type State = Parameters<typeof needsAnswer>[0];
  const november = (overrides: Partial<State> = {}): State => ({
    month: '2026-11-01',
    startDate: '2026-11-12',
    endedAt: null,
    habitId: 7,
    createdHabit: true,
    adoption: null,
    ...overrides,
  });

  it('starts a Daily created for next month on its first, else today or as chosen', () => {
    expect(habitStartDate('2026-12-01', '2026-11-23')).toBe('2026-12-01');
    expect(habitStartDate('2026-11-01', '2026-11-23')).toBe('2026-11-23');
    expect(habitStartDate('2026-12-01', '2026-11-23', '2026-12-05')).toBe(
      '2026-12-05',
    );
  });

  it('asks once closed, only for a Daily created for it and still there', () => {
    expect(needsAnswer(november(), '2026-11-30')).toBe(false);
    expect(needsAnswer(november(), '2026-12-01')).toBe(true);
    const endedEarly = november({ endedAt: new Date('2026-11-14T10:00:00Z') });
    expect(needsAnswer(endedEarly, '2026-11-14')).toBe(true);
    expect(needsAnswer(november({ createdHabit: false }), '2026-12-01')).toBe(
      false,
    );
    expect(needsAnswer(november({ habitId: null }), '2026-12-01')).toBe(false);
    expect(needsAnswer(november({ adoption: 'kept' }), '2026-12-01')).toBe(
      false,
    );
    expect(needsAnswer(november({ adoption: 'retired' }), '2026-12-01')).toBe(
      false,
    );
  });

  it('holds its Daily while to come or running, and closed until answered', () => {
    const december = november({ month: '2026-12-01', startDate: '2026-12-01' });
    expect(holdsDaily(december, '2026-11-23')).toBe(true);
    expect(holdsDaily(november(), '2026-11-23')).toBe(true);
    expect(holdsDaily(november(), '2026-12-01')).toBe(true);
    expect(holdsDaily(november({ adoption: 'kept' }), '2026-12-01')).toBe(
      false,
    );
    // On a Daily of its own, the Daily is back in its group once closed.
    expect(holdsDaily(november({ createdHabit: false }), '2026-11-23')).toBe(
      true,
    );
    expect(holdsDaily(november({ createdHabit: false }), '2026-12-01')).toBe(
      false,
    );
    expect(holdsDaily(november({ habitId: null }), '2026-11-23')).toBe(false);
  });

  it('takes the answer only when it may be given', () => {
    const closed = '2026-12-01';
    expect(adoptionRefusal(november(), closed, 'kept', false)).toBeNull();
    expect(adoptionRefusal(november(), closed, 'retired', false)).toBeNull();
    expect(adoptionRefusal(november(), '2026-11-23', 'kept', false)).toEqual({
      status: 409,
      message:
        'Übernehmen lässt sich das Daily erst nach der Monats-Challenge.',
    });
    expect(
      adoptionRefusal(november({ createdHabit: false }), closed, 'kept', false)
        ?.status,
    ).toBe(400);
    expect(
      adoptionRefusal(november({ habitId: null }), closed, 'kept', false)
        ?.status,
    ).toBe(409);
    // Retired, it can still be kept; kept, it is not retired here.
    expect(
      adoptionRefusal(november({ adoption: 'retired' }), closed, 'kept', false),
    ).toBeNull();
    expect(
      adoptionRefusal(november({ adoption: 'kept' }), closed, 'kept', false),
    ).toBeNull();
    expect(
      adoptionRefusal(november({ adoption: 'kept' }), closed, 'retired', false)
        ?.status,
    ).toBe(409);
    // Not retired while it carries December's challenge.
    expect(adoptionRefusal(november(), closed, 'retired', true)?.status).toBe(
      409,
    );
    expect(adoptionRefusal(november(), closed, 'kept', true)).toBeNull();
  });
});
