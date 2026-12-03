import { describe, expect, it } from 'vitest'
import {
  githubRepositoryError,
  jiraDomainError,
  normalizeGithubRepository,
  normalizeJiraDomain,
  parseTicketKeyPrefixes,
  ticketKeyPrefixesError,
} from '../../shared/project-link-settings'

describe('project ticket-link settings', () => {
  it('parses prefixes into sorted unique upper-case keys', () => {
    expect(parseTicketKeyPrefixes(' ri, jda;LVMHCOM  prz,jda ')).toEqual([
      'JDA',
      'LVMHCOM',
      'PRZ',
      'RI',
    ])
    expect(parseTicketKeyPrefixes('')).toEqual([])
    expect(ticketKeyPrefixesError(['JDA', 'TP2'])).toBeUndefined()
    expect(ticketKeyPrefixesError(['J'])).toContain('“J”')
    expect(ticketKeyPrefixesError(['2AB'])).toContain('“2AB”')
  })

  it('keeps only the Jira host from a pasted URL', () => {
    expect(normalizeJiraDomain(' https://LVMH-maisons.atlassian.net/browse/JDA-1 ')).toBe(
      'lvmh-maisons.atlassian.net',
    )
    expect(normalizeJiraDomain('diptyqueparis.atlassian.net')).toBe('diptyqueparis.atlassian.net')
    expect(normalizeJiraDomain('')).toBe('')
    expect(jiraDomainError('')).toBeUndefined()
    expect(jiraDomainError('lvmh-maisons.atlassian.net')).toBeUndefined()
    expect(jiraDomainError('localhost')).toBeDefined()
  })

  it('keeps owner/repo from a pasted GitHub URL', () => {
    expect(normalizeGithubRepository('https://github.com/Meeehdi-Dev/BTT/issues/3')).toBe(
      'meeehdi-dev/btt',
    )
    expect(normalizeGithubRepository('meeehdi-dev/btt.git')).toBe('meeehdi-dev/btt')
    expect(githubRepositoryError('meeehdi-dev/btt')).toBeUndefined()
    expect(githubRepositoryError('btt')).toBeDefined()
  })
})
