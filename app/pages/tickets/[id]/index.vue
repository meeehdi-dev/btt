<script setup lang="ts">
import { vModalAutofocus } from '~/utils/modal-autofocus'
import { trackAppApiFetch, useAppDataInvalidation } from '~/composables/useAppDataInvalidation'
import { useAppToast } from '~/composables/useAppToast'
import {
  ticketPriorityFromOption,
  ticketPriorityIcon,
  ticketPriorityLabel,
  ticketPriorityOptionValue,
  ticketPriorityOptions,
  type TicketPriorityOptionValue,
  type TicketPriorityValue,
} from '#shared/ticket-priority'
import { ticketStatusIcon, ticketStatuses } from '#shared/ticket-status'
import { linkReleaseChoice, nextTicketTitle, ticketUrlTitle } from '#shared/ticket-url-match'
import { ticketLinkHost } from '~/utils/ticket-link-host'
import { useTicketLink } from '~/composables/useTicketLink'
import {
  modalFormShortcutContent,
  submitModalFormOnShortcut,
} from '~/composables/modal-form-shortcuts'

type TicketStatus = (typeof ticketStatuses)[number]
type MutationOutcome = 'saved' | 'partial' | 'failed' | null
type ReleaseItem = {
  label: string
  value: string
  releaseName: string
  projectId: string
  projectName: string
  clientId: string
  clientName: string
  releaseArchivedAt: Date | string | null
  projectArchivedAt: Date | string | null
  clientArchivedAt: Date | string | null
}

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
const route = useRoute()
const id = route.params.id as string
const endpoint = `/api/tickets/${id}`
const showArchived = computed(() => route.query.archived === 'true')
const ticketKey = computed(
  () => `app-api:tickets:detail:${id}:${showArchived.value ? 'archived' : 'active'}`,
)
const { data, error } = await trackAppApiFetch(
  useApiFetch(`/api/tickets/${id}`, {
    key: ticketKey,
    query: computed(() => ({ archived: showArchived.value ? 'true' : undefined })),
  }),
  { key: ticketKey, resources: ['tickets', 'hierarchy', 'time-entries'] },
)
if (error.value && clientFailureStatus(error.value) === 404)
  throw createError({ statusCode: 404, statusMessage: 'Ticket not found' })
if (!data.value && !error.value)
  throw createError({ statusCode: 404, statusMessage: 'Ticket not found' })
const record = computed(() => data.value?.ticket)
const hierarchy = computed(() => data.value?.hierarchy)
const {
  data: releaseChoices,
  error: releasesError,
  refresh: refreshReleases,
} = await trackAppApiFetch(useApiFetch('/api/releases', { key: 'app-api:releases:list:active' }), {
  key: 'app-api:releases:list:active',
  resources: ['releases', 'hierarchy', 'search'],
})

const statusDraft = ref<TicketStatus>(record.value?.status ?? ticketStatuses[0])
const priorityDraft = ref<TicketPriorityOptionValue>(
  ticketPriorityOptionValue(record.value?.priority ?? null),
)
const descriptionDraft = ref(record.value?.description ?? '')
const descriptionFocused = ref(false)
const descriptionError = ref('')
const releaseDraft = ref(record.value?.releaseId ?? '')
const releasePickerOpen = ref(false)
const releaseSearchInput = useSelectSearchInput('Search releases…')

watch(
  () => record.value?.status,
  (value) => {
    if (value) statusDraft.value = value
  },
)
watch(
  () => record.value?.priority,
  (value) => {
    priorityDraft.value = ticketPriorityOptionValue(value ?? null)
  },
)
watch(
  () => record.value?.description,
  (value) => {
    if (!descriptionFocused.value) descriptionDraft.value = value ?? ''
  },
)
watch(
  () => record.value?.releaseId,
  (value) => {
    if (value) releaseDraft.value = value
  },
)

const releaseItems = computed<ReleaseItem[]>(() => {
  const items: ReleaseItem[] = (releaseChoices.value?.releases ?? []).map((item) => ({
    label: `${item.projectName} · ${item.release.name}`,
    value: item.release.id,
    releaseName: item.release.name,
    projectId: item.release.projectId,
    projectName: item.projectName,
    clientId: item.clientId,
    clientName: item.clientName,
    releaseArchivedAt: item.release.archivedAt,
    projectArchivedAt: item.projectArchivedAt,
    clientArchivedAt: null,
  }))
  const currentId = record.value?.releaseId
  if (currentId && !items.some((item) => item.value === currentId) && hierarchy.value) {
    items.unshift({
      label: `${hierarchy.value.projectName} · ${hierarchy.value.releaseName}`,
      value: currentId,
      releaseName: hierarchy.value.releaseName,
      projectId: hierarchy.value.projectId,
      projectName: hierarchy.value.projectName,
      clientId: hierarchy.value.clientId,
      clientName: hierarchy.value.clientName,
      releaseArchivedAt: hierarchy.value.releaseArchivedAt,
      projectArchivedAt: hierarchy.value.projectArchivedAt,
      clientArchivedAt: hierarchy.value.clientArchivedAt,
    })
  }
  return items
})

const titleModalOpen = ref(false)
const titleDraft = ref('')
const titleError = ref('')
const linkDraft = ref(record.value?.externalUrl ?? '')
const linkFocused = ref(false)
const linkError = ref('')
const linkReleaseDraft = ref('')
const linkReleases = computed(() => releaseChoices.value?.releases ?? [])
const linkState = reactive(
  await useTicketLink({ url: linkDraft, releases: linkReleases, exceptTicketId: id }),
)
const linkHost = computed(() =>
  record.value?.externalUrl ? ticketLinkHost(record.value.externalUrl) : '',
)
// How a changed link that points to another project moves the ticket (R9).
const linkMove = computed(() => {
  const match = linkState.match
  if (
    !match ||
    match.project.id === hierarchy.value?.projectId ||
    linkDraft.value.trim() === (record.value?.externalUrl ?? '')
  )
    return null
  return linkReleaseChoice(
    '',
    linkState.candidateReleases.map((item) => item.release.id),
  )
})
// The link points to another project with several releases: the user picks one before saving.
const linkNeedsRelease = computed(() => linkMove.value?.kind === 'choose')
const linkReleaseItems = computed(() =>
  linkState.candidateReleases.map((item) => ({
    label: `${item.projectName} · ${item.release.name}`,
    value: item.release.id,
  })),
)
watch(
  () => record.value?.externalUrl,
  (value) => {
    if (!linkFocused.value && !linkNeedsRelease.value) linkDraft.value = value ?? ''
  },
)
watch(linkDraft, () => {
  linkError.value = ''
  linkReleaseDraft.value = ''
})

const { invalidateMutation } = useAppDataInvalidation()
const { reportWrite } = useAppToast()
const pending = ref(false)
const refreshBusy = ref(false)
const actionNeedsRefresh = ref(false)
const actionError = ref('')
const actionErrorTitle = ref('Could not update ticket')
const actionMessage = ref('')
const controlsDisabled = computed(
  () => pending.value || actionNeedsRefresh.value || Boolean(error.value),
)
const hasArchivedAncestor = computed(
  () =>
    Boolean(hierarchy.value?.releaseArchivedAt) ||
    Boolean(hierarchy.value?.projectArchivedAt) ||
    Boolean(hierarchy.value?.clientArchivedAt),
)

function applyTicketPatch(patch: {
  title?: string
  description?: string
  status?: TicketStatus
  priority?: TicketPriorityValue
  releaseId?: string
  externalUrl?: string | null
}) {
  if (data.value) Object.assign(data.value.ticket, patch)
}

async function mutateTicket<A>(
  run: (signal: AbortSignal) => Promise<A>,
  options: {
    errorTitle: string
    successMessage: string
    refresh?: boolean
    onWriteSuccess?: (value: A) => void
  },
): Promise<MutationOutcome> {
  if (controlsDisabled.value) return null
  pending.value = true
  actionError.value = ''
  actionErrorTitle.value = options.errorTitle
  actionMessage.value = 'Saving ticket changes.'
  try {
    const result = await runClientRequest(run)
    if (result._tag === 'Failure') {
      actionMessage.value = ''
      actionError.value = result.failure.userMessage
      return 'failed'
    }

    options.onWriteSuccess?.(result.value)
    const refreshed = await invalidateMutation('ticket', {
      refreshActive: options.refresh !== false,
    })
    reportWrite(refreshed, { title: options.successMessage })
    if (refreshed._tag === 'Failure' && options.refresh !== false) {
      actionNeedsRefresh.value = true
      actionErrorTitle.value = 'Ticket updated; refresh failed'
      actionMessage.value = ''
      actionError.value = `The ticket was updated, but affected ticket data could not be refreshed. ${refreshed.failure.userMessage}`
      return 'partial'
    }
    actionMessage.value = options.successMessage
    return 'saved'
  } finally {
    pending.value = false
  }
}

async function retryTicket() {
  if (refreshBusy.value) return
  refreshBusy.value = true
  try {
    const result = await invalidateMutation('ticket')
    if (result._tag === 'Failure') {
      actionError.value = `Affected ticket data is still unavailable. ${result.failure.userMessage}`
      return
    }
    actionNeedsRefresh.value = false
    actionError.value = ''
    actionErrorTitle.value = 'Could not update ticket'
    actionMessage.value = 'Ticket details refreshed.'
  } finally {
    refreshBusy.value = false
  }
}

function openTitleModal() {
  titleDraft.value = record.value?.title ?? ''
  titleError.value = ''
  actionError.value = ''
  titleModalOpen.value = true
}

async function saveTitle() {
  const title = titleDraft.value.trim()
  if (!title || title.length > 200) {
    titleError.value = 'Enter a title of 1–200 characters.'
    return
  }
  titleError.value = ''
  if (title === record.value?.title) {
    titleModalOpen.value = false
    return
  }
  const outcome = await mutateTicket(
    (signal) => $fetch<unknown>(endpoint, { method: 'PATCH', body: { title }, signal }),
    {
      errorTitle: 'Could not update ticket title',
      successMessage: 'Ticket title saved.',
      onWriteSuccess: () => applyTicketPatch({ title }),
    },
  )
  if (outcome === 'failed') titleError.value = actionError.value
  if (outcome === 'saved' || outcome === 'partial') titleModalOpen.value = false
}

async function saveDescription() {
  descriptionFocused.value = false
  const description = descriptionDraft.value
  if (description.length > 10_000) {
    descriptionError.value = 'Description must be 10,000 characters or fewer.'
    return
  }
  if (description === record.value?.description || controlsDisabled.value) return
  descriptionError.value = ''
  const outcome = await mutateTicket(
    (signal) => $fetch<unknown>(endpoint, { method: 'PATCH', body: { description }, signal }),
    {
      errorTitle: 'Could not save description',
      successMessage: 'Description saved.',
      onWriteSuccess: () => applyTicketPatch({ description }),
    },
  )
  if (outcome === 'failed') descriptionError.value = actionError.value
}

async function changeStatus(value: unknown) {
  const status = ticketStatuses.find((item) => item === value)
  if (!status || status === record.value?.status) return
  if (controlsDisabled.value) {
    statusDraft.value = record.value?.status ?? ticketStatuses[0]
    return
  }
  statusDraft.value = status
  const outcome = await mutateTicket(
    (signal) => $fetch<unknown>(endpoint, { method: 'PATCH', body: { status }, signal }),
    {
      errorTitle: 'Could not change ticket status',
      successMessage: `Ticket status changed to ${status}.`,
      onWriteSuccess: () => applyTicketPatch({ status }),
    },
  )
  if (outcome === 'failed') statusDraft.value = record.value?.status ?? ticketStatuses[0]
}

async function changePriority(value: unknown) {
  const priority = ticketPriorityFromOption(value)
  if (priority === undefined || priority === record.value?.priority) return
  if (controlsDisabled.value) {
    priorityDraft.value = ticketPriorityOptionValue(record.value?.priority ?? null)
    return
  }
  priorityDraft.value = ticketPriorityOptionValue(priority)
  const outcome = await mutateTicket(
    (signal) => $fetch<unknown>(endpoint, { method: 'PATCH', body: { priority }, signal }),
    {
      errorTitle: 'Could not change ticket priority',
      successMessage: `Ticket priority changed to ${ticketPriorityLabel(priority)}.`,
      onWriteSuccess: () => applyTicketPatch({ priority }),
    },
  )
  if (outcome === 'failed')
    priorityDraft.value = ticketPriorityOptionValue(record.value?.priority ?? null)
}

async function changeRelease(value: unknown) {
  if (typeof value !== 'string' || value === record.value?.releaseId) return
  if (controlsDisabled.value) {
    releaseDraft.value = record.value?.releaseId ?? ''
    return
  }
  const selected = releaseItems.value.find((item) => item.value === value)
  if (!selected) return
  releaseDraft.value = value
  const outcome = await mutateTicket(
    (signal) =>
      $fetch<unknown>(endpoint, {
        method: 'PATCH',
        body: { releaseId: value },
        signal,
      }),
    {
      errorTitle: 'Could not change release',
      successMessage: 'Ticket release changed.',
      onWriteSuccess: () => {
        applyTicketPatch({ releaseId: value })
        applyReleaseHierarchy(value)
      },
    },
  )
  if (outcome === 'failed') releaseDraft.value = record.value?.releaseId ?? ''
}

function ticketDetailPath(archived: boolean) {
  const archivedContext = archived || hasArchivedAncestor.value
  return `/tickets/${id}${archivedContext ? '?archived=true' : ''}`
}

async function changeArchive(archived: boolean) {
  if (!record.value || Boolean(record.value.archivedAt) === archived) return
  const shouldRefresh = showArchived.value
  const outcome = await mutateTicket(
    (signal) => $fetch<unknown>(endpoint, { method: 'PATCH', body: { archived }, signal }),
    {
      errorTitle: archived ? 'Could not archive ticket' : 'Could not restore ticket',
      successMessage: archived ? 'Ticket archived.' : 'Ticket restored.',
      refresh: shouldRefresh,
    },
  )
  if (outcome === 'saved' || outcome === 'partial') await navigateTo(ticketDetailPath(archived))
}

async function permanentlyDelete() {
  if (!record.value?.archivedAt || controlsDisabled.value) return
  if (
    !confirm(
      'Permanently delete this archived ticket? Tickets with tracked time cannot be deleted.',
    )
  )
    return
  const outcome = await mutateTicket(
    (signal) => $fetch<unknown>(endpoint, { method: 'DELETE', signal }),
    {
      errorTitle: 'Could not delete ticket',
      successMessage: 'Ticket deleted.',
      refresh: false,
    },
  )
  if (outcome === 'saved') await navigateTo('/tickets')
}

function applyReleaseHierarchy(releaseId: string) {
  const selected = releaseItems.value.find((item) => item.value === releaseId)
  if (!selected || !data.value) return
  releaseDraft.value = releaseId
  Object.assign(data.value.hierarchy, {
    releaseName: selected.releaseName,
    projectId: selected.projectId,
    projectName: selected.projectName,
    clientId: selected.clientId,
    clientName: selected.clientName,
    releaseArchivedAt: selected.releaseArchivedAt,
    projectArchivedAt: selected.projectArchivedAt,
    clientArchivedAt: selected.clientArchivedAt,
  })
}

async function saveLink() {
  linkFocused.value = false
  const current = record.value
  if (!current || controlsDisabled.value) return
  const value = linkDraft.value.trim()
  if (value === (current.externalUrl ?? '')) return
  if (!linkState.valid) {
    linkError.value = 'Enter a valid http or https URL.'
    return
  }
  if (linkState.duplicate) {
    linkError.value = `This link is already used by ticket "${linkState.duplicate.title}".`
    return
  }
  const match = value ? linkState.match : null
  // Changing the link to another project moves the ticket to one of its releases.
  const move = linkMove.value
  let releaseId: string | undefined
  if (move?.kind === 'none') {
    linkError.value = `${match?.project.name} has no active release. Create one first.`
    return
  }
  if (move?.kind === 'select') releaseId = move.releaseId
  if (move?.kind === 'choose') {
    if (!linkReleaseDraft.value) return
    releaseId = linkReleaseDraft.value
  }
  // Keep a hand-written title; replace it only when it was the old link's key.
  const title = nextTicketTitle(
    current.title,
    current.externalUrl ? ticketUrlTitle(current.externalUrl) : null,
    match?.title ?? null,
  )
  const body = {
    externalUrl: value || null,
    ...(releaseId ? { releaseId } : {}),
    ...(title ? { title } : {}),
  }
  const outcome = await mutateTicket(
    (signal) => $fetch<{ externalUrl: string | null }>(endpoint, { method: 'PATCH', body, signal }),
    {
      errorTitle: 'Could not save external link',
      successMessage: releaseId ? 'External link saved and ticket moved.' : 'External link saved.',
      onWriteSuccess: (updated) => {
        // The server returns the normalised link.
        applyTicketPatch({ ...body, externalUrl: updated.externalUrl })
        if (releaseId) applyReleaseHierarchy(releaseId)
      },
    },
  )
  if (outcome === 'failed') linkError.value = actionError.value
  if (outcome === 'saved' || outcome === 'partial')
    linkDraft.value = record.value?.externalUrl ?? ''
}

function chooseLinkRelease(value: unknown) {
  if (typeof value !== 'string') return
  linkReleaseDraft.value = value
  void saveLink()
}
</script>

<template>
  <div v-if="data" class="space-y-2">
    <div class="space-y-2">
      <div class="flex flex-wrap items-start justify-between gap-x-2 gap-y-2">
        <div class="min-w-0 flex-1">
          <HierarchyBreadcrumbs
            :ancestors="[
              {
                kind: 'clients',
                label: data.hierarchy.clientName,
                to: `/clients/${data.hierarchy.clientId}${data.hierarchy.clientArchivedAt ? '?archived=true' : ''}`,
              },
              {
                kind: 'projects',
                label: data.hierarchy.projectName,
                to: `/projects/${data.hierarchy.projectId}${data.hierarchy.clientArchivedAt || data.hierarchy.projectArchivedAt ? '?archived=true' : ''}`,
              },
              {
                kind: 'releases',
                label: data.hierarchy.releaseName,
                to: `/releases/${data.ticket.releaseId}${data.hierarchy.clientArchivedAt || data.hierarchy.projectArchivedAt || data.hierarchy.releaseArchivedAt ? '?archived=true' : ''}`,
              },
            ]"
            :current="{ kind: 'tickets', label: data.ticket.title }"
            :current-icon="ticketStatusIcon(data.ticket.status)"
            :current-status="data.ticket.status"
          >
            <template #current-suffix>
              <UTooltip text="Edit title">
                <UButton
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  icon="lucide:pencil"
                  aria-label="Edit ticket title"
                  :disabled="controlsDisabled"
                  @click="openTitleModal"
                />
              </UTooltip>
              <UBadge v-if="data.ticket.archivedAt" color="neutral">Archived</UBadge>
            </template>
          </HierarchyBreadcrumbs>
        </div>

        <div class="ml-auto flex flex-wrap items-center justify-end gap-2">
          <UButton
            v-if="!data.ticket.archivedAt"
            color="neutral"
            variant="outline"
            icon="lucide:archive"
            label="Archive ticket"
            :loading="pending && actionErrorTitle === 'Could not archive ticket'"
            :disabled="controlsDisabled"
            @click="changeArchive(true)"
          />
          <template v-else>
            <UButton
              color="neutral"
              variant="outline"
              icon="lucide:archive-restore"
              label="Restore ticket"
              :loading="pending && actionErrorTitle === 'Could not restore ticket'"
              :disabled="controlsDisabled"
              @click="changeArchive(false)"
            />
            <UButton
              color="error"
              variant="ghost"
              icon="lucide:trash-2"
              label="Permanently delete"
              :disabled="controlsDisabled"
              @click="permanentlyDelete"
            />
          </template>
        </div>
      </div>

      <div class="grid grid-cols-4 gap-2" aria-label="Ticket fields">
        <UFormField label="Status" class="min-w-0">
          <USelect
            :model-value="statusDraft"
            :items="[...ticketStatuses]"
            class="w-full"
            :aria-label="`Ticket status for ${data.ticket.title}`"
            :disabled="controlsDisabled"
            :loading="pending && actionErrorTitle === 'Could not change ticket status'"
            @update:model-value="changeStatus"
          >
            <template #leading>
              <UIcon
                :name="ticketStatusIcon(data.ticket.status)"
                class="size-4 text-muted"
                :data-ticket-status-icon="data.ticket.status"
                aria-hidden="true"
              />
            </template>
          </USelect>
        </UFormField>
        <UFormField label="Priority" class="min-w-0">
          <USelect
            :model-value="priorityDraft"
            :items="ticketPriorityOptions"
            value-key="value"
            class="w-full"
            :aria-label="`Ticket priority for ${data.ticket.title}`"
            :disabled="controlsDisabled"
            :loading="pending && actionErrorTitle === 'Could not change ticket priority'"
            @update:model-value="changePriority"
          >
            <template #leading>
              <UIcon
                :name="ticketPriorityIcon(data.ticket.priority)"
                class="size-4 text-muted"
                :data-ticket-priority-icon="ticketPriorityOptionValue(data.ticket.priority)"
                aria-hidden="true"
              />
            </template>
          </USelect>
        </UFormField>
        <UFormField label="Release" class="min-w-0">
          <USelectMenu
            :model-value="releaseDraft"
            v-model:open="releasePickerOpen"
            value-key="value"
            :items="releaseItems"
            :search-input="releaseSearchInput"
            class="w-full"
            aria-label="Ticket release"
            :disabled="controlsDisabled || !!releasesError"
            :loading="pending && actionErrorTitle === 'Could not change release'"
            @update:model-value="changeRelease"
          />
          <div v-if="releasesError" class="mt-2 space-y-2">
            <UAlert
              role="alert"
              color="error"
              title="Could not load release choices"
              :description="clientFailureMessage(releasesError)"
            />
            <UButton
              color="neutral"
              variant="outline"
              size="xs"
              icon="lucide:refresh-cw"
              label="Retry loading releases"
              @click="refreshReleases()"
            />
          </div>
        </UFormField>
      </div>
    </div>

    <div v-if="error" class="space-y-2">
      <UAlert
        role="alert"
        color="error"
        title="Could not refresh ticket"
        :description="clientFailureMessage(error)"
      />
      <UButton
        v-if="!actionNeedsRefresh"
        color="neutral"
        variant="outline"
        icon="lucide:refresh-cw"
        label="Retry loading ticket details"
        :loading="refreshBusy"
        :disabled="refreshBusy"
        @click="retryTicket"
      />
    </div>
    <div v-if="actionError && !titleModalOpen && !linkError" class="space-y-2">
      <UAlert role="alert" color="error" :title="actionErrorTitle" :description="actionError" />
      <UButton
        v-if="actionNeedsRefresh"
        color="neutral"
        variant="outline"
        icon="lucide:refresh-cw"
        label="Retry loading ticket details"
        :loading="refreshBusy"
        :disabled="refreshBusy"
        @click="retryTicket"
      />
    </div>
    <p class="sr-only" role="status" aria-live="polite">{{ actionMessage }}</p>

    <UCard :ui="{ body: 'p-2' }">
      <UFormField
        label="Description"
        hint="Saves automatically when you leave the field"
        :error="descriptionError || undefined"
      >
        <UTextarea
          v-model="descriptionDraft"
          class="w-full"
          :rows="3"
          autoresize
          :maxrows="8"
          maxlength="10000"
          :disabled="controlsDisabled"
          :aria-label="`Description for ${data.ticket.title}`"
          @focus="descriptionFocused = true"
          @update:model-value="descriptionError = ''"
          @blur="saveDescription"
        />
      </UFormField>
    </UCard>

    <div class="grid grid-cols-2 gap-2">
      <UCard :ui="{ body: 'p-2 space-y-2' }">
        <UFormField
          label="External link"
          hint="Jira or GitHub links can move the ticket to their project"
          :error="linkError || undefined"
          :help="
            linkState.duplicate
              ? `Already used by ticket “${linkState.duplicate.title}”.`
              : undefined
          "
        >
          <div class="flex items-center gap-1">
            <UInput
              v-model="linkDraft"
              type="url"
              class="w-full"
              placeholder="https://company.atlassian.net/browse/KEY-123"
              :disabled="controlsDisabled"
              :aria-label="`External link for ${record?.title ?? 'ticket'}`"
              @focus="linkFocused = true"
              @blur="saveLink"
              @keydown.enter.prevent="saveLink"
            />
            <UTooltip v-if="linkHost" :text="`Open ${linkHost}`">
              <UButton
                :to="record?.externalUrl ?? undefined"
                target="_blank"
                rel="noopener noreferrer"
                color="neutral"
                variant="ghost"
                icon="lucide:external-link"
                :aria-label="`Open external link on ${linkHost}`"
              />
            </UTooltip>
          </div>
        </UFormField>
        <UFormField
          v-if="linkNeedsRelease"
          :label="`Move to a ${linkState.match?.project.name} release`"
          required
        >
          <USelectMenu
            :model-value="linkReleaseDraft"
            value-key="value"
            :items="linkReleaseItems"
            :search-input="releaseSearchInput"
            aria-label="Release for the new link"
            class="w-full"
            placeholder="Choose a release"
            :disabled="controlsDisabled"
            @update:model-value="chooseLinkRelease"
          />
        </UFormField>
      </UCard>
    </div>

    <TicketTimeEntries :ticket-id="id" :can-create="false" />

    <UModal
      v-model:open="titleModalOpen"
      title="Edit ticket title"
      description="Change only the title of this ticket."
      :content="modalFormShortcutContent()"
      :dismissible="!pending"
      :ui="{ footer: 'justify-end' }"
    >
      <template #body>
        <form
          class="space-y-3"
          @keydown.capture="submitModalFormOnShortcut"
          v-modal-autofocus
          @submit.prevent="saveTitle"
        >
          <UFormField label="Title" required :error="titleError || undefined">
            <UInput v-model="titleDraft" class="w-full" maxlength="200" data-modal-autofocus />
          </UFormField>
          <div class="flex justify-end gap-2">
            <UButton
              type="button"
              color="neutral"
              variant="outline"
              icon="lucide:x"
              label="Cancel"
              :disabled="pending"
              @click="titleModalOpen = false"
            />
            <UButton
              type="submit"
              icon="lucide:save"
              label="Save title"
              :loading="pending && actionErrorTitle === 'Could not update ticket title'"
              :disabled="controlsDisabled"
              aria-keyshortcuts="Meta+Enter Control+Enter"
            />
          </div>
        </form>
      </template>
    </UModal>
  </div>
  <UCard v-else-if="error" class="space-y-2">
    <UAlert
      role="alert"
      color="error"
      :title="actionNeedsRefresh ? actionErrorTitle : 'Could not load ticket'"
      :description="actionNeedsRefresh && actionError ? actionError : clientFailureMessage(error)"
    />
    <UButton
      color="neutral"
      variant="outline"
      icon="lucide:refresh-cw"
      :label="actionNeedsRefresh ? 'Retry loading ticket details' : 'Retry loading ticket'"
      :loading="refreshBusy"
      :disabled="refreshBusy"
      @click="retryTicket"
    />
  </UCard>
</template>
