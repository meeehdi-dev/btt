import { createApp, toPlainHandler, type EventHandler } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'

// A fake pg client: records the SQL drizzle sends and answers with queued rows
// (drizzle selects in array row mode, so rows are value arrays in select order).
const pg = vi.hoisted(() => ({
  calls: [] as { sql: string; params: unknown[] }[],
  rows: [] as unknown[][],
}))
vi.mock('../../server/db', async () => {
  const { drizzle } = await import('drizzle-orm/node-postgres')
  const schema = await import('../../server/db/schema')
  const client = {
    query: async (query: string | { text: string; values?: unknown[] }, params?: unknown[]) => {
      const sql = typeof query === 'string' ? query : query.text
      pg.calls.push({
        sql,
        params: params ?? (typeof query === 'string' ? [] : query.values) ?? [],
      })
      return { rows: pg.rows.shift() ?? [], fields: [] }
    },
  }
  return { db: drizzle({ client: client as never, schema }) }
})
const session = vi.hoisted(() => ({ user: { id: 'user-1' } as { id: string } | null }))
vi.mock('../../server/utils/auth', () => ({
  auth: { api: { getSession: async () => (session.user ? { user: session.user } : null) } },
}))

const { uniqueProjectLinkSettings, uniqueTicketUrl } = await import('../../server/domain/tickets')
const { default: lookup } = await import('../../server/api/ticket-links/lookup.get')
const { default: createTicket } = await import('../../server/api/tickets/index.post')
const { Effect, Exit } = await import('effect')

const call = (handler: EventHandler, path: string, body?: unknown) =>
  toPlainHandler(createApp().use(handler))({
    method: body === undefined ? 'GET' : 'POST',
    path,
    headers: { host: 'localhost', 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
const ticketId = '01a0f753-0000-7000-8000-000000000001'

afterEach(() => {
  pg.calls = []
  pg.rows = []
  session.user = { id: 'user-1' }
})

describe('ticket link uniqueness', () => {
  it('normalises the link and scopes the lookup to the user, archived tickets included', async () => {
    const exit = await Effect.runPromiseExit(
      uniqueTicketUrl(
        'user-1',
        'https://LVMH-maisons.atlassian.net/jira/browse/jda-862/',
        ticketId,
      ),
    )
    expect(exit).toMatchObject({
      _tag: 'Success',
      value: 'https://lvmh-maisons.atlassian.net/browse/JDA-862',
    })
    const [{ sql, params }] = pg.calls as [{ sql: string; params: unknown[] }]
    expect(sql).toMatch(/"ticket"\."external_url" = \$1/)
    expect(sql).toMatch(/"ticket"\."id" <> \$2/)
    expect(sql).toMatch(/"client"\."user_id" = \$3/)
    expect(sql).not.toMatch(/"ticket"\."archived_at"/)
    expect(params.slice(0, 3)).toEqual([
      'https://lvmh-maisons.atlassian.net/browse/JDA-862',
      ticketId,
      'user-1',
    ])
  })

  it('rejects a link another ticket of the user already has, and skips empty links', async () => {
    pg.rows.push([['other', 'JDA-862']])
    const exit = await Effect.runPromiseExit(
      uniqueTicketUrl('user-1', 'https://lvmh-maisons.atlassian.net/browse/JDA-862'),
    )
    expect(Exit.isFailure(exit) && JSON.stringify(exit.cause)).toContain(
      'already used by ticket \\"JDA-862\\"',
    )
    expect(await Effect.runPromise(uniqueTicketUrl('user-1', null))).toBeNull()
    expect(pg.calls).toHaveLength(1)
  })
})

describe('project ticket-link settings uniqueness', () => {
  it('checks only active projects of the user', async () => {
    const settings = {
      jiraDomain: 'lvmh-maisons.atlassian.net',
      ticketKeyPrefixes: ['RI'],
      githubRepository: 'o/r',
    }
    await Effect.runPromise(uniqueProjectLinkSettings('user-1', 'project-1', settings))
    expect(pg.calls).toHaveLength(2)
    for (const { sql, params } of pg.calls) {
      expect(sql).toMatch(/"project"\."archived_at" is null/)
      expect(sql).toMatch(/"client"\."archived_at" is null/)
      expect(sql).toMatch(/"client"\."user_id" = \$\d+/)
      expect(params).toContain('user-1')
      expect(params).toContain('project-1')
    }
    pg.rows.push([['Digital Fabrik']])
    const exit = await Effect.runPromiseExit(
      uniqueProjectLinkSettings('user-1', 'project-2', settings),
    )
    expect(JSON.stringify(Exit.isFailure(exit) && exit.cause)).toContain('Digital Fabrik')
  })
})

describe('GET /api/ticket-links/lookup', () => {
  it('validates its query', async () => {
    expect((await call(lookup, '/')).status).toBe(400)
    expect((await call(lookup, '/?url=a&url=b')).status).toBe(400)
    expect((await call(lookup, '/?url=javascript:alert(1)')).status).toBe(400)
    expect(
      (await call(lookup, `/?url=${encodeURIComponent('https://example.com')}&exceptTicketId=x`))
        .status,
    ).toBe(400)
    expect(pg.calls).toHaveLength(0)
  })

  it('returns the normalised link and the owning ticket', async () => {
    pg.rows.push([[ticketId, 'RI-1']])
    const res = await call(
      lookup,
      `/?url=${encodeURIComponent('https://x.atlassian.net/jira/browse/ri-1')}`,
    )
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body as string)).toEqual({
      url: 'https://x.atlassian.net/browse/RI-1',
      ticket: { id: ticketId, title: 'RI-1' },
    })
  })

  it('requires a session', async () => {
    session.user = null
    expect((await call(lookup, '/?url=https%3A%2F%2Fexample.com')).status).toBe(401)
  })
})

describe('POST /api/tickets', () => {
  it('checks the session before reading the body', async () => {
    session.user = null
    expect((await call(createTicket, '/', '{not json')).status).toBe(401)
    expect((await call(createTicket, '/', { releaseId: 1 })).status).toBe(401)
  })
})
