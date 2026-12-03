import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, setCsrfToken } from './api'

const apiUrl = import.meta.env.VITE_API_URL || '/api/v1'

describe('apiRequest', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('always includes browser credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: '1' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await apiRequest('/events')

    expect(fetchMock).toHaveBeenCalledWith(`${apiUrl}/events`, expect.objectContaining({ credentials: 'include' }))
  })

  it('adds CSRF to mutation requests', async () => {
    setCsrfToken('csrf-value')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await apiRequest('/events', { method: 'POST', body: '{}' })
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(new Headers(init.headers).get('X-CSRF-Token')).toBe('csrf-value')
  })

  it('restores /auth/me once when the access cookie expired', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: 'fresh-csrf' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'user-1' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiRequest('/auth/me')).resolves.toEqual({ id: 'user-1' })

    expect(fetchMock).toHaveBeenNthCalledWith(2, `${apiUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('retries a CSRF rejection once with a fresh token', async () => {
    setCsrfToken('old')
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 'INVALID_CSRF_TOKEN', message: 'expiró' }), { status: 403 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: 'new' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(apiRequest('/events', { method: 'POST', body: '{}' })).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(new Headers((fetchMock.mock.calls[2]?.[1] as RequestInit).headers).get('X-CSRF-Token')).toBe('new')
  })
})
