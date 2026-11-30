import type { SeriesUnit } from './series';
import { strength, strengthTrail } from './strength';

const run = (
  at: string,
  outcome: 'done' | 'missed' | 'skipped' | 'neutral',
): SeriesUnit => ({ kind: 'run', at, outcome });

const week = (sunday: string, completions: number, target = 4): SeriesUnit => ({
  kind: 'week',
  at: sunday,
  completions,
  target,
  settled: true,
});

const days = (count: number, outcome: 'done' | 'missed') =>
  Array.from({ length: count }, (_, index) =>
    run(`2026-10-${String(index + 1).padStart(2, '0')}`, outcome),
  );

describe('strength', () => {
  it.each<{ name: string; units: SeriesUnit[]; expected: number }>([
    { name: 'starts at 0', units: [], expected: 0 },
    {
      name: 'reaches half after 13 done units',
      units: days(13, 'done'),
      expected: 50,
    },
    {
      name: 'stays at 0 with only misses',
      units: days(5, 'missed'),
      expected: 0,
    },
    {
      name: 'leaves neutral units out',
      units: [run('2026-10-01', 'done'), run('2026-10-02', 'neutral')],
      expected: 5,
    },
    {
      name: 'falls on a missed unit',
      units: [...days(13, 'done'), run('2026-10-20', 'missed')],
      expected: 47,
    },
    {
      name: 'counts a hand skip as missed',
      units: [...days(13, 'done'), run('2026-10-20', 'skipped')],
      expected: 47,
    },
    {
      name: 'takes the share of a settled weekly goal week',
      units: [
        {
          kind: 'week',
          at: '2026-10-04',
          completions: 1,
          target: 2,
          settled: true,
        },
      ],
      expected: 9,
    },
    {
      name: 'takes 10 % more at the second miss in a row',
      units: [
        ...days(13, 'done'),
        run('2026-10-20', 'missed'),
        run('2026-10-21', 'missed'),
      ],
      expected: 40,
    },
    {
      name: 'takes 15 % more from the third miss in a row on',
      units: [
        ...days(13, 'done'),
        run('2026-10-20', 'missed'),
        run('2026-10-21', 'missed'),
        run('2026-10-22', 'missed'),
      ],
      expected: 33,
    },
    {
      name: 'ends a row of misses at a done unit',
      units: [
        ...days(13, 'done'),
        run('2026-10-20', 'missed'),
        run('2026-10-21', 'done'),
        run('2026-10-22', 'missed'),
      ],
      expected: 48,
    },
    {
      name: 'takes runs further apart as bigger steps',
      units: days(9, 'done').map((unit) => ({ ...unit, everyDays: 7 / 3 })),
      expected: 52,
    },
    {
      name: 'counts a week below half its goal as a miss',
      units: [
        week('2026-10-04', 4),
        week('2026-10-11', 4),
        week('2026-10-18', 4),
        week('2026-10-25', 1),
        week('2026-11-01', 1),
      ],
      expected: 39,
    },
    {
      name: 'lets a week at half its goal neither add to nor end a row',
      units: [
        week('2026-10-04', 4),
        week('2026-10-11', 4),
        week('2026-10-18', 4),
        week('2026-10-25', 1),
        week('2026-11-01', 2),
        week('2026-11-08', 1),
      ],
      expected: 39,
    },
    {
      name: 'leaves an unsettled week below its goal out',
      units: [
        {
          kind: 'week',
          at: '2026-10-04',
          completions: 1,
          target: 2,
          settled: false,
        },
      ],
      expected: 0,
    },
  ])('$name', ({ units, expected }) => {
    expect(strength(units, '2026-09-01')).toBe(expected);
  });

  it('keeps each counted unit with the level before and after', () => {
    expect(
      strengthTrail(
        [
          ...days(13, 'done'),
          run('2026-10-20', 'missed'),
          run('2026-10-21', 'neutral'),
          run('2026-10-22', 'missed'),
        ],
        '2026-09-01',
      ),
    ).toMatchObject({
      value: 40,
      missesInARow: 2,
      steps: expect.arrayContaining([
        { at: '2026-10-20', outcome: 'missed', before: 50, after: 47 },
        { at: '2026-10-22', outcome: 'missed', before: 47, after: 40 },
      ]) as unknown,
    });
  });

  it('calls a week at half its goal partial', () => {
    expect(strengthTrail([week('2026-10-04', 2)], null).steps).toEqual([
      { at: '2026-10-04', outcome: 'partial', before: 0, after: 12 },
    ]);
  });

  it('leaves a hand skip from before the history out', () => {
    expect(strength([run('2026-10-01', 'skipped')], '2026-10-02')).toBe(0);
    expect(
      strength([...days(13, 'done'), run('2026-10-20', 'skipped')], null),
    ).toBe(50);
  });
});
