import { BadRequestException, type ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of, throwError } from 'rxjs';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import type { Claim, IdempotencyService } from './idempotency.service';

function contextOf(req: Record<string, unknown>): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const write = (headers: Record<string, unknown> = {}) => ({
  method: 'POST',
  originalUrl: '/todos',
  body: { title: 'Brot' },
  headers: { 'idempotency-key': 'key-12345678', ...headers },
  authUser: { id: 'user-a' },
});

function setup(claim: Claim | Error = { kind: 'run' }) {
  const keys = {
    claim: jest.fn(() =>
      claim instanceof Error ? Promise.reject(claim) : Promise.resolve(claim),
    ),
    complete: jest.fn(() => Promise.resolve()),
    release: jest.fn(() => Promise.resolve()),
  };
  const interceptor = new IdempotencyInterceptor(
    keys as unknown as IdempotencyService,
  );
  return { keys, interceptor };
}

describe('IdempotencyInterceptor', () => {
  it('lets reads, writes without a key and anonymous writes through', async () => {
    const { keys, interceptor } = setup();
    const handle = jest.fn(() => of('ok'));
    for (const req of [
      { ...write(), method: 'GET' },
      { ...write(), headers: {} },
      { ...write(), authUser: undefined },
    ])
      expect(
        await firstValueFrom(interceptor.intercept(contextOf(req), { handle })),
      ).toBe('ok');
    expect(handle).toHaveBeenCalledTimes(3);
    expect(keys.claim).not.toHaveBeenCalled();
  });

  it('refuses a malformed key', () => {
    const { interceptor } = setup();
    expect(() =>
      interceptor.intercept(contextOf(write({ 'idempotency-key': 'kurz' })), {
        handle: () => of('ok'),
      }),
    ).toThrow(BadRequestException);
  });

  it('runs a first write and stores its answer under the person', async () => {
    const { keys, interceptor } = setup();
    const answer = await firstValueFrom(
      interceptor.intercept(contextOf(write()), {
        handle: () => of({ id: 3 }),
      }),
    );
    expect(answer).toEqual({ id: 3 });
    expect(keys.claim).toHaveBeenCalledWith(
      'user-a',
      'key-12345678',
      expect.stringMatching(/^[0-9a-f]{64}$/),
    );
    expect(keys.complete).toHaveBeenCalledWith('user-a', 'key-12345678', {
      id: 3,
    });
  });

  it('answers a repeat without running the write again', async () => {
    const { interceptor } = setup({
      kind: 'replay',
      answer: { body: { id: 3 } },
    });
    const handle = jest.fn(() => of({ id: 4 }));
    const answer = await firstValueFrom(
      interceptor.intercept(contextOf(write()), { handle }),
    );
    expect(answer).toEqual({ id: 3 });
    expect(handle).not.toHaveBeenCalled();
  });

  it('frees the key when the write fails, and keeps the error', async () => {
    const { keys, interceptor } = setup();
    const failure = new Error('kaputt');
    await expect(
      firstValueFrom(
        interceptor.intercept(contextOf(write()), {
          handle: () => throwError(() => failure),
        }),
      ),
    ).rejects.toBe(failure);
    expect(keys.release).toHaveBeenCalledWith('user-a', 'key-12345678');
    expect(keys.complete).not.toHaveBeenCalled();
  });

  it('still answers when the answer could not be stored', async () => {
    const { keys, interceptor } = setup();
    keys.complete.mockRejectedValueOnce(new Error('db weg'));
    const answer = await firstValueFrom(
      interceptor.intercept(contextOf(write()), {
        handle: () => of({ id: 5 }),
      }),
    );
    expect(answer).toEqual({ id: 5 });
  });

  it('does not run the write when the key is refused', async () => {
    const { interceptor } = setup(new Error('refused'));
    const handle = jest.fn(() => of('ok'));
    await expect(
      firstValueFrom(interceptor.intercept(contextOf(write()), { handle })),
    ).rejects.toThrow('refused');
    expect(handle).not.toHaveBeenCalled();
  });
});
