<script setup lang="ts">
import { computed } from 'vue'
import type { PartInstance } from '@skema/project-format'
import { getCatalogPart } from '@/services/partsCatalog'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'

/** The wired pins of a part as map stations: a ring in the colour of the signal, and its value. */
const props = defineProps<{ part: PartInstance }>()
const project = useProjectStore()
const sim = useSimulationStore()
const editor = useEditorStore()

/** The colour of the wire on each wired pin. */
const wireOf = computed(() => {
  const used = new Map<string, string>()
  for (const w of project.project.wires) {
    for (const end of [w.from, w.to]) {
      if (end.partInstanceId === props.part.id && !used.has(end.pinId)) used.set(end.pinId, w.color)
    }
  }
  return used
})
const pins = computed(() => {
  const used = wireOf.value
  return (getCatalogPart(props.part.partId)?.pins ?? []).filter(
    (p) => used.has(p.id) && p.type !== 'power' && p.type !== 'gnd',
  )
})
const live = computed(() => sim.livePinReadingsByPartId[props.part.id] ?? {})
</script>

<template>
  <ul
    v-if="pins.length"
    aria-label="Wired pins"
    class="flex max-h-[84px] shrink-0 flex-wrap gap-x-4 gap-y-1.5 overflow-y-auto px-4 pb-3"
  >
    <li
      v-for="pin in pins"
      :key="pin.id"
      class="flex items-center gap-1.5 text-[13.5px]"
      @mouseenter="editor.setHoveredPin(part.id, pin.id)"
      @mouseleave="editor.clearHoveredPin()"
    >
      <span
        class="size-2.5 rounded-full border-[2.5px]"
        :style="{ borderColor: wireOf.get(pin.id) }"
        aria-hidden="true"
      />
      <span class="font-semibold">{{ part.pinLabels[pin.id] || pin.label || pin.id }}</span>
      <span v-if="sim.isLive" class="text-skema-muted tabular-nums">
        {{ live[pin.id]?.label ?? 'LOW' }}
      </span>
    </li>
  </ul>
</template>
