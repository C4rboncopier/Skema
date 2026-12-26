<script setup lang="ts">
import { pinDotClass } from '@/services/pinColors'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { PartPin } from '@skema/parts'
import type { PartInstance } from '@skema/project-format'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore, type LivePinReading } from '@/stores/simulation'

const props = defineProps<{
  part: PartInstance
  pins: readonly PartPin[]
}>()

const projectStore = useProjectStore()
const editorStore = useEditorStore()
const simStore = useSimulationStore()

const labelDrafts = ref<Record<string, string>>({})

const isLive = computed(() => simStore.isLive)
const liveReadings = computed<Record<string, LivePinReading>>(
  () => simStore.livePinReadingsByPartId[props.part.id] ?? {},
)

function syncDrafts() {
  const next: Record<string, string> = {}
  for (const pin of props.pins) {
    next[pin.id] = props.part.pinLabels[pin.id] ?? ''
  }
  labelDrafts.value = next
}

watch(
  () => [props.part.id, props.part.pinLabels, props.pins],
  () => syncDrafts(),
  { immediate: true, deep: true },
)

onBeforeUnmount(() => {
  editorStore.clearHoveredPin()
})

function liveToneClass(tone: LivePinReading['tone'] | undefined): string {
  switch (tone) {
    case 'high':
      return 'text-status-run font-semibold'
    case 'pwm':
      return 'text-status-info font-semibold'
    case 'analog':
      return 'text-status-run font-semibold'
    case 'conflict':
      return 'text-status-error font-semibold'
    case 'low':
      return 'text-skema-text'
    default:
      return 'text-skema-muted'
  }
}

function onInput(pinId: string, value: string) {
  labelDrafts.value = { ...labelDrafts.value, [pinId]: value }
}

function commitPinLabel(pinId: string) {
  if (isLive.value) return
  const trimmed = (labelDrafts.value[pinId] ?? '').trim()
  labelDrafts.value = { ...labelDrafts.value, [pinId]: trimmed }
  const current = props.part.pinLabels[pinId] ?? ''
  if (trimmed === current) return
  projectStore.run('set_pin_label', {
    id: props.part.id,
    pinId,
    label: trimmed,
  })
}

function revertPinLabel(pinId: string, event: KeyboardEvent) {
  labelDrafts.value = {
    ...labelDrafts.value,
    [pinId]: props.part.pinLabels[pinId] ?? '',
  }
  ;(event.target as HTMLInputElement | null)?.blur()
}

function onPinHoverStart(pinId: string) {
  editorStore.setHoveredPin(props.part.id, pinId)
}

function onPinHoverEnd(pinId: string) {
  if (
    editorStore.hoveredPin?.partInstanceId === props.part.id &&
    editorStore.hoveredPin.pinId === pinId
  ) {
    editorStore.clearHoveredPin()
  }
}
</script>

<template>
  <section aria-label="Pins" class="space-y-2">
    <div class="flex items-center justify-between">
      <h3 class="text-[13.5px] font-semibold text-skema-text">
        {{ isLive ? 'Pins now' : 'Pins' }}
      </h3>
      <span class="tabular-nums text-xs text-skema-muted">{{ pins.length }}</span>
    </div>

    <p v-if="pins.length === 0" class="text-xs text-skema-muted">No electrical pins</p>

    <ul v-else class="space-y-1">
      <li
        v-for="pin in pins"
        :key="pin.id"
        class="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-skema-subtle/75"
        @mouseenter="onPinHoverStart(pin.id)"
        @mouseleave="onPinHoverEnd(pin.id)"
        @focusin="onPinHoverStart(pin.id)"
        @focusout="onPinHoverEnd(pin.id)"
      >
        <span
          class="flex min-w-0 items-center gap-1.5"
          :class="isLive ? 'flex-1' : 'w-[64px] shrink-0'"
        >
          <span
            :class="['size-2 shrink-0 rounded-full', pinDotClass(pin)]"
            :title="pin.type"
            aria-hidden="true"
          />
          <span
            class="truncate tabular-nums text-xs font-medium text-skema-text"
            :title="pin.label || pin.id"
          >
            {{ pin.label || pin.id }}
          </span>
          <span v-if="isLive && part.pinLabels[pin.id]" class="truncate text-xs text-skema-muted">
            {{ part.pinLabels[pin.id] }}
          </span>
        </span>

        <span
          v-if="isLive"
          :class="['shrink-0 tabular-nums text-xs', liveToneClass(liveReadings[pin.id]?.tone)]"
        >
          {{ liveReadings[pin.id]?.label ?? 'LOW' }}
        </span>

        <input
          v-else
          type="text"
          maxlength="40"
          :value="labelDrafts[pin.id] ?? ''"
          placeholder="Your label"
          :aria-label="`Pin ${pin.label || pin.id} label`"
          class="h-8 min-w-0 flex-1 rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px] text-skema-text placeholder:text-skema-muted/60 transition-colors outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          @input="onInput(pin.id, ($event.target as HTMLInputElement).value)"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
          @keydown.esc.prevent="revertPinLabel(pin.id, $event)"
          @blur="commitPinLabel(pin.id)"
        />
      </li>
    </ul>
  </section>
</template>
