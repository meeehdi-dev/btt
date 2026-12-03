import type { Ref } from 'vue'
import { trackAppApiFetch } from '~/composables/useAppDataInvalidation'
import { matchTicketUrl, parseTicketUrl } from '#shared/ticket-url-match'

type LinkRelease = { release: { id: string; projectId: string } }

/**
 * Shared ticket-link behaviour for the create form and ticket detail: recognises the
 * project from a Jira/GitHub link among active projects (with or without releases),
 * narrows the releases to that project, and warns when another ticket already uses the link.
 */
export async function useTicketLink<R extends LinkRelease>(options: {
  url: Ref<string>
  releases: Ref<R[]>
  exceptTicketId?: string
}) {
  const { data: projectData } = await trackAppApiFetch(
    useApiFetch('/api/projects', { key: 'app-api:projects:list:active' }),
    { key: 'app-api:projects:list:active', resources: ['projects', 'hierarchy', 'search'] },
  )
  const projects = computed(() =>
    (projectData.value?.projects ?? []).map(({ project }) => ({
      id: project.id,
      name: project.name,
      jiraDomain: project.jiraDomain,
      ticketKeyPrefixes: project.ticketKeyPrefixes,
      githubRepository: project.githubRepository,
    })),
  )
  const trimmed = computed(() => options.url.value.trim())
  const valid = computed(() => {
    if (!trimmed.value) return true
    try {
      parseTicketUrl(trimmed.value)
      return true
    } catch {
      return false
    }
  })
  const match = computed(() =>
    trimmed.value ? matchTicketUrl(trimmed.value, projects.value) : null,
  )
  /** Releases of the recognised project (possibly none), or every release when nothing matched. */
  const candidateReleases = computed(() =>
    match.value
      ? options.releases.value.filter((item) => item.release.projectId === match.value!.project.id)
      : options.releases.value,
  )

  const duplicate = ref<{ id: string; title: string } | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined
  watch(
    trimmed,
    (value) => {
      clearTimeout(timer)
      controller?.abort()
      duplicate.value = null
      if (!value || !valid.value) return
      timer = setTimeout(async () => {
        const current = (controller = new AbortController())
        const result = await runClientRequest(() =>
          $fetch<{ ticket: { id: string; title: string } | null }>('/api/ticket-links/lookup', {
            query: { url: value, exceptTicketId: options.exceptTicketId },
            signal: current.signal,
          }),
        )
        // A failed lookup only skips the early warning; the server still rejects duplicates.
        if (current === controller && result._tag === 'Success')
          duplicate.value = result.value.ticket
      }, 250)
    },
    { immediate: true },
  )
  onBeforeUnmount(() => {
    clearTimeout(timer)
    controller?.abort()
  })

  return { valid, match, candidateReleases, duplicate }
}
