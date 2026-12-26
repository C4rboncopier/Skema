<script setup lang="ts">
import { IconFoldRight } from '@/icons'
import { useEditorStore } from '@/stores/editor'

/** Title row of the side panel. `actions` holds the panel's own buttons. */
defineProps<{ title: string; note?: string }>()
const editor = useEditorStore()
</script>

<template>
  <header class="flex shrink-0 items-start gap-2 px-4 pt-4 pb-3">
    <div class="min-w-0 flex-1">
      <h2 class="truncate text-[19px] leading-6 font-bold text-skema-text">{{ title }}</h2>
      <p v-if="note" class="truncate text-xs text-skema-muted">{{ note }}</p>
    </div>
    <slot name="actions" />
    <button
      type="button"
      aria-label="Hide side panel"
      title="Hide side panel"
      class="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
      @click="editor.setSideCollapsed(true)"
    >
      <IconFoldRight class="size-[17px]" />
    </button>
  </header>
</template>
