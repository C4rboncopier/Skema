<script setup lang="ts">
import { computed } from 'vue'
import { JUMPER_KINDS } from '@/services/jumpers'
import { WIRE_COLOR_SWATCHES } from '@/services/wireService'
import { useEditorStore } from '@/stores/editor'
import { useSimulationStore } from '@/stores/simulation'

/** Which jumper the next wires will be. Shows while the wire tool is on; the choice stays. */
const editor = useEditorStore()
const sim = useSimulationStore()

const shown = computed(() => editor.activeTool === 'wire' && !sim.isEditingLocked)
/** The colour in the little pictures: the picked one, or the usual signal colour. */
const ink = computed(() => editor.nextWire.color ?? '#4f8cff')

const PATHS = {
  curved: 'M9 9 C 14 0, 26 18, 31 9',
  bent: 'M4 14 V5 H36 V14',
  straight: 'M4 9 H36',
} as const
</script>

<template>
  <div
    v-if="shown"
    data-testid="wire-picker"
    class="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1.5 rounded-2xl border border-skema-border bg-skema-panel px-2 py-1.5 shadow-float select-none"
  >
    <div class="flex items-center gap-0.5" role="radiogroup" aria-label="Jumper for new wires">
      <button
        v-for="kind in JUMPER_KINDS"
        :key="kind.id"
        type="button"
        role="radio"
        :data-testid="`jumper-${kind.id}`"
        :aria-checked="editor.nextWire.kind === kind.id"
        :title="kind.hint"
        :class="[
          'flex h-12 min-w-16 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-xs font-medium whitespace-nowrap transition-colors',
          editor.nextWire.kind === kind.id
            ? 'bg-skema-subtle text-skema-text ring-1 ring-skema-border-strong ring-inset'
            : 'text-skema-muted hover:bg-skema-subtle hover:text-skema-text',
        ]"
        @click="editor.setNextWire({ kind: kind.id })"
      >
        <svg viewBox="0 0 40 18" class="h-[18px] w-10" aria-hidden="true">
          <path
            :d="PATHS[kind.style]"
            fill="none"
            :stroke="ink"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <g v-for="(end, i) in kind.ends ?? []" :key="i" :transform="i ? 'rotate(180 20 9)' : ''">
            <template v-if="end === 'clip'">
              <path d="M1 6.4 L10 7.6 V10.4 L1 11.6 L4 9 Z" fill="currentColor" />
            </template>
            <template v-else>
              <rect x="4" y="6.4" width="6" height="5.2" rx="1" fill="currentColor" />
              <path v-if="end === 'male'" d="M0 9 H4" stroke="currentColor" stroke-width="1.6" />
              <rect v-else x="4" y="8" width="2.4" height="2" class="fill-skema-panel" />
            </template>
          </g>
        </svg>
        {{ kind.label }}
      </button>
    </div>
    <div
      class="flex items-center gap-1.5 pr-1.5"
      role="radiogroup"
      aria-label="Colour of new wires"
    >
      <button
        type="button"
        role="radio"
        :aria-checked="editor.nextWire.color === null"
        title="Red for power, black for ground, a signal colour for the rest"
        :class="[
          'h-7 rounded-full px-2.5 text-xs font-medium transition-colors',
          editor.nextWire.color === null
            ? 'bg-skema-subtle text-skema-text ring-1 ring-skema-border-strong ring-inset'
            : 'text-skema-muted hover:bg-skema-subtle hover:text-skema-text',
        ]"
        @click="editor.setNextWire({ color: null })"
      >
        Usual colours
      </button>
      <button
        v-for="swatch in WIRE_COLOR_SWATCHES"
        :key="swatch.id"
        type="button"
        role="radio"
        :aria-label="swatch.label"
        :aria-checked="editor.nextWire.color === swatch.hex"
        :title="swatch.label"
        :style="{ backgroundColor: swatch.hex }"
        :class="[
          'size-5 rounded-full border transition-transform',
          editor.nextWire.color === swatch.hex
            ? 'scale-110 border-brand ring-2 ring-brand/40'
            : 'border-skema-border-strong hover:scale-110',
        ]"
        @click="editor.setNextWire({ color: swatch.hex })"
      />
    </div>
  </div>
</template>
