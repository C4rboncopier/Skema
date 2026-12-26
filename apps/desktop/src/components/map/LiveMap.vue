<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { IconError, IconExpand, IconMinus, IconPlus, IconPower } from '@/icons'
import IconButton from '@/components/shell/IconButton.vue'
import {
  fitMap,
  layoutSystemMap,
  stationName,
  STATION_WIDTH,
  type PlacedLine,
  type PlacedStation,
} from '@/services/map/layout'
import { formatSimTime } from '@/services/serialBuffer'
import { useEditorStore } from '@/stores/editor'
import { useSimulationStore } from '@/stores/simulation'
import { useSystemMapStore, type MapMessage } from '@/stores/systemMap'

/** The whole system as stations and lines, in step with the simulation (DESIGN.md). */
const store = useSystemMapStore()
const editor = useEditorStore()
const simulation = useSimulationStore()

const layout = computed(() => layoutSystemMap(store.map))
const lineById = computed(() => new Map(layout.value.lines.map((l) => [l.id, l])))
const hasBoard = computed(() => layout.value.stations.some((s) => s.kind === 'board'))
const live = computed(() => simulation.status !== 'idle' || store.cursorNs !== null)

// --- view -----------------------------------------------------------------------------------

const box = useTemplateRef<HTMLDivElement>('box')
const size = shallowRef({ width: 0, height: 0 })
const view = shallowRef({ x: 0, y: 0, scale: 1 })
/** The map fits itself until the person moves it. */
const moved = ref(false)
const MIN_FIT = 0.78

function fit(smallest = MIN_FIT) {
  const { width, height } = size.value
  if (!width || !height) return
  view.value = fitMap(layout.value, size.value, smallest)
}
function fitAll() {
  moved.value = false
  fit(0.3)
}
function zoom(factor: number, at = { x: size.value.width / 2, y: size.value.height / 2 }) {
  moved.value = true
  const before = view.value
  const scale = Math.min(2.5, Math.max(0.3, before.scale * factor))
  const by = scale / before.scale
  view.value = { scale, x: at.x - (at.x - before.x) * by, y: at.y - (at.y - before.y) * by }
}
function onWheel(event: WheelEvent) {
  const rect = box.value!.getBoundingClientRect()
  zoom(Math.exp(-event.deltaY * 0.0014), {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  })
}

interface Drag {
  readonly x: number
  readonly y: number
  readonly from: { x: number; y: number }
  readonly id: number
  /** A small movement is still a click. */
  started: boolean
}
let drag: Drag | null = null
function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  drag = {
    x: event.clientX,
    y: event.clientY,
    from: view.value,
    id: event.pointerId,
    started: false,
  }
}
function onPointerMove(event: PointerEvent) {
  if (!drag) return
  const dx = event.clientX - drag.x
  const dy = event.clientY - drag.y
  if (!drag.started) {
    if (Math.hypot(dx, dy) < 4) return
    drag.started = true
    moved.value = true
    box.value?.setPointerCapture(drag.id)
  }
  view.value = { ...view.value, x: drag.from.x + dx, y: drag.from.y + dy }
}
const onPointerUp = () => (drag = null)

let resize: ResizeObserver | null = null
onMounted(() => {
  resize = new ResizeObserver(([entry]) => {
    size.value = { width: entry!.contentRect.width, height: entry!.contentRect.height }
    if (!moved.value) fit()
  })
  if (box.value) resize.observe(box.value)
})
onBeforeUnmount(() => resize?.disconnect())
watch(layout, () => {
  if (!moved.value) fit()
})

// --- stations and lines ---------------------------------------------------------------------

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text

function textOf(s: PlacedStation) {
  const value = store.frame.values[s.id] ?? ''
  const name = stationName(s)
  if (s.text === 'stack') {
    return {
      name,
      value: cut(value, s.kind === 'board' ? 14 : 20),
      anchor: 'middle',
      x: s.x,
      nameY: s.y - s.height / 2 - 10,
      valueY: s.y + s.height / 2 + 19,
    }
  }
  const left = s.text === 'left'
  return {
    name,
    value: cut(value, 18),
    anchor: left ? 'end' : 'start',
    x: s.x + (left ? -20 : 20),
    nameY: value ? s.y - 5 : s.y + 5,
    valueY: s.y + 16,
  }
}

const isSelected = (s: PlacedStation) => editor.isPartSelected(s.id)

function open(s: PlacedStation) {
  if (s.kind === 'broker' || s.kind === 'service') editor.openSide('network')
  else if (s.kind === 'dashboard') editor.setViewMode('dashboard')
  else editor.selectPart(s.id)
}
function openLine(line: PlacedLine) {
  if (line.signal === 'network') editor.openStrip('messages')
  else if (line.wireIds[0]) editor.selectWire(line.wireIds[0])
}

/** High is a thick line, low a thin one, so the state does not depend on colour. */
function lineWidth(line: PlacedLine): number {
  if (!live.value || line.signal === 'network' || line.signal === 'bus') return 6
  const reading = store.frame.levels[line.id]
  if (!reading) return 6
  return reading.label === 'LOW' || reading.tone === 'low' ? 3 : 7
}
const lineColor = (line: PlacedLine) => `var(--signal-${line.signal})`

function lineText(line: PlacedLine): string {
  const rate = store.cursorNs === null ? (store.rates[line.id] ?? 0) : 0
  return rate > 10 ? `${line.label}, ${rate} a second` : line.label
}
const nameOf = (id: string) => store.stationById.get(id)?.name ?? id
function lineTitle(line: PlacedLine): string {
  const reading = store.frame.levels[line.id]
  return [
    `${nameOf(line.from)} to ${nameOf(line.to)}: ${line.label}`,
    reading?.label,
    store.frame.faults[line.id],
  ]
    .filter(Boolean)
    .join('. ')
}

interface MapFault {
  readonly id: string
  readonly text: string
  readonly who: string
  readonly line: PlacedLine | null
}
const faults = computed(() =>
  Object.entries(store.frame.faults).flatMap(([id, text]): MapFault[] => {
    const line = lineById.value.get(id)
    if (line) return [{ id, text, who: `${nameOf(line.from)} to ${nameOf(line.to)}`, line }]
    const station = layout.value.stations.find((s) => s.id === id)
    return station ? [{ id, text, who: station.name, line: null }] : []
  }),
)
function showFault(fault: MapFault) {
  if (fault.line) {
    const board = store.stationById.get(fault.line.from)
    if (board?.partId) editor.selectPart(board.id)
  } else editor.selectPart(fault.id)
}

// --- messages on the move -------------------------------------------------------------------

interface Pulse {
  readonly key: string
  readonly path: string
  readonly reverse: boolean
  readonly delay: number
  readonly failed: boolean
}
const STEP_MS = 420
const pulses = shallowRef<readonly Pulse[]>([])
const flashing = ref<ReadonlySet<string>>(new Set())
const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')
let shownSeq = -1

function flash(id: string) {
  flashing.value = new Set([...flashing.value, id])
  window.setTimeout(() => {
    const next = new Set(flashing.value)
    next.delete(id)
    flashing.value = next
  }, 400)
}

function send(message: MapMessage) {
  if (message.route.length === 0) return
  // A busy line shows its rate instead.
  if (message.route.some((step) => (store.rates[step.lineId] ?? 0) > 10)) return
  if (calm?.matches) {
    const last = lineById.value.get(message.route[message.route.length - 1]!.lineId)
    if (last) flash(message.route[message.route.length - 1]!.reverse ? last.from : last.to)
    return
  }
  const added = message.route.flatMap((step, i): Pulse[] => {
    const line = lineById.value.get(step.lineId)
    if (!line) return []
    return [
      {
        key: `${message.seq}-${i}`,
        path: line.path,
        reverse: step.reverse,
        delay: i * STEP_MS,
        failed: message.failed,
      },
    ]
  })
  pulses.value = [...pulses.value, ...added].slice(-60)
}
function endPulse(key: string) {
  pulses.value = pulses.value.filter((p) => p.key !== key)
}

watch(
  () => store.messages,
  (messages) => {
    const last = messages[messages.length - 1]
    if (!last) {
      shownSeq = -1
      return
    }
    if (store.cursorNs === null && simulation.isRunning && document.visibilityState === 'visible') {
      for (const m of messages.slice(-12)) if (m.seq > shownSeq) send(m)
    }
    shownSeq = last.seq
  },
)

/** Looking back: the messages of the half second before the chosen moment, standing still. */
const nearMarks = computed(() => {
  const at = store.cursorNs
  if (at === null) return []
  const marks = new Map<string, { x: number; y: number }>()
  for (const m of store.messages) {
    if (m.t > at || m.t <= at - 500_000_000n) continue
    for (const step of m.route) {
      const line = lineById.value.get(step.lineId)
      if (line) marks.set(step.lineId, { x: line.labelAt.x, y: farY(line) })
    }
  }
  return [...marks.values()]
})
/** Height of the straight run that carries the label. */
function farY(line: PlacedLine): number {
  const { x, y } = line.labelAt
  const points = line.points
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!]
    if (Math.abs(a.y - b.y) < 0.5 && Math.min(a.x, b.x) <= x && Math.max(a.x, b.x) >= x) {
      if (Math.abs(a.y - y) < 20) return a.y
    }
  }
  return y
}

function onStationKey(event: KeyboardEvent, s: PlacedStation) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    open(s)
    return
  }
  if (event.key.toLowerCase() === 'f' && s.kind === 'board' && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    event.stopPropagation()
    store.toggleFold(s.id)
    return
  }
  if (!event.key.startsWith('Arrow')) return
  event.preventDefault()
  event.stopPropagation()
  // The nearest station in that direction.
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
    event.key as 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'
  ] as [number, number]
  let best: { id: string; cost: number } | null = null
  for (const other of layout.value.stations) {
    const along = (other.x - s.x) * dx + (other.y - s.y) * dy
    if (other.id === s.id || along < 8) continue
    const across = Math.abs((other.x - s.x) * dy) + Math.abs((other.y - s.y) * dx)
    const cost = along + across * 2
    if (!best || cost < best.cost) best = { id: other.id, cost }
  }
  if (best) {
    box.value?.querySelector<SVGGElement>(`[data-station="${CSS.escape(best.id)}"]`)?.focus()
  }
}
</script>

<template>
  <div
    ref="box"
    class="relative h-full touch-none overflow-hidden"
    :class="hasBoard && 'cursor-grab active:cursor-grabbing'"
    data-testid="live-map"
    @wheel.prevent="onWheel"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <div
      v-if="!hasBoard"
      class="flex h-full flex-col items-center justify-center gap-3 text-[13.5px] text-skema-muted"
    >
      <p>Add a board to start your map.</p>
      <button
        type="button"
        class="h-8 rounded-full border border-skema-border-strong px-3.5 font-medium text-skema-text transition-colors hover:bg-skema-subtle"
        @click="editor.openParts()"
      >
        Add a part
      </button>
    </div>

    <template v-else>
      <svg class="size-full select-none" role="group" aria-label="Live map of the system">
        <g :transform="`translate(${view.x} ${view.y}) scale(${view.scale})`">
          <!-- Lines -->
          <g
            v-for="line in layout.lines"
            :key="line.id"
            class="map-line cursor-pointer"
            :data-line="line.id"
            @click="openLine(line)"
          >
            <title>{{ lineTitle(line) }}</title>
            <path :d="line.path" fill="none" stroke="transparent" stroke-width="16" />
            <path
              :d="line.path"
              fill="none"
              :stroke="lineColor(line)"
              :stroke-width="lineWidth(line)"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="map-track"
            />
          </g>

          <!-- Real messages, moving once along their lines -->
          <path
            v-for="pulse in pulses"
            :key="pulse.key"
            :d="pulse.path"
            path-length="100"
            fill="none"
            :class="['map-pulse', pulse.reverse && 'map-pulse-back']"
            :style="{ animationDelay: `${pulse.delay}ms`, animationDuration: `${STEP_MS}ms` }"
            :stroke="pulse.failed ? 'var(--skema-status-error)' : 'var(--skema-bg-panel)'"
            @animationend="endPulse(pulse.key)"
          />
          <circle
            v-for="(mark, i) in nearMarks"
            :key="`near-${i}`"
            :cx="mark.x"
            :cy="mark.y"
            r="4"
            class="fill-skema-panel stroke-signal-network"
            stroke-width="2.5"
          />

          <!-- Line labels -->
          <g v-for="line in layout.lines" :key="`l-${line.id}`" class="pointer-events-none">
            <text
              v-if="line.labelShown"
              :x="line.labelAt.x"
              :y="line.labelAt.y"
              :text-anchor="line.labelAt.anchor"
              :style="{ fill: `var(--signal-${line.signal}-text)` }"
              class="map-label"
            >
              {{ lineText(line) }}
            </text>
            <!-- A break in the line -->
            <g
              v-if="store.frame.faults[line.id]"
              :transform="`translate(${line.labelAt.x} ${farY(line)})`"
            >
              <circle r="11" class="fill-skema-panel" />
              <path
                d="M-4.5 -4.5L4.5 4.5M4.5 -4.5L-4.5 4.5"
                class="stroke-status-error"
                stroke-width="2.5"
                stroke-linecap="round"
              />
            </g>
          </g>

          <!-- Stations -->
          <g
            v-for="s in layout.stations"
            :key="s.id"
            role="button"
            tabindex="0"
            :data-station="s.id"
            :aria-label="`${s.name}${store.frame.values[s.id] ? `, ${store.frame.values[s.id]}` : ''}`"
            :aria-pressed="isSelected(s)"
            class="map-station cursor-pointer outline-none"
            :aria-keyshortcuts="s.kind === 'board' ? 'F' : undefined"
            @click="open(s)"
            @dblclick.stop="s.kind === 'board' && store.toggleFold(s.id)"
            @keydown="onStationKey($event, s)"
          >
            <title v-if="s.kind === 'board'">
              {{ s.name }}. Double-click or press F to {{ s.folded ? 'unfold' : 'fold' }} its parts.
            </title>
            <rect
              :x="s.x - STATION_WIDTH / 2"
              :y="s.y - s.height / 2"
              :width="STATION_WIDTH"
              :height="s.height"
              :rx="STATION_WIDTH / 2"
              :class="[
                'map-stop',
                isSelected(s) ? 'fill-skema-text' : 'fill-skema-panel',
                flashing.has(s.id) ? 'stroke-signal-network' : 'stroke-skema-text',
              ]"
              stroke-width="3.5"
            />
            <text
              :x="textOf(s).x"
              :y="textOf(s).nameY"
              :text-anchor="textOf(s).anchor"
              class="map-name"
            >
              {{ textOf(s).name }}
            </text>
            <text
              v-if="textOf(s).value"
              :x="textOf(s).x"
              :y="textOf(s).valueY"
              :text-anchor="textOf(s).anchor"
              :class="[
                'tabular-nums',
                s.text === 'stack' ? 'map-note' : 'map-value',
                s.text !== 'stack' && textOf(s).value.length > 9 && 'map-value-long',
              ]"
            >
              {{ textOf(s).value }}
            </text>
          </g>
        </g>
      </svg>

      <!-- The same content for screen readers -->
      <ul class="sr-only" aria-label="Connections">
        <li v-for="line in layout.lines" :key="line.id">{{ lineTitle(line) }}</li>
      </ul>

      <div class="absolute top-2 right-2 flex items-center gap-0.5" @pointerdown.stop>
        <IconButton
          :label="store.showPower ? 'Hide power and ground' : 'Show power and ground'"
          side="bottom"
          :active="store.showPower"
          data-testid="map-power"
          @click="store.showPower = !store.showPower"
        >
          <IconPower />
        </IconButton>
        <IconButton label="Zoom out" side="bottom" @click="zoom(0.8)"><IconMinus /></IconButton>
        <IconButton label="Zoom in" side="bottom" @click="zoom(1.25)"><IconPlus /></IconButton>
        <IconButton label="Fit" tip="Fit the whole map" side="bottom" @click="fitAll">
          <IconExpand />
        </IconButton>
      </div>

      <div
        class="pointer-events-none absolute inset-x-2 bottom-2 flex items-end justify-between gap-3"
      >
        <button
          v-if="faults[0]"
          type="button"
          class="pointer-events-auto flex max-w-[70%] items-center gap-2 rounded-full bg-skema-subtle py-1.5 pr-3.5 pl-2.5 text-left text-[13px]"
          data-testid="map-fault"
          @click="showFault(faults[0]!)"
          @pointerdown.stop
        >
          <IconError class="size-[17px] shrink-0 text-status-error" />
          <span class="truncate">
            <span class="font-semibold">{{ faults[0].who }}:</span> {{ faults[0].text }}
          </span>
          <span v-if="faults.length > 1" class="shrink-0 text-skema-muted">
            and {{ faults.length - 1 }} more
          </span>
        </button>
        <span v-else />
        <button
          v-if="store.cursorNs !== null"
          type="button"
          class="pointer-events-auto h-8 shrink-0 rounded-full bg-brand px-3.5 text-[13px] font-medium text-on-ink tabular-nums"
          data-testid="map-back-to-live"
          @click="store.lookAt(null)"
          @pointerdown.stop
        >
          {{ simulation.isLive ? 'Back to live' : 'Close the recording' }}, now at
          {{ formatSimTime(store.cursorNs) }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.map-name,
.map-value,
.map-note,
.map-label {
  font-family: var(--font-sans);
  fill: var(--skema-text-primary);
  /* An edge in the colour of the panel, so a line under the text does not cross it out. */
  paint-order: stroke;
  stroke: var(--skema-bg-panel);
  stroke-width: 3px;
  stroke-linejoin: round;
}
.map-name {
  font-size: 13.5px;
  font-weight: 600;
}
.map-value {
  font-size: 20px;
  font-weight: 750;
  letter-spacing: -0.02em;
}
.map-value-long {
  font-size: 15px;
  font-weight: 650;
  letter-spacing: 0;
}
.map-note {
  font-size: 12.5px;
  fill: var(--skema-text-muted);
}
.map-label {
  font-size: 12px;
  font-weight: 650;
}
.map-track {
  transition: stroke-width 120ms ease-out;
}
.map-stop {
  transition: fill 120ms ease-out;
}
.map-station:hover .map-stop {
  stroke-width: 5;
}
.map-station:focus-visible .map-stop {
  outline: 2px solid var(--ring);
  outline-offset: 4px;
  border-radius: 14px;
}
.map-line:hover .map-track {
  stroke-width: 9;
}
.map-pulse {
  stroke-width: 3.5;
  stroke-linecap: round;
  stroke-dasharray: 5 200;
  stroke-dashoffset: 6;
  pointer-events: none;
  animation: map-go linear both;
}
.map-pulse-back {
  animation-name: map-back;
}
@keyframes map-go {
  from {
    stroke-dashoffset: 6;
  }
  to {
    stroke-dashoffset: -101;
  }
}
@keyframes map-back {
  from {
    stroke-dashoffset: -101;
  }
  to {
    stroke-dashoffset: 6;
  }
}
</style>
