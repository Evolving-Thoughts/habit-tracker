import {
  afterMove,
  answered,
  asks,
  NO_POSTPONE,
  postponedOf,
  type PostponeFields,
} from './postpone-count';

const TODAY = '2026-11-25';

const quest = (
  scheduledDate: string | null,
  fields: Partial<PostponeFields> = {},
  completed = false,
) => ({ ...NO_POSTPONE, ...fields, scheduledDate, completed });

describe('afterMove (a day counts once, when left for a later one)', () => {
  it.each([
    ['today to tomorrow', TODAY, '2026-11-26', 1],
    ['an earlier day to today', '2026-11-23', TODAY, 1],
    ['an earlier day to next week', '2026-11-23', '2026-12-01', 1],
    ['tomorrow to the day after', '2026-11-26', '2026-11-27', 0],
    ['tomorrow back to today', '2026-11-26', TODAY, 0],
    ['today to today', TODAY, TODAY, 0],
    ['the Questlog to a day', null, '2026-11-26', 0],
  ])('%s counts %i', (_, from, to, counted) => {
    expect(afterMove(NO_POSTPONE, from, to, TODAY).postponedCount).toBe(
      counted,
    );
  });

  it('stores the first planned day and the day counted', () => {
    expect(afterMove(NO_POSTPONE, '2026-11-23', TODAY, TODAY)).toEqual({
      ...NO_POSTPONE,
      postponedCount: 1,
      postponedSince: '2026-11-23',
      postponedThrough: '2026-11-23',
    });
  });

  it('keeps the first day when it counts again', () => {
    const once = afterMove(NO_POSTPONE, '2026-11-23', TODAY, TODAY);
    const twice = afterMove(once, TODAY, '2026-11-26', TODAY);
    expect(twice).toMatchObject({
      postponedCount: 2,
      postponedSince: '2026-11-23',
      postponedThrough: TODAY,
    });
  });

  it('does not count today twice when it comes back and leaves again', () => {
    const away = afterMove(NO_POSTPONE, TODAY, '2026-11-26', TODAY);
    const back = afterMove(away, '2026-11-26', TODAY, TODAY);
    expect(afterMove(back, TODAY, '2026-11-27', TODAY).postponedCount).toBe(1);
  });

  it('starts over back in the Questlog, the asked count too', () => {
    const fields = {
      postponedCount: 4,
      postponedSince: '2026-11-20',
      postponedThrough: '2026-11-24',
      postponeAskedAt: 3,
    };
    expect(afterMove(fields, TODAY, null, TODAY)).toEqual(NO_POSTPONE);
  });
});

describe('postponedOf (what a card shows)', () => {
  it('is nothing for a quest never put off', () => {
    expect(postponedOf(quest(TODAY), TODAY)).toBeNull();
    expect(postponedOf(quest(null), TODAY)).toBeNull();
  });

  it('counts a day left behind on read, with it as the first day', () => {
    expect(postponedOf(quest('2026-11-23'), TODAY)).toEqual({
      count: 1,
      since: '2026-11-23',
      question: null,
    });
  });

  it('counts a day left behind once, however long ago', () => {
    const stored = { postponedCount: 2, postponedSince: '2026-11-10' };
    expect(postponedOf(quest('2026-11-12', stored), TODAY)?.count).toBe(3);
  });

  it('does not count a day left behind that a move already stored', () => {
    const stored = afterMove(
      NO_POSTPONE,
      '2026-11-23',
      '2026-11-24',
      '2026-11-23',
    );
    // Moved from the 23rd to the 24th on the 23rd; the 24th is now behind.
    expect(postponedOf(quest('2026-11-24', stored), TODAY)?.count).toBe(2);
    expect(postponedOf(quest('2026-11-23', stored), TODAY)?.count).toBe(1);
  });

  it('is nothing for a completed quest', () => {
    const stored = { postponedCount: 3, postponedSince: '2026-11-20' };
    expect(postponedOf(quest(TODAY, stored, true), TODAY)).toBeNull();
  });
});

describe('when a move asks first', () => {
  it.each([
    ['the move that makes it the 3rd time', TODAY, 2, null, 3],
    ['a quest left behind for the 3rd time', '2026-11-24', 2, null, 3],
    ['the 2nd time', TODAY, 1, null, null],
    ['a move on a later day (does not count)', '2026-11-26', 3, null, null],
    ['right after an answer', TODAY, 3, 3, null],
    ['two after an answer', TODAY, 4, 3, null],
    ['three after an answer', TODAY, 5, 3, 6],
  ])(
    '%s',
    (_, day: string, count: number, askedAt: number | null, question) => {
      const fields = {
        postponedCount: count,
        postponedSince: '2026-11-20',
        postponedThrough: '2026-11-20',
        postponeAskedAt: askedAt,
      };
      expect(postponedOf(quest(day, fields), TODAY)?.question).toBe(question);
    },
  );

  it('asks from 3, then every 3 after an answer', () => {
    expect([2, 3, 4, 5, 6].map((next) => asks(next, null))).toEqual([
      false,
      true,
      true,
      true,
      true,
    ]);
    expect([4, 5, 6, 7].map((next) => asks(next, 3))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it('an answer stores the count the move would bring', () => {
    const fields = {
      postponedCount: 2,
      postponedSince: '2026-11-20',
      postponedThrough: '2026-11-24',
    };
    expect(answered(quest(TODAY, fields), TODAY).postponeAskedAt).toBe(3);
    // Left behind and not stored yet: that day is part of the count.
    expect(
      answered(
        quest('2026-11-24', { ...fields, postponedThrough: '2026-11-21' }),
        TODAY,
      ).postponeAskedAt,
    ).toBe(3);
  });
});
