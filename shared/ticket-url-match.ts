import { externalUrl } from './ticket-url'

export type TicketUrlProject = {
  id: string
  jiraDomain: string | null
  ticketKeyPrefixes: readonly string[]
  githubRepository: string | null
}

export type ParsedTicketUrl = {
  url: string
  jira?: { host: string; prefix: string; key: string }
  github?: { repository: string; repo: string; number: string }
}

export const ticketKeyPrefixPattern = /^[A-Z][A-Z0-9_]+$/
export const githubRepositoryPattern = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/
export const jiraDomainPattern =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/

const jiraKey = /^([A-Z][A-Z0-9_]+)-(\d+)$/
const jiraBrowsePath = /\/browse\/([A-Za-z][A-Za-z0-9_]+-\d+)\/?$/
const githubIssuePath = /^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/issues\/(\d+)\/?$/

/**
 * Validates and canonicalises a ticket link. Jira issue links (`…/browse/KEY-1`,
 * `…/jira/browse/KEY-1`, `?selectedIssue=KEY-1`) become `https://<host>/browse/KEY-1`,
 * GitHub issue links become `https://github.com/<owner>/<repo>/issues/<n>`.
 * Other links keep their full URL: their query or fragment may be meaningful.
 * Throws when the input is not a valid http(s) URL.
 */
export function parseTicketUrl(input: string): ParsedTicketUrl {
  const url = new URL(externalUrl(input.trim()))
  const host = url.host.toLowerCase()

  const rawKey =
    url.pathname.match(jiraBrowsePath)?.[1] ?? url.searchParams.get('selectedIssue') ?? ''
  const key = jiraKey.exec(rawKey.toUpperCase())
  if (key) {
    const [value, prefix] = key as unknown as [string, string]
    return { url: `https://${host}/browse/${value}`, jira: { host, prefix, key: value } }
  }

  const issue =
    (host === 'github.com' || host === 'www.github.com') && githubIssuePath.exec(url.pathname)
  if (issue) {
    const [, owner, repo, number] = issue as unknown as [string, string, string, string]
    const repository = `${owner}/${repo}`.toLowerCase()
    return {
      url: `https://github.com/${repository}/issues/${number}`,
      github: { repository, repo: repo.toLowerCase(), number },
    }
  }

  return { url: url.href }
}

/** Ticket link normalisation used for storage and duplicate detection. */
export function normalizeTicketUrl(input: string) {
  return parseTicketUrl(input).url
}

/** Title a Jira/GitHub issue link implies (`KEY-123`, `repo#123`), whatever the project. */
export function ticketUrlTitle(input: string): string | null {
  try {
    const { jira, github } = parseTicketUrl(input)
    return jira?.key ?? (github ? `${github.repo}#${github.number}` : null)
  } catch {
    return null
  }
}

/** Finds the project a ticket link belongs to and the title it implies. */
export function matchTicketUrl<P extends TicketUrlProject>(
  input: string,
  projects: readonly P[],
): { project: P; title: string; url: string } | null {
  let parsed: ParsedTicketUrl
  try {
    parsed = parseTicketUrl(input)
  } catch {
    return null
  }
  const { jira, github, url } = parsed
  const title = ticketUrlTitle(url)!
  if (jira) {
    const project = projects.find(
      (item) =>
        item.jiraDomain?.toLowerCase() === jira.host &&
        item.ticketKeyPrefixes.some((prefix) => prefix.toUpperCase() === jira.prefix),
    )
    return project ? { project, title, url } : null
  }
  if (github) {
    const project = projects.find(
      (item) => item.githubRepository?.toLowerCase() === github.repository,
    )
    return project ? { project, title, url } : null
  }
  return null
}

/**
 * Title to apply when a ticket's link changes (R6/R9): the new link's key replaces the title
 * only when the title is empty or still the key the previous link implied.
 */
export function nextTicketTitle(
  currentTitle: string,
  previousKey: string | null,
  nextKey: string | null,
): string | undefined {
  if (!nextKey || currentTitle === nextKey) return undefined
  return !currentTitle.trim() || (previousKey !== null && currentTitle === previousKey)
    ? nextKey
    : undefined
}

/**
 * Release to use when a link resolves to a project (R4/R9): keep the current release when it
 * already belongs to the project, take the only candidate, or ask the user to choose.
 */
export function linkReleaseChoice(
  currentReleaseId: string,
  candidateReleaseIds: readonly string[],
):
  | { kind: 'keep' }
  | { kind: 'select'; releaseId: string }
  | { kind: 'choose' }
  | { kind: 'none' } {
  if (candidateReleaseIds.includes(currentReleaseId)) return { kind: 'keep' }
  if (candidateReleaseIds.length === 1)
    return { kind: 'select', releaseId: candidateReleaseIds[0]! }
  return candidateReleaseIds.length ? { kind: 'choose' } : { kind: 'none' }
}
