import { describe, expect, it } from 'vitest'
import {
  linkReleaseChoice,
  matchTicketUrl,
  nextTicketTitle,
  normalizeTicketUrl,
  parseTicketUrl,
  ticketUrlTitle,
  type TicketUrlProject,
} from '../../shared/ticket-url-match'

const projects: TicketUrlProject[] = [
  {
    id: 'fabrik',
    jiraDomain: 'lvmh-maisons.atlassian.net',
    ticketKeyPrefixes: ['JDA', 'LVMHCOM', 'PRZ', 'RI'],
    githubRepository: null,
  },
  {
    id: 'diptyque',
    jiraDomain: 'diptyqueparis.atlassian.net',
    ticketKeyPrefixes: ['TP2'],
    githubRepository: 'meeehdi-dev/btt',
  },
  {
    id: 'other-host-same-prefix',
    jiraDomain: 'vo2group.atlassian.net',
    ticketKeyPrefixes: ['JDA'],
    githubRepository: null,
  },
]

describe('ticket url normalisation', () => {
  it('canonicalises the Jira issue link forms to /browse/KEY', () => {
    const expected = 'https://lvmh-maisons.atlassian.net/browse/JDA-862'
    for (const input of [
      'https://lvmh-maisons.atlassian.net/browse/JDA-862',
      'https://LVMH-Maisons.atlassian.net/browse/jda-862/',
      'http://lvmh-maisons.atlassian.net/jira/browse/JDA-862?focusedCommentId=1#comment',
      'https://lvmh-maisons.atlassian.net/jira/software/projects/JDA/boards/1?selectedIssue=JDA-862',
      '  https://lvmh-maisons.atlassian.net/browse/JDA-862  ',
    ])
      expect(normalizeTicketUrl(input)).toBe(expected)
  })

  it('canonicalises GitHub issue links and lower-cases the repository', () => {
    expect(normalizeTicketUrl('https://www.github.com/Meeehdi-Dev/BTT/issues/42/?x=1#top')).toBe(
      'https://github.com/meeehdi-dev/btt/issues/42',
    )
  })

  it('keeps other links whole and rejects non-web URLs', () => {
    expect(normalizeTicketUrl('https://Docs.Example.com/d/1?tab=t.0#h')).toBe(
      'https://docs.example.com/d/1?tab=t.0#h',
    )
    expect(parseTicketUrl('https://example.com/browse/not-a-key').jira).toBeUndefined()
    expect(() => normalizeTicketUrl('ftp://example.com/a')).toThrow()
    expect(() => normalizeTicketUrl('not a url')).toThrow()
  })
})

describe('ticket url matching', () => {
  it('matches Jira links by host and prefix, case-insensitively', () => {
    expect(
      matchTicketUrl('https://lvmh-maisons.atlassian.net/jira/browse/ri-700', projects),
    ).toEqual({
      project: projects[0],
      title: 'RI-700',
      url: 'https://lvmh-maisons.atlassian.net/browse/RI-700',
    })
  })

  it('uses the host to separate projects sharing a prefix', () => {
    expect(
      matchTicketUrl('https://vo2group.atlassian.net/browse/JDA-1', projects)?.project.id,
    ).toBe('other-host-same-prefix')
  })

  it('titles GitHub issues as repo#number', () => {
    expect(matchTicketUrl('https://github.com/meeehdi-dev/btt/issues/12', projects)).toMatchObject({
      project: { id: 'diptyque' },
      title: 'btt#12',
    })
  })

  it('derives the issue title without project configuration', () => {
    expect(ticketUrlTitle('https://any.atlassian.net/jira/browse/abc-9')).toBe('ABC-9')
    expect(ticketUrlTitle('https://github.com/o/Repo/issues/3')).toBe('repo#3')
    expect(ticketUrlTitle('https://example.com')).toBeNull()
    expect(ticketUrlTitle('nope')).toBeNull()
  })

  it('returns null for unknown prefixes, hosts, repositories, plain links and invalid input', () => {
    for (const input of [
      'https://lvmh-maisons.atlassian.net/browse/TP2-1',
      'https://unknown.atlassian.net/browse/JDA-1',
      'https://github.com/someone/else/issues/1',
      'https://github.com/meeehdi-dev/btt/pull/1',
      'https://example.com/page',
      'nope',
    ])
      expect(matchTicketUrl(input, projects)).toBeNull()
  })
})

describe('link-driven title and release rules', () => {
  it('replaces only an empty title or the previous link key (R6/R9)', () => {
    expect(nextTicketTitle('', null, 'JDA-1')).toBe('JDA-1')
    expect(nextTicketTitle('   ', null, 'JDA-1')).toBe('JDA-1')
    expect(nextTicketTitle('JDA-1', 'JDA-1', 'RI-2')).toBe('RI-2')
    expect(nextTicketTitle('Fix checkout', 'JDA-1', 'RI-2')).toBeUndefined()
    expect(nextTicketTitle('Fix checkout', null, 'RI-2')).toBeUndefined()
    expect(nextTicketTitle('RI-2', 'JDA-1', 'RI-2')).toBeUndefined()
    expect(nextTicketTitle('JDA-1', 'JDA-1', null)).toBeUndefined()
  })

  it('keeps, selects or asks for a release of the linked project (R4/R9)', () => {
    expect(linkReleaseChoice('r1', ['r1', 'r2'])).toEqual({ kind: 'keep' })
    expect(linkReleaseChoice('other', ['r1'])).toEqual({ kind: 'select', releaseId: 'r1' })
    expect(linkReleaseChoice('', ['r1', 'r2'])).toEqual({ kind: 'choose' })
    expect(linkReleaseChoice('other', [])).toEqual({ kind: 'none' })
  })
})
