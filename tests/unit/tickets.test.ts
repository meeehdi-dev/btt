import { Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import { ProjectUpdate, TicketCreate, TicketUpdate } from '../../server/domain/schemas'
import { nextStatus, ticketStatuses, ticketStatusIcons } from '../../shared/ticket-status'
import { ticketPriority, ticketStatus } from '../../server/db/schema'
import { ticketPriorities } from '../../shared/ticket-priority'
import { externalUrl } from '../../shared/ticket-url'
import { ticketLinkHost } from '../../app/utils/ticket-link-host'

const decode = <S extends Schema.ConstraintDecoder<unknown>>(schema: S, input: unknown) =>
  Schema.decodeUnknownPromise(schema)(input)

describe('ticket workflow', () => {
  it('orders eight fixed statuses with On hold first and stops at Done', () => {
    expect(ticketStatuses).toEqual([
      'On hold',
      'Idea',
      'Estimate',
      'Develop',
      'Review',
      'Test',
      'Deploy',
      'Done',
    ])
    for (let index = 0; index < ticketStatuses.length - 1; index++)
      expect(nextStatus(ticketStatuses[index]!)).toBe(ticketStatuses[index + 1])
    expect(nextStatus('Done')).toBeNull()
    expect(ticketStatus.enumValues).toEqual(ticketStatuses)
    expect(ticketStatusIcons).toEqual({
      'On hold': 'lucide:pause',
      Idea: 'lucide:lightbulb',
      Estimate: 'lucide:calculator',
      Develop: 'lucide:code',
      Review: 'lucide:eye',
      Test: 'lucide:flask-conical',
      Deploy: 'lucide:rocket',
      Done: 'lucide:circle-check',
    })
  })
  it('validates create/update status, and priority', async () => {
    expect(ticketPriority.enumValues).toEqual(ticketPriorities)
    for (const priority of ticketPriorities) {
      await expect(
        decode(TicketCreate, { releaseId: 'r', title: 'Work', priority }),
      ).resolves.toMatchObject({ priority })
      await expect(decode(TicketUpdate, { priority })).resolves.toEqual({ priority })
    }
    await expect(decode(TicketUpdate, { priority: null })).resolves.toEqual({ priority: null })
    await expect(
      decode(TicketCreate, { releaseId: 'r', title: 'Paused work', status: 'On hold' }),
    ).resolves.toMatchObject({ status: 'On hold' })
    await expect(decode(TicketUpdate, { status: 'On hold' })).resolves.toEqual({
      status: 'On hold',
    })
    await expect(decode(TicketUpdate, { status: 'Done' })).resolves.toEqual({ status: 'Done' })
    await expect(
      decode(TicketCreate, { releaseId: 'r', title: 'Work', priority: 'on-hold' }),
    ).rejects.toThrow()
    await expect(
      decode(TicketCreate, { releaseId: 'r', title: 'Work', status: 'Blocked' }),
    ).rejects.toThrow()
    await expect(decode(TicketCreate, { releaseId: 'r', title: ' ' })).rejects.toThrow()
    await expect(
      decode(TicketCreate, {
        releaseId: 'r',
        title: 'JDA-862',
        externalUrl: 'https://lvmh-maisons.atlassian.net/browse/JDA-862',
      }),
    ).resolves.toMatchObject({ externalUrl: 'https://lvmh-maisons.atlassian.net/browse/JDA-862' })
    await expect(decode(TicketUpdate, { externalUrl: null })).resolves.toEqual({
      externalUrl: null,
    })
    await expect(
      decode(TicketCreate, { releaseId: 'r', title: 'Old shape', links: [] }),
    ).resolves.not.toHaveProperty('links')
    await expect(
      decode(TicketUpdate, { externalUrl: `https://example.com/${'a'.repeat(2000)}` }),
    ).rejects.toThrow()
  })
  it('validates project ticket-link settings and safe URLs', async () => {
    await expect(
      decode(ProjectUpdate, {
        jiraDomain: 'lvmh-maisons.atlassian.net',
        ticketKeyPrefixes: ['JDA', 'LVMHCOM', 'TP2'],
        githubRepository: 'meeehdi-dev/btt',
      }),
    ).resolves.toMatchObject({ ticketKeyPrefixes: ['JDA', 'LVMHCOM', 'TP2'] })
    await expect(
      decode(ProjectUpdate, { jiraDomain: null, ticketKeyPrefixes: [], githubRepository: null }),
    ).resolves.toEqual({ jiraDomain: null, ticketKeyPrefixes: [], githubRepository: null })
    for (const invalid of [
      { jiraDomain: 'https://lvmh-maisons.atlassian.net' },
      { jiraDomain: 'LVMH.atlassian.net' },
      { ticketKeyPrefixes: ['jda'] },
      { ticketKeyPrefixes: ['J'] },
      { ticketKeyPrefixes: ['1AB'] },
      { githubRepository: 'btt' },
      { githubRepository: 'Owner/Repo' },
    ])
      await expect(decode(ProjectUpdate, invalid)).rejects.toThrow()
    expect(externalUrl('https://example.com/path')).toBe('https://example.com/path')
    expect(ticketLinkHost('https://jira.atlassian.com/browse/NXMR-1')).toBe('jira.atlassian.com')
    expect(() => externalUrl('javascript:alert(1)')).toThrow()
    expect(() => externalUrl('https://user:pass@example.com')).toThrow()
  })
})
