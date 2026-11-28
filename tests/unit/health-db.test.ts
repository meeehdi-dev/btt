import { createApp, toPlainHandler } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'

const execute = vi.hoisted(() => vi.fn())
vi.mock('../../server/db', () => ({ db: { execute } }))

const { default: handler } = await import('../../server/api/health/db.get')
const plain = toPlainHandler(createApp().use(handler))
const call = (headers: Record<string, string>) => plain({ method: 'GET', path: '/', headers })

afterEach(() => {
  execute.mockReset()
  vi.useRealTimers()
})

describe('GET /api/health/db', () => {
  it('returns 200 when the database answers', async () => {
    execute.mockResolvedValue([])
    const res = await call({ host: 'localhost:3000' })
    expect(res.status).toBe(200)
    expect(Object.fromEntries(res.headers)['cache-control']).toBe('no-store')
    expect(JSON.parse(res.body as string)).toEqual({ status: 'ok' })
  })

  it('returns 503 without details when the database throws', async () => {
    execute.mockRejectedValue(new Error('secret'))
    const res = await call({ host: '127.0.0.1' })
    expect(res.status).toBe(503)
    expect(JSON.parse(res.body as string)).toEqual({ status: 'error' })
  })

  it('returns 503 when the database times out', async () => {
    vi.useFakeTimers()
    execute.mockReturnValue(new Promise(() => {}))
    const pending = call({ host: 'localhost' })
    await vi.advanceTimersByTimeAsync(2100)
    expect((await pending).status).toBe(503)
  })

  it.each<Record<string, string>>([
    { host: 'localhost:3000', 'x-forwarded-for': '1.2.3.4' },
    { host: 'nxmr.meeehdi.dev' },
  ])('returns 404 for public-looking requests', async (headers) => {
    expect((await call(headers)).status).toBe(404)
    expect(execute).not.toHaveBeenCalled()
  })
})
