import { addDays } from '../../common/date/local-day';
import type { ProgressReason, StreakLevel } from './progress-rules';
import { series, type SeriesChange, type SeriesUnit } from './series';

// Friday 2026-11-20; 2026-11-02 is a Monday.
const TODAY = '2026-11-20';
const MONDAY = '2026-11-02';

/**
 * Runs of a daily rhythm from `from` on, one letter per day: d done,
 * m missed, s skipped by hand, n neutral, . no run.
 */
function runs(pattern: string, from = MONDAY): SeriesUnit[] {
  const outcomes = {
    d: 'done',
    m: 'missed',
    s: 'skipped',
    n: 'neutral',
  } as const;
  return [...pattern.replace(/ /g, '')].flatMap((letter, offset) =>
    letter === '.'
      ? []
      : [
          {
            kind: 'run' as const,
            at: addDays(from, offset),
            outcome: outcomes[letter as keyof typeof outcomes],
          },
        ],
  );
}

const week = (
  monday: string,
  completions: number,
  target: number,
  settled = true,
): SeriesUnit => ({
  kind: 'week',
  at: addDays(monday, 6),
  completions,
  target,
  settled,
});

const change = (
  day: string,
  level: StreakLevel,
  reason: ProgressReason = 'chosen',
  mode: SeriesChange['mode'] = 'streak',
): SeriesChange => ({ day, mode, level, reason });

/** The rules apply from before the first unit on. */
const on = (level: StreakLevel) => [change('2026-11-01', level)];

describe('series', () => {
  describe.each<{
    name: string;
    units: SeriesUnit[];
    changes: SeriesChange[];
    expected: Partial<ReturnType<typeof series>>;
  }>([
    {
      name: 'Streng counts done runs in a row',
      units: runs('dddd'),
      changes: on('strict'),
      expected: { current: 4, best: 4, jokers: 0, held: null },
    },
    {
      name: 'Streng holds the series at a missed run',
      units: runs('ddmd'),
      changes: on('strict'),
      expected: {
        current: 2,
        held: { since: '2026-11-04', from: 'strict', keepLevel: 'easy' },
      },
    },
    {
      name: 'Streng counts a hand skip as missed',
      units: runs('dddddddd s'),
      changes: on('strict'),
      expected: {
        current: 8,
        held: { since: '2026-11-10', from: 'strict', keepLevel: 'normal' },
      },
    },
    {
      name: 'Normal earns a joker per 7 done runs and spends it on a miss',
      units: runs('ddddddd md'),
      changes: on('normal'),
      expected: { current: 8, jokers: 0, held: null },
    },
    {
      name: 'Normal holds at most 2 jokers',
      units: runs('ddddddd ddddddd ddddddd'),
      changes: on('normal'),
      expected: { current: 21, jokers: 2 },
    },
    {
      name: 'Normal spends a joker on a hand skip too',
      units: runs('ddddddd sd'),
      changes: on('normal'),
      expected: { current: 8, jokers: 0, held: null },
    },
    {
      name: 'Normal holds the series at a miss without a joker',
      units: runs('ddmd'),
      changes: on('normal'),
      expected: {
        current: 2,
        held: { since: '2026-11-04', from: 'normal', keepLevel: 'easy' },
      },
    },
    {
      name: 'Locker does not keep a series whose first week already broke',
      units: runs('dms', '2026-11-13'),
      changes: on('normal'),
      expected: {
        current: 1,
        held: { since: '2026-11-14', from: 'normal', keepLevel: null },
      },
    },
    {
      name: 'Normal ends at two misses in a row, jokers or not',
      units: runs('ddddddd mnm'),
      changes: on('normal'),
      expected: {
        current: 7,
        held: { since: '2026-11-11', from: 'normal', keepLevel: null },
      },
    },
    {
      name: 'Normal earns a joker per 4 met weeks of a weekly goal',
      units: [
        week('2026-10-05', 2, 2),
        week('2026-10-12', 2, 2),
        week('2026-10-19', 3, 2),
        week('2026-10-26', 2, 2),
        week('2026-11-02', 1, 2),
        week('2026-11-09', 2, 2),
      ],
      changes: [change('2026-10-01', 'normal')],
      expected: { current: 5, jokers: 0, held: null },
    },
    {
      name: 'Locker counts a week with one miss (6 of 7)',
      units: runs('ddddddm dddmddd'),
      changes: on('easy'),
      expected: { current: 2, held: null },
    },
    {
      name: 'Locker holds at a week with two misses (5 of 7)',
      units: runs('ddddddd ddmdmdd d'),
      changes: on('easy'),
      expected: {
        current: 1,
        held: { since: '2026-11-15', from: 'easy', keepLevel: null },
      },
    },
    {
      name: 'Locker lets the running week break nothing',
      units: runs('ddddddd ddddddd mmdd'),
      changes: on('easy'),
      expected: { current: 2, held: null },
    },
    {
      name: 'Locker counts the running week once it qualifies',
      units: runs('ddddddd ddddddd dd'),
      changes: on('easy'),
      expected: { current: 3 },
    },
    {
      name: 'Locker takes a weekly goal week one short of its goal',
      units: [week('2026-11-02', 2, 3), week('2026-11-09', 3, 3)],
      changes: on('easy'),
      expected: { current: 2, held: null },
    },
    {
      name: 'Locker misses a weekly goal week two short',
      units: [week('2026-11-02', 3, 3), week('2026-11-09', 1, 3)],
      changes: on('easy'),
      expected: {
        current: 1,
        held: { since: '2026-11-15', from: 'easy', keepLevel: null },
      },
    },
    {
      name: 'a break before the history began holds nothing',
      units: runs('ddmdd'),
      changes: [change('2026-11-10', 'strict')],
      expected: { current: 2, best: 2, held: null },
    },
    {
      name: 'a hand skip before the history began is neutral',
      units: runs('ddsdd'),
      changes: [change('2026-11-10', 'strict')],
      expected: { current: 4 },
    },
    {
      name: 'a break while another mode showed holds nothing',
      units: runs('ddmdd'),
      changes: [change('2026-11-01', 'strict', 'chosen', 'none')],
      expected: { mode: 'none', current: 0, best: 0, held: null },
    },
  ])('$name', ({ units, changes, expected }) => {
    it('judges as the level says', () => {
      expect(series(units, changes, TODAY)).toMatchObject(expected);
    });
  });

  describe('a held series and its decision', () => {
    const units = runs('dddmddd');
    const held = [change('2026-11-01', 'strict')];

    it('judges the kept series again from its start under the easier level', () => {
      expect(
        series(
          runs('ddddddd dddmddd'),
          [...held, change('2026-11-16', 'normal', 'kept_by_easier')],
          TODAY,
        ),
      ).toMatchObject({ level: 'normal', current: 13, jokers: 0, held: null });
    });

    it('starts a new series after the break when it ends', () => {
      expect(
        series(
          units,
          [...held, change('2026-11-09', 'strict', 'ended')],
          TODAY,
        ),
      ).toMatchObject({ level: 'strict', current: 3, best: 3, held: null });
    });

    it('keeps the best when the series ends', () => {
      expect(
        series(
          runs('ddddmd'),
          [...held, change('2026-11-09', 'strict', 'ended')],
          TODAY,
        ),
      ).toMatchObject({ current: 1, best: 4 });
    });

    it('holds again when the easier level breaks it too', () => {
      expect(
        series(
          runs('dddmmdd'),
          [...held, change('2026-11-09', 'normal', 'kept_by_easier')],
          TODAY,
        ),
      ).toMatchObject({
        level: 'normal',
        held: { since: '2026-11-05', from: 'normal' },
      });
    });
  });

  describe('changes by hand', () => {
    it('keeps the series when going down and counts it in weeks on Locker', () => {
      expect(
        series(
          runs('ddddddd dddd'),
          [change('2026-11-01', 'normal'), change('2026-11-10', 'easy')],
          TODAY,
        ),
      ).toMatchObject({ level: 'easy', current: 2, held: null });
    });

    it('starts a Streng series at 0', () => {
      expect(
        series(
          runs('ddddddd dd'),
          [
            change('2026-11-01', 'normal'),
            change('2026-11-09', 'strict', 'new_strict_series'),
          ],
          TODAY,
        ),
      ).toMatchObject({ level: 'strict', current: 2, best: 7 });
    });

    it('lets Locker go up 14 days after its last missed unit', () => {
      expect(series(runs('ddmdddd dd'), on('easy'), TODAY).raiseFrom).toBe(
        '2026-11-19',
      );
      expect(series(runs('ddmdddd dd'), on('normal'), TODAY).raiseFrom).toBe(
        null,
      );
    });

    it('counts the 14 days from the start of the history at the earliest', () => {
      expect(
        series(runs('dd'), [change('2026-11-10', 'easy')], TODAY).raiseFrom,
      ).toBe('2026-11-24');
    });
  });
});
