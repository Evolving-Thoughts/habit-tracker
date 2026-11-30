import { addDays } from '../../common/date/local-day';
import type { ProgressReason, Difficulty } from './progress-rules';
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
  difficulty: Difficulty,
  reason: ProgressReason = 'chosen',
  mode: SeriesChange['mode'] = 'streak',
): SeriesChange => ({ day, mode, difficulty, reason });

/** The rules apply from before the first unit on. */
const on = (difficulty: Difficulty) => [change('2026-11-01', difficulty)];

describe('series', () => {
  describe.each<{
    name: string;
    units: SeriesUnit[];
    changes: SeriesChange[];
    expected: Partial<ReturnType<typeof series>>;
  }>([
    {
      name: 'Hardcore counts done runs in a row',
      units: runs('dddd'),
      changes: on('hardcore'),
      expected: { current: 4, best: 4, jokers: 0, held: null },
    },
    {
      name: 'Hardcore holds the series at a missed run',
      units: runs('ddmd'),
      changes: on('hardcore'),
      expected: {
        current: 2,
        held: {
          since: '2026-11-04',
          from: 'hardcore',
          keepDifficulty: 'relaxed',
        },
      },
    },
    {
      name: 'Hardcore counts a hand skip as missed',
      units: runs('dddddddd s'),
      changes: on('hardcore'),
      expected: {
        current: 8,
        held: {
          since: '2026-11-10',
          from: 'hardcore',
          keepDifficulty: 'adventure',
        },
      },
    },
    {
      name: 'Abenteuer earns a joker per 7 done runs and spends it on a miss',
      units: runs('ddddddd md'),
      changes: on('adventure'),
      expected: { current: 8, jokers: 0, held: null },
    },
    {
      name: 'Abenteuer holds at most 2 jokers',
      units: runs('ddddddd ddddddd ddddddd'),
      changes: on('adventure'),
      expected: { current: 21, jokers: 2 },
    },
    {
      name: 'Abenteuer spends a joker on a hand skip too',
      units: runs('ddddddd sd'),
      changes: on('adventure'),
      expected: { current: 8, jokers: 0, held: null },
    },
    {
      name: 'Abenteuer holds the series at a miss without a joker',
      units: runs('ddmd'),
      changes: on('adventure'),
      expected: {
        current: 2,
        held: {
          since: '2026-11-04',
          from: 'adventure',
          keepDifficulty: 'relaxed',
        },
      },
    },
    {
      name: 'Entspannt does not keep a series whose first week already broke',
      units: runs('dms', '2026-11-13'),
      changes: on('adventure'),
      expected: {
        current: 1,
        held: { since: '2026-11-14', from: 'adventure', keepDifficulty: null },
      },
    },
    {
      name: 'Abenteuer ends at two misses in a row, jokers or not',
      units: runs('ddddddd mnm'),
      changes: on('adventure'),
      expected: {
        current: 7,
        held: { since: '2026-11-11', from: 'adventure', keepDifficulty: null },
      },
    },
    {
      name: 'Abenteuer earns a joker per 4 met weeks of a weekly goal',
      units: [
        week('2026-10-05', 2, 2),
        week('2026-10-12', 2, 2),
        week('2026-10-19', 3, 2),
        week('2026-10-26', 2, 2),
        week('2026-11-02', 1, 2),
        week('2026-11-09', 2, 2),
      ],
      changes: [change('2026-10-01', 'adventure')],
      expected: { current: 5, jokers: 0, held: null },
    },
    {
      name: 'Entspannt counts a week with one miss (6 of 7)',
      units: runs('ddddddm dddmddd'),
      changes: on('relaxed'),
      expected: { current: 2, held: null },
    },
    {
      name: 'Entspannt holds at a week with two misses (5 of 7)',
      units: runs('ddddddd ddmdmdd d'),
      changes: on('relaxed'),
      expected: {
        current: 1,
        held: { since: '2026-11-15', from: 'relaxed', keepDifficulty: null },
      },
    },
    {
      name: 'Entspannt lets the running week break nothing',
      units: runs('ddddddd ddddddd mmdd'),
      changes: on('relaxed'),
      expected: { current: 2, held: null },
    },
    {
      name: 'Entspannt counts the running week once it qualifies',
      units: runs('ddddddd ddddddd dd'),
      changes: on('relaxed'),
      expected: { current: 3 },
    },
    {
      name: 'Entspannt takes a weekly goal week one short of its goal',
      units: [week('2026-11-02', 2, 3), week('2026-11-09', 3, 3)],
      changes: on('relaxed'),
      expected: { current: 2, held: null },
    },
    {
      name: 'Entspannt misses a weekly goal week two short',
      units: [week('2026-11-02', 3, 3), week('2026-11-09', 1, 3)],
      changes: on('relaxed'),
      expected: {
        current: 1,
        held: { since: '2026-11-15', from: 'relaxed', keepDifficulty: null },
      },
    },
    {
      name: 'a break before the history began holds nothing',
      units: runs('ddmdd'),
      changes: [change('2026-11-10', 'hardcore')],
      expected: { current: 2, best: 2, held: null },
    },
    {
      name: 'a hand skip before the history began is neutral',
      units: runs('ddsdd'),
      changes: [change('2026-11-10', 'hardcore')],
      expected: { current: 4 },
    },
    {
      name: 'a break while another mode showed holds nothing',
      units: runs('ddmdd'),
      changes: [change('2026-11-01', 'hardcore', 'chosen', 'none')],
      expected: { mode: 'none', current: 0, best: 0, held: null },
    },
  ])('$name', ({ units, changes, expected }) => {
    it('judges as the difficulty says', () => {
      expect(series(units, changes, TODAY)).toMatchObject(expected);
    });
  });

  describe('a held series and its decision', () => {
    const units = runs('dddmddd');
    const held = [change('2026-11-01', 'hardcore')];

    it('judges the kept series again from its start under the easier difficulty', () => {
      expect(
        series(
          runs('ddddddd dddmddd'),
          [...held, change('2026-11-16', 'adventure', 'kept_by_easier')],
          TODAY,
        ),
      ).toMatchObject({
        difficulty: 'adventure',
        current: 13,
        jokers: 0,
        held: null,
      });
    });

    it('starts a new series after the break when it ends', () => {
      expect(
        series(
          units,
          [...held, change('2026-11-09', 'hardcore', 'ended')],
          TODAY,
        ),
      ).toMatchObject({
        difficulty: 'hardcore',
        current: 3,
        best: 3,
        held: null,
      });
    });

    it('keeps the best when the series ends', () => {
      expect(
        series(
          runs('ddddmd'),
          [...held, change('2026-11-09', 'hardcore', 'ended')],
          TODAY,
        ),
      ).toMatchObject({ current: 1, best: 4 });
    });

    it('holds again when the easier difficulty breaks it too', () => {
      expect(
        series(
          runs('dddmmdd'),
          [...held, change('2026-11-09', 'adventure', 'kept_by_easier')],
          TODAY,
        ),
      ).toMatchObject({
        difficulty: 'adventure',
        held: { since: '2026-11-05', from: 'adventure' },
      });
    });
  });

  describe('changes by hand', () => {
    it('keeps the series when going down and counts it in weeks on Entspannt', () => {
      expect(
        series(
          runs('ddddddd dddd'),
          [change('2026-11-01', 'adventure'), change('2026-11-10', 'relaxed')],
          TODAY,
        ),
      ).toMatchObject({ difficulty: 'relaxed', current: 2, held: null });
    });

    it('starts a Hardcore series at 0', () => {
      expect(
        series(
          runs('ddddddd dd'),
          [
            change('2026-11-01', 'adventure'),
            change('2026-11-09', 'hardcore', 'new_hardcore_series'),
          ],
          TODAY,
        ),
      ).toMatchObject({ difficulty: 'hardcore', current: 2, best: 7 });
    });

    it('lets Entspannt go up 14 days after its last missed unit', () => {
      expect(series(runs('ddmdddd dd'), on('relaxed'), TODAY).raiseFrom).toBe(
        '2026-11-19',
      );
      expect(series(runs('ddmdddd dd'), on('adventure'), TODAY).raiseFrom).toBe(
        null,
      );
    });

    it('counts the 14 days from the start of the history at the earliest', () => {
      expect(
        series(runs('dd'), [change('2026-11-10', 'relaxed')], TODAY).raiseFrom,
      ).toBe('2026-11-24');
    });
  });
});
