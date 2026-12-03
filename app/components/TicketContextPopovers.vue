<script setup lang="ts">
import { ticketLinkHost } from '~/utils/ticket-link-host'

withDefaults(defineProps<{ externalUrl?: string | null; compact?: boolean }>(), {
  externalUrl: null,
  compact: false,
})
</script>

<template>
  <div class="inline-flex shrink-0 items-center gap-1" aria-label="Ticket links">
    <UTooltip v-if="externalUrl" :text="`Open ${ticketLinkHost(externalUrl)}`">
      <UButton
        :to="externalUrl"
        target="_blank"
        rel="noopener noreferrer"
        size="xs"
        square
        color="neutral"
        variant="soft"
        :class="[
          '!bg-default !text-muted hover:!text-default',
          compact ? '!h-5 !min-h-5 !w-5 !min-w-5 !p-0 !justify-center' : '',
        ]"
        :aria-label="`Open external link on ${ticketLinkHost(externalUrl)}`"
        @click.stop
      >
        <UIcon
          name="lucide:external-link"
          :class="compact ? 'size-3' : 'size-4'"
          aria-hidden="true"
        />
      </UButton>
    </UTooltip>
  </div>
</template>
