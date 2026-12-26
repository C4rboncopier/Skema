<script setup lang="ts" generic="T extends string">
/** A row of tabs drawn as pills; the chosen one is filled. */
defineProps<{
  tabs: readonly { id: T; label: string }[]
  modelValue: T
  label: string
  /** Tests find a tab as `<testId>-<id>`. */
  testId?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [id: T] }>()

function step(event: KeyboardEvent, tabs: readonly { id: T }[], current: T) {
  const d = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  if (!d) return
  event.preventDefault()
  const i = tabs.findIndex((t) => t.id === current)
  const next = (i + d + tabs.length) % tabs.length
  emit('update:modelValue', tabs[next]!.id)
  const row = (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')
  row[next]?.focus()
}
</script>

<template>
  <div
    role="tablist"
    :aria-label="label"
    class="flex shrink-0 gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none]"
    @keydown="step($event, tabs, modelValue)"
  >
    <button
      v-for="tab in tabs"
      :key="tab.id"
      type="button"
      role="tab"
      :tabindex="tab.id === modelValue ? 0 : -1"
      :aria-selected="tab.id === modelValue"
      :data-testid="testId && `${testId}-${tab.id}`"
      :class="[
        'h-8 shrink-0 rounded-full px-3 text-[13.5px] font-medium transition-colors duration-100',
        tab.id === modelValue
          ? 'bg-skema-subtle text-skema-text'
          : 'text-skema-muted hover:text-skema-text',
      ]"
      @click="emit('update:modelValue', tab.id)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>
