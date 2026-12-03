import {
  githubRepositoryPattern,
  jiraDomainPattern,
  ticketKeyPrefixPattern,
} from './ticket-url-match'

/** Parses user input like `jda, LVMHCOM ri` into sorted unique upper-case prefixes. */
export function parseTicketKeyPrefixes(input: string): string[] {
  return [
    ...new Set(
      input
        .toUpperCase()
        .split(/[\s,;]+/)
        .filter(Boolean),
    ),
  ].toSorted()
}

export function formatTicketKeyPrefixes(prefixes: readonly string[]): string {
  return prefixes.join(', ')
}

/** Accepts a bare host or a pasted URL (`https://x.atlassian.net/browse/…`) and keeps the host. */
export function normalizeJiraDomain(input: string): string {
  const value = input.trim().toLowerCase()
  if (!value) return ''
  try {
    return new URL(value.includes('://') ? value : `https://${value}`).hostname
  } catch {
    return value
  }
}

/** Accepts `owner/repo` or a pasted GitHub URL and keeps `owner/repo`. */
export function normalizeGithubRepository(input: string): string {
  const value = input.trim().toLowerCase()
  const fromUrl = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)/.exec(value)
  return (fromUrl ? `${fromUrl[1]}/${fromUrl[2]}` : value).replace(/\.git$/, '')
}

export function jiraDomainError(value: string) {
  return !value || jiraDomainPattern.test(value)
    ? undefined
    : 'Enter a Jira host such as company.atlassian.net.'
}

export function ticketKeyPrefixesError(prefixes: readonly string[]) {
  const invalid = prefixes.find((prefix) => !ticketKeyPrefixPattern.test(prefix))
  return invalid
    ? `“${invalid}” is not a Jira key prefix (capital letters, digits or _, starting with a letter, 2+ chars).`
    : undefined
}

export function githubRepositoryError(value: string) {
  return !value || githubRepositoryPattern.test(value)
    ? undefined
    : 'Enter a GitHub repository as owner/repo.'
}
