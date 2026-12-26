<script setup lang="ts">
import { IconSuccess, IconInfo, IconWarning, IconClose } from '@/icons'
import { useToastsStore } from '@/stores/toasts'

const toastsStore = useToastsStore()
</script>

<template>
  <div
    class="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-80 -translate-x-1/2 flex-col gap-2"
    aria-live="polite"
  >
    <div
      v-for="toast in toastsStore.toasts"
      :key="toast.id"
      role="status"
      data-testid="toast"
      class="pointer-events-auto flex w-full items-start gap-2 rounded-xl border border-skema-border bg-skema-panel px-3 py-2.5 text-[13px] text-skema-text shadow-float"
    >
      <IconSuccess v-if="toast.tone === 'success'" class="mt-px size-4 shrink-0 text-status-run" />
      <IconWarning
        v-else-if="toast.tone === 'error'"
        class="mt-px size-4 shrink-0 text-status-error"
      />
      <IconInfo v-else class="mt-px size-4 shrink-0 text-status-info" />
      <span class="min-w-0 flex-1 break-words">{{ toast.message }}</span>
      <button
        type="button"
        aria-label="Dismiss"
        class="shrink-0 text-skema-muted hover:text-skema-text"
        @click="toastsStore.dismiss(toast.id)"
      >
        <IconClose class="size-3.5" />
      </button>
    </div>
  </div>
</template>
