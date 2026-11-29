import type { SeriesUnit } from './series';
import { strength } from './strength';

const run = (
  at: string,
  outcome: 'done' | 'missed' | 'skipped' | 'neutral',
): SeriesUnit => ({ kind: 'run', at, outcome });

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
      expected: 3,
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

  it('leaves a hand skip from before the history out', () => {
    expect(strength([run('2026-10-01', 'skipped')], '2026-10-02')).toBe(0);
    expect(
      strength([...days(13, 'done'), run('2026-10-20', 'skipped')], null),
    ).toBe(50);
  });
});
