import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ApiError, apiRequest, configureApiAuth } from '@/lib/api-client';

describe('apiRequest', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('attaches Bearer token and serializes query params', async () => {
    configureApiAuth(async () => 'token-123');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const res = await apiRequest<{ ok: boolean }>('/admin/users', {
      query: { page: 2, search: 'maya', empty: '' },
    });

    expect(res).toEqual({ ok: true });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain('/admin/users?page=2&search=maya');
    expect(String(url)).not.toContain('empty=');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer token-123');
  });

  it('refreshes token once on 401 and retries', async () => {
    const provider = vi.fn()
      .mockResolvedValueOnce('expired-token')
      .mockResolvedValueOnce('fresh-token');
    configureApiAuth(provider);

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'u-1' }), { status: 200 }));

    const res = await apiRequest<{ id: string }>('/users/me');
    expect(res).toEqual({ id: 'u-1' });
    expect(provider).toHaveBeenNthCalledWith(1, false);
    expect(provider).toHaveBeenNthCalledWith(2, true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('parses NestJS domain error envelope into ApiError', async () => {
    configureApiAuth(async () => 'tok');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'CONFLICT',
            message: 'Cannot reduce capacity below 6 active bookings.',
          },
        }),
        { status: 409 },
      ),
    );

    await expect(apiRequest('/admin/classes/sessions/1', { method: 'PATCH' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 'CONFLICT',
      message: 'Cannot reduce capacity below 6 active bookings.',
    } satisfies Partial<ApiError>);
  });
});
