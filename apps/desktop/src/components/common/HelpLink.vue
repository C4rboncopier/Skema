<script setup lang="ts">
import { useOnboardingStore, type HelpRequest } from '@/stores/onboarding'

/** "Learn more": opens a page of the help inside the app. */
const props = defineProps<{
  to: HelpRequest
  /** What the page is about, for screen readers. */
  about?: string
}>()
const onboarding = useOnboardingStore()
</script>

<template>
  <button
    type="button"
    data-testid="help-link"
    :aria-label="props.about ? `Learn more about ${props.about}` : undefined"
    class="shrink-0 rounded text-xs font-semibold text-skema-muted underline decoration-skema-border-strong underline-offset-3 transition-colors hover:text-skema-text"
    @click="onboarding.openHelp(props.to)"
  >
    Learn more
  </button>
</template>
