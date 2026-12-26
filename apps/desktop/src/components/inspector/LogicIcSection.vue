<script setup lang="ts">
/**
 * Logic chip block of the inspector (Phase 9 UI v1, section A): pinout drawing with live level
 * dots, a hover readout per pin, the per-gate table, a "No power" note and, on the 74HC595, the
 * shift-register and latch strips. Levels come from the simulation snapshot, so they update live
 * and freeze when the simulation is paused.
 */
import { computed, ref } from 'vue'
import type { LogicVisualState } from '@skema/parts'
import type { PartInstance } from '@skema/project-format'
import { getEffectiveManifestCatalog } from '@/services/partsCatalog'
import {
  buildBitBoxes,
  buildGateRows,
  buildLogicPinout,
  describeLogicPin,
  dotState,
  hasShiftRegister,
  powerNote,
} from '@/services/logicIcView'
import { useSimulationStore } from '@/stores/simulation'
import type { LogicDotState, LogicPinDrawing } from '@/types/logicIc'

const props = defineProps<{ part: PartInstance }>()

const simStore = useSimulationStore()
const manifest = computed(() => getEffectiveManifestCatalog().get(props.part.partId))
const pinout = computed(() => (manifest.value ? buildLogicPinout(manifest.value) : null))

const visual = computed<LogicVisualState | undefined>(() => {
  const v = simStore.partVisualByPartId[props.part.id]
  return v?.kind === 'logic' ? v : undefined
})

const note = computed(() => powerNote(manifest.value, visual.value))
const gateRows = computed(() => buildGateRows(props.part.partId, visual.value))
const shiftRegister = computed(() => hasShiftRegister(props.part.partId))
const shiftBoxes = computed(() => buildBitBoxes(visual.value?.shift))
const latchBoxes = computed(() => buildBitBoxes(visual.value?.latch))

const hovered = ref<LogicPinDrawing | null>(null)
const readout = computed(() =>
  hovered.value
    ? describeLogicPin(
        hovered.value.label,
        visual.value?.pins[hovered.value.pinId],
        hovered.value.role,
      )
    : visual.value
      ? 'Hover a pin to see its voltage'
      : 'Run the simulation to see live levels',
)

function stateOf(pin: LogicPinDrawing): LogicDotState {
  return dotState(visual.value?.pins[pin.pinId])
}

const DOT_FILL: Record<LogicDotState, string> = {
  high: 'var(--skema-status-run)',
  low: 'var(--signal-ground)',
  floating: 'none',
  problem: 'var(--skema-status-error)',
  idle: 'var(--skema-border-default)',
}
const DOT_STROKE: Record<LogicDotState, string> = {
  high: 'var(--skema-status-run)',
  low: 'var(--signal-ground)',
  floating: 'var(--skema-status-warn)',
  problem: 'var(--skema-status-error)',
  idle: 'var(--skema-border-strong)',
}

function legY(pin: LogicPinDrawing): number {
  const p = pinout.value!
  return pin.side === 'bottom' ? p.bodyY + p.bodyHeight : p.bodyY - 9
}
function dotY(pin: LogicPinDrawing): number {
  const p = pinout.value!
  return pin.side === 'bottom' ? p.bodyY + p.bodyHeight + 4.5 : p.bodyY - 4.5
}
function labelY(pin: LogicPinDrawing): number {
  const p = pinout.value!
  return pin.side === 'bottom' ? p.bodyY + p.bodyHeight + 20 : p.bodyY - 13
}
const STATE_NAME: Record<LogicDotState, string> = {
  high: 'HIGH',
  low: 'LOW',
  floating: 'floating',
  problem: 'problem',
  idle: 'no reading',
}
</script>

<template>
  <section v-if="pinout" class="space-y-2.5" data-testid="logic-ic-section">
    <div class="flex items-center justify-between">
      <h3 class="text-[13.5px] font-semibold text-skema-text">Chip</h3>
      <span class="tabular-nums text-xs text-skema-muted"> {{ pinout.pins.length }}-pin DIP </span>
    </div>

    <div class="relative rounded-lg border border-skema-border bg-skema-subtle/50 p-1.5">
      <svg
        :viewBox="`0 0 ${pinout.width} ${pinout.height}`"
        :class="['w-full select-none transition-opacity', note ? 'opacity-45' : '']"
        role="img"
        :aria-label="`Pinout of ${part.name}, seen from above, notch on the left`"
        data-testid="logic-ic-drawing"
      >
        <rect
          :x="pinout.bodyX"
          :y="pinout.bodyY"
          :width="pinout.bodyWidth"
          :height="pinout.bodyHeight"
          rx="3"
          fill="#27272a"
        />
        <!-- notch on the left end -->
        <path
          :d="`M ${pinout.bodyX} ${pinout.bodyY + pinout.bodyHeight / 2 - 6} a 6 6 0 0 1 0 12`"
          fill="#f4f4f5"
        />
        <circle
          :cx="pinout.bodyX + 12"
          :cy="pinout.bodyY + pinout.bodyHeight - 9"
          r="2.4"
          fill="#71717a"
        />
        <text
          :x="pinout.bodyX + pinout.bodyWidth / 2 + 4"
          :y="pinout.bodyY + pinout.bodyHeight / 2 + 4"
          text-anchor="middle"
          font-size="11"
          fill="#e4e4e7"
          font-family="ui-monospace, monospace"
        >
          {{ manifest?.name.split(' ')[0] }}
        </text>

        <g
          v-for="pin in pinout.pins"
          :key="pin.pinId"
          :data-pin="pin.pinId"
          :data-state="stateOf(pin)"
          class="cursor-default"
          @pointerenter="hovered = pin"
          @pointerleave="hovered = null"
        >
          <title>
            {{ describeLogicPin(pin.label, visual?.pins[pin.pinId], pin.role) }}
          </title>
          <rect :x="pin.x - 5.5" :y="legY(pin)" width="11" height="9" fill="transparent" />
          <rect :x="pin.x - 1.6" :y="legY(pin)" width="3.2" height="9" fill="#a1a1aa" />
          <circle
            :cx="pin.x"
            :cy="dotY(pin)"
            r="3.6"
            :fill="DOT_FILL[stateOf(pin)]"
            :stroke="DOT_STROKE[stateOf(pin)]"
            stroke-width="1.4"
          />
          <text
            :x="pin.x"
            :y="labelY(pin)"
            text-anchor="middle"
            font-size="7.5"
            :fill="pin.role === 'vcc' ? 'var(--skema-status-error)' : 'var(--skema-text-primary)'"
            :font-weight="pin.role === 'output' ? 700 : 400"
            font-family="ui-monospace, monospace"
          >
            {{ pin.label }}
          </text>
        </g>
      </svg>
      <p
        v-if="note"
        class="absolute inset-x-2 top-1/2 -translate-y-1/2 rounded-md bg-skema-panel/90 px-2 py-1 text-center text-xs font-medium text-status-error"
        data-testid="logic-ic-power-note"
        role="status"
      >
        {{ note }}
      </p>
    </div>

    <p
      class="min-h-4 tabular-nums text-xs text-skema-text"
      aria-live="polite"
      data-testid="logic-ic-readout"
    >
      {{ readout }}
    </p>

    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-skema-muted">
      <span
        v-for="s in ['high', 'low', 'floating', 'problem'] as const"
        :key="s"
        class="inline-flex items-center gap-1"
      >
        <svg viewBox="0 0 10 10" class="size-2.5" aria-hidden="true">
          <circle
            cx="5"
            cy="5"
            r="3.4"
            :fill="DOT_FILL[s]"
            :stroke="DOT_STROKE[s]"
            stroke-width="1.4"
          />
        </svg>
        {{ STATE_NAME[s] }}
      </span>
    </div>

    <table v-if="gateRows.length > 0" class="w-full text-xs" data-testid="logic-ic-gates">
      <tbody>
        <tr v-for="row in gateRows" :key="row.gate" class="border-t border-skema-border/60">
          <td class="py-1 pr-2 text-skema-muted">Gate {{ row.gate }}</td>
          <td class="py-1 tabular-nums text-skema-text">
            {{ row.inputs.map((x) => `${x.name}=${x.value}`).join(' ') }} → Y={{ row.output }}
          </td>
        </tr>
      </tbody>
    </table>

    <div v-if="shiftRegister" class="space-y-2" data-testid="logic-ic-595">
      <div
        v-for="strip in [
          { title: 'Shift register', boxes: shiftBoxes, id: 'shift' },
          { title: 'Latched outputs', boxes: latchBoxes, id: 'latch' },
        ]"
        :key="strip.id"
        :data-testid="`logic-ic-${strip.id}`"
      >
        <div class="mb-0.5 text-xs font-medium text-skema-muted">{{ strip.title }}</div>
        <div class="grid grid-cols-8 gap-0.5">
          <div
            v-for="box in strip.boxes"
            :key="box.label"
            :data-on="box.on"
            :class="[
              'flex flex-col items-center rounded border py-0.5 tabular-nums text-xs',
              box.on
                ? 'border-status-run bg-status-run text-on-ink'
                : 'border-skema-border bg-skema-panel text-skema-muted',
            ]"
          >
            <span class="text-xs opacity-80">{{ box.label }}</span>
            <span class="font-semibold">{{ box.on ? 1 : 0 }}</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
