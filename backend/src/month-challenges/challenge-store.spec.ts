import type { EntityManager } from 'typeorm';
import { atWallClockMinutes } from '../common/date/local-day';
import {
  challengeResult,
  challengeStanding,
  freezeResult,
} from './challenge-store';
import { MonthChallengeEntity } from './month-challenge.entity';

/* A manager that refuses every read: the frozen result needs none. */
const noReads = new Proxy(
  {},
  {
    get: () => {
      throw new Error('Expected no database access');
    },
  },
) as EntityManager;

const november = (fields: Partial<MonthChallengeEntity>) =>
  Object.assign(new MonthChallengeEntity(), {
    id: 1,
    month: '2026-11-01',
    startDate: '2026-11-01',
    endedAt: null,
    habitId: 4,
    doneCount: null,
    dueCount: null,
    ...fields,
  });

const december = atWallClockMinutes('2026-12-03', 9 * 60);

describe('the result of a closed challenge', () => {
  it('is the frozen one once stored, without counting again', async () => {
    const frozen = november({ doneCount: 18, dueCount: 25 });
    await expect(challengeResult(noReads, frozen, december)).resolves.toEqual({
      done: 18,
      due: 25,
    });
    await expect(freezeResult(noReads, frozen, december)).resolves.toBe(false);
  });

  it('stands as that result, nothing left and no run today', async () => {
    const frozen = november({ doneCount: 18, dueCount: 25 });
    await expect(challengeStanding(noReads, frozen, december)).resolves.toEqual(
      {
        tally: { done: 18, missed: 7, remaining: 0 },
        today: { state: 'none' },
      },
    );
  });
});
