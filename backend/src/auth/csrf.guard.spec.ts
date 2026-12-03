import { ExecutionContext } from '@nestjs/common';
import { CsrfGuard } from './csrf.guard';
import { csrfForSession } from './csrf-token';

describe('CsrfGuard', () => {
  const secret = 'test-secret-that-is-long-enough-for-csrf';
  const getOne = jest.fn();
  const queryBuilder = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne,
  };
  const repository = { createQueryBuilder: jest.fn(() => queryBuilder) };
  const config = { getOrThrow: () => secret };
  const context = (token?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          user: { id: 'user-1', sessionId: 'session-1' },
          header: (name: string) =>
            name === 'x-csrf-token' ? token : undefined,
        }),
      }),
    }) as ExecutionContext;

  beforeEach(() => {
    jest.clearAllMocks();
    getOne.mockResolvedValue({ id: 'session-1' });
  });

  it('accepts the stable token in both tabs of a session', async () => {
    const guard = new CsrfGuard(repository as never, config as never);
    const first = csrfForSession('session-1', secret);
    const second = csrfForSession('session-1', secret);
    expect(first).toBe(second);
    await expect(guard.canActivate(context(first))).resolves.toBe(true);
    await expect(guard.canActivate(context(second))).resolves.toBe(true);
    expect(csrfForSession('session-2', secret)).not.toBe(first);
  });

  it('rejects an invalid token or a revoked session', async () => {
    const guard = new CsrfGuard(repository as never, config as never);
    await expect(guard.canActivate(context('wrong'))).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_CSRF_TOKEN' }),
    });
    getOne.mockResolvedValue(null);
    await expect(
      guard.canActivate(context(csrfForSession('session-1', secret))),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_CSRF_TOKEN' }),
    });
  });
});
