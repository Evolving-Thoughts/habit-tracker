import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { Clock } from '../common/clock';
import {
  fingerprintOf,
  IdempotencyService,
  KEY_LIFETIME_MS,
} from './idempotency.service';

const NOW = new Date('2026-12-11T08:00:00Z');
const clock = { now: () => NOW } as Clock;
const FP = fingerprintOf('POST', '/todos', { title: 'Brot' });

/** A database whose reserve answers come from `reserved`, rows from `held`. */
function fakeDb(reserved: boolean[], held: unknown[]) {
  const query = jest.fn(() => Promise.resolve(reserved.shift() ? [{}] : []));
  const repo = {
    findOneBy: jest.fn(() => Promise.resolve(held.shift() ?? null)),
    delete: jest.fn(() => Promise.resolve()),
  };
  const db = { query, getRepository: () => repo } as unknown as DataSource;
  return { db, query, repo };
}

describe('fingerprintOf', () => {
  it('is the same for the same write and differs for another', () => {
    expect(fingerprintOf('post', '/todos', { title: 'Brot' })).toBe(FP);
    expect(fingerprintOf('POST', '/todos', { title: 'Milch' })).not.toBe(FP);
    expect(fingerprintOf('PATCH', '/todos', { title: 'Brot' })).not.toBe(FP);
    expect(fingerprintOf('POST', '/todos/1', { title: 'Brot' })).not.toBe(FP);
  });
});

describe('IdempotencyService.claim', () => {
  it('runs the write when the key is free, scoped to the person', async () => {
    const { db, query } = fakeDb([true], []);
    const service = new IdempotencyService(db, clock);
    expect(await service.claim('user-a', 'key-1234', FP)).toEqual({
      kind: 'run',
    });
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      'user-a',
      'key-1234',
      FP,
      NOW,
      new Date(NOW.getTime() - KEY_LIFETIME_MS),
    ]);
  });

  it('answers a repeat with the stored answer', async () => {
    const { db } = fakeDb(
      [false],
      [{ fingerprint: FP, answer: { body: { id: 7 } } }],
    );
    const service = new IdempotencyService(db, clock);
    expect(await service.claim('user-a', 'key-1234', FP)).toEqual({
      kind: 'replay',
      answer: { body: { id: 7 } },
    });
  });

  it('refuses the key for a different write', async () => {
    const { db } = fakeDb([false], [{ fingerprint: 'other', answer: null }]);
    const service = new IdempotencyService(db, clock);
    await expect(service.claim('user-a', 'key-1234', FP)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('waits for the first try and runs once it freed the key', async () => {
    const { db, query } = fakeDb(
      [false, false, true],
      [{ fingerprint: FP, answer: null }, null],
    );
    const service = new IdempotencyService(db, clock);
    expect(await service.claim('user-a', 'key-1234', FP, 1000)).toEqual({
      kind: 'run',
    });
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('gives up with 409 while the first try is still running', async () => {
    const { db } = fakeDb([false], [{ fingerprint: FP, answer: null }]);
    const service = new IdempotencyService(db, clock);
    await expect(service.claim('user-a', 'key-1234', FP, 0)).rejects.toThrow(
      ConflictException,
    );
  });
});

describe('IdempotencyService.complete and release', () => {
  it('stores an empty answer without a body', async () => {
    const { db, query } = fakeDb([], []);
    const service = new IdempotencyService(db, clock);
    await service.complete('user-a', 'key-1234', undefined);
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      'user-a',
      'key-1234',
      '{}',
    ]);
    await service.complete('user-a', 'key-1234', { id: 1 });
    expect(query).toHaveBeenLastCalledWith(expect.any(String), [
      'user-a',
      'key-1234',
      '{"body":{"id":1}}',
    ]);
  });
});

describe('IdempotencyService.removeExpired', () => {
  it('removes every person’s old keys even when one fails', async () => {
    const execute = jest
      .fn()
      .mockRejectedValueOnce(new Error('lost'))
      .mockResolvedValueOnce({});
    const where = jest.fn(() => ({ execute }));
    const builder = {
      select: () => builder,
      where: () => builder,
      getRawMany: () => Promise.resolve([{ userId: 'a' }, { userId: 'b' }]),
      delete: () => ({ where }),
    };
    const db = {
      getRepository: () => ({ createQueryBuilder: () => builder }),
    } as unknown as DataSource;
    const service = new IdempotencyService(db, clock);
    expect(await service.removeExpired()).toBe(1);
    expect(execute).toHaveBeenCalledTimes(2);
    expect(where).toHaveBeenLastCalledWith(expect.any(String), {
      userId: 'b',
      before: new Date(NOW.getTime() - KEY_LIFETIME_MS),
    });
  });
});
