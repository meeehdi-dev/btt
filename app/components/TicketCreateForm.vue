<script setup lang="ts">
import { vModalAutofocus } from '~/utils/modal-autofocus'
import { trackAppApiFetch } from '~/composables/useAppDataInvalidation'
import {
  ticketPriorityFromOption,
  ticketPriorityIcon,
  ticketPriorityOptions,
  type TicketPriorityOptionValue,
} from '#shared/ticket-priority'
import { submitModalFormOnShortcut } from '~/composables/modal-form-shortcuts'
import { useTicketLink } from '~/composables/useTicketLink'
import { linkReleaseChoice, nextTicketTitle } from '#shared/ticket-url-match'

const props = withDefaults(
  defineProps<{ initialReleaseId?: string; cancelLabel?: string; active?: boolean }>(),
  {
    active: true,
    initialReleaseId: '',
    cancelLabel: 'Cancel',
  },
)
const emit = defineEmits<{
  created: [id: string]
  cancel: []
  createPrerequisite: [projectId?: string]
  pendingChange: [pending: boolean]
}>()

const {
  data: releaseData,
  pending: releasesPending,
  error: releasesError,
  refresh: refreshReleases,
} = await trackAppApiFetch(useApiFetch('/api/releases', { key: 'app-api:releases:list:active' }), {
  key: 'app-api:releases:list:active',
  resources: ['releases', 'hierarchy', 'search'],
})
const releases = computed(() => releaseData.value?.releases ?? [])
const releaseSearchInput = useSelectSearchInput('Search releases…')
const releasePickerOpen = ref(false)
const releaseId = ref(props.initialReleaseId)
const title = ref('')
const description = ref('')
const priorityOption = ref<TicketPriorityOptionValue>('none')
const selectedPriority = computed(() => ticketPriorityFromOption(priorityOption.value) ?? null)
const externalUrl = ref('')
const pending = ref(false)
const errorMessage = ref('')
watch(pending, (value) => emit('pendingChange', value))

const linkState = reactive(await useTicketLink({ url: externalUrl, releases }))
// Releases the ticket may use: the linked project's releases, or all of them without a match.
const allowedRelease = (id: string) =>
  linkState.candidateReleases.some((item) => item.release.id === id)
watch(
  [releases, () => props.initialReleaseId],
  ([, initialId]) => {
    // A recognised link wins over the page's initial release when they disagree.
    if (initialId && allowedRelease(initialId)) {
      releaseId.value = initialId
      return
    }
    if (!allowedRelease(releaseId.value)) releaseId.value = ''
  },
  { immediate: true },
)
const releaseOptions = computed(() =>
  linkState.candidateReleases.map((item) => ({
    label: `${item.projectName} · ${item.release.name}`,
    value: item.release.id,
  })),
)
// Last title the link filled in; the user's own title is never overwritten.
let autoTitle: string | null = null
watch(
  () => [linkState.match, linkState.candidateReleases] as const,
  ([match, candidates]) => {
    if (!match) return
    const nextTitle = nextTicketTitle(title.value, autoTitle, match.title)
    if (nextTitle) title.value = autoTitle = nextTitle
    const choice = linkReleaseChoice(
      releaseId.value,
      candidates.map((item) => item.release.id),
    )
    if (choice.kind === 'select') releaseId.value = choice.releaseId
    else if (choice.kind !== 'keep') releaseId.value = ''
  },
)
const matchedProjectWithoutRelease = computed(() =>
  linkState.match && !linkState.candidateReleases.length ? linkState.match.project : null,
)

const canSubmit = computed(
  () =>
    allowedRelease(releaseId.value) &&
    title.value.trim().length > 0 &&
    linkState.valid &&
    !linkState.duplicate,
)

const linkHelp = computed(() => {
  if (!externalUrl.value.trim() || !linkState.valid) return undefined
  const match = linkState.match
  if (!match) return 'No project matches this link. Fill in the ticket manually.'
  const count = linkState.candidateReleases.length
  if (!count) return undefined
  return `${match.project.name}: ${count === 1 ? 'release selected' : `choose one of ${count} releases`}.`
})

const duplicateDescription = computed(() =>
  linkState.duplicate ? `It belongs to ticket “${linkState.duplicate.title}”.` : undefined,
)
const duplicateActions = computed(() =>
  linkState.duplicate
    ? [
        {
          label: 'Open ticket',
          to: `/tickets/${linkState.duplicate.id}`,
          color: 'neutral' as const,
          variant: 'outline' as const,
        },
      ]
    : [],
)

function selectRelease(id: string) {
  releaseId.value = id
  releasePickerOpen.value = false
}

async function submit() {
  if (!canSubmit.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    const result = await runClientRequest((signal) =>
      $fetch<{ id: string }>('/api/tickets', {
        method: 'POST',
        body: {
          releaseId: releaseId.value,
          title: title.value.trim(),
          description: description.value,
          priority: selectedPriority.value,
          externalUrl: externalUrl.value.trim() || null,
        },
        signal,
      }),
    )
    if (result._tag === 'Failure') {
      errorMessage.value = result.failure.userMessage
      return
    }
    emit('created', result.value.id)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <div class="space-y-3">
    <UAlert
      v-if="releasesError"
      role="alert"
      color="error"
      title="Could not load releases"
      :description="clientFailureMessage(releasesError)"
    />
    <UButton
      v-if="releasesError"
      color="neutral"
      variant="outline"
      icon="lucide:refresh-cw"
      label="Retry loading releases"
      @click="refreshReleases()"
    />
    <UCard v-else-if="releasesPending"><p class="text-muted">Loading releases…</p></UCard>

    <form
      v-modal-autofocus="props.active"
      class="space-y-3"
      @keydown.capture="submitModalFormOnShortcut"
      @submit.prevent="submit"
    >
      <UFormField
        label="Link"
        hint="Optional"
        :error="!linkState.valid ? 'Enter a valid http or https URL.' : undefined"
        :help="linkHelp"
      >
        <UInput
          v-model="externalUrl"
          data-modal-autofocus
          type="url"
          class="w-full"
          placeholder="https://company.atlassian.net/browse/KEY-123"
          :disabled="pending"
        />
      </UFormField>
      <UAlert
        v-if="duplicateDescription"
        role="alert"
        color="error"
        title="This link is already used"
        :description="duplicateDescription"
        :actions="duplicateActions"
      />
      <div v-if="matchedProjectWithoutRelease" class="space-y-2">
        <UAlert
          color="warning"
          title="Create a release first"
          :description="`${matchedProjectWithoutRelease.name} has no active release. Your ticket draft will be kept while you create one.`"
        />
        <UButton
          type="button"
          icon="lucide:plus"
          :label="`Create a ${matchedProjectWithoutRelease.name} release`"
          :disabled="pending"
          @click="emit('createPrerequisite', matchedProjectWithoutRelease.id)"
        />
      </div>
      <UFormField v-else-if="releases.length" label="Release" required>
        <USelectMenu
          :model-value="releaseId"
          v-model:open="releasePickerOpen"
          value-key="value"
          :items="releaseOptions"
          :search-input="releaseSearchInput"
          aria-label="Release"
          class="w-full"
          placeholder="Choose a release"
          :disabled="pending"
          @update:model-value="selectRelease"
        />
      </UFormField>
      <div v-else-if="!releasesPending && !releasesError" class="space-y-2">
        <UAlert
          color="warning"
          title="Create a release first"
          description="Tickets must belong to an active release. Your ticket draft will be kept while you create one."
        />
        <UButton
          type="button"
          icon="lucide:plus"
          label="Create a release"
          :disabled="pending"
          @click="emit('createPrerequisite')"
        />
      </div>
      <UFormField label="Title" required>
        <UInput
          v-model="title"
          class="w-full"
          maxlength="200"
          placeholder="Implement feature"
          required
          :disabled="pending"
        />
      </UFormField>
      <UFormField label="Description" hint="Optional">
        <UTextarea v-model="description" class="w-full" :disabled="pending" />
      </UFormField>
      <UFormField label="Priority" hint="Optional">
        <USelect
          v-model="priorityOption"
          :items="ticketPriorityOptions"
          value-key="value"
          class="w-full"
          aria-label="Ticket priority"
          :disabled="pending"
        >
          <template #leading>
            <UIcon
              :name="ticketPriorityIcon(selectedPriority)"
              class="size-4 text-muted"
              aria-hidden="true"
            />
          </template>
        </USelect>
      </UFormField>

      <UAlert v-if="errorMessage" role="alert" color="error" title="Could not create ticket">
        {{ errorMessage }}
      </UAlert>
      <div class="flex justify-end gap-2">
        <UButton
          type="button"
          color="neutral"
          variant="ghost"
          icon="lucide:x"
          :label="props.cancelLabel"
          :disabled="pending"
          @click="emit('cancel')"
        />
        <UButton
          type="submit"
          :disabled="!canSubmit || pending"
          :loading="pending"
          aria-keyshortcuts="Meta+Enter Control+Enter"
          icon="lucide:plus"
          label="Create ticket"
        />
      </div>
    </form>
  </div>
</template>
