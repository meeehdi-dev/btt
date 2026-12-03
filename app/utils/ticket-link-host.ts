export function ticketLinkHost(url: string): string {
  return new URL(url).hostname
}
