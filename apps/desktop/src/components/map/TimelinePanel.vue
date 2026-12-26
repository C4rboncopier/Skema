<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { formatSimTime } from '@/services/serialBuffer'
import { lanePath, levelOf, ticksBetween } from '@/services/map/lanes'
import type { Change } from '@/services/map/recorder'
import { useSimulationStore } from '@/stores/simulation'
import { useSystemMapStore } from '@/stores/systemMap'

/**
 * Everything that happened in the run on one time axis: pin levels, serial lines and messages.
 * Dragging the marker looks back: the live map then shows that moment.
 */
defineEmits<{ 'show-map': [] }>()
const store = useSystemMapStore()
const simulation = useSimulationStore()

const SECOND = 1_000_000_000n
const SPANS = [
  { id: '10', label: '10 s', ns: 10n * SECOND },
  { id: '30', label: '30 s', ns: 30n * SECOND },
  { id: '120', label: '2 min', ns: 120n * SECOND },
  { id: 'all', label: 'All', ns: null },
] as const
const spanId = ref<(typeof SPANS)[number]['id']>('10')

const LANE_HEIGHT = 18
const plot = useTemplateRef<HTMLDivElement>('plot')
const width = ref(600)
const resize = new ResizeObserver(([entry]) => {
  if (entry!.contentRect.width > 0) width.value = entry!.contentRect.width
})
// The lanes come and go with the recording.
watch(plot, (now, before) => {
  if (before) resize.unobserve(before)
  if (now) resize.observe(now)
})
onBeforeUnmount(() => resize.disconnect())

/** The end of the window while looking back; the newest moment otherwise. */
const heldEnd = shallowRef<bigint | null>(null)
const timeWindow = computed(() => {
  const span = SPANS.find((s) => s.id === spanId.value)!.ns
  if (span === null) return { from: 0n, to: store.recordedNs > SECOND ? store.recordedNs : SECOND }
  const end = heldEnd.value ?? store.recordedNs
  const to = end > span ? end : span
  return { from: to - span, to }
})
watch(
  [() => store.cursorNs, spanId],
  ([at, span], [, spanBefore]) => {
    if (at === null) {
      heldEnd.value = null
      return
    }
    // The window stands still while looking back, and follows the marker over its edges.
    heldEnd.value ??= store.recordedNs
    const { from, to } = timeWindow.value
    if (at >= from && at <= to) return
    // Opened or zoomed at another moment: put that moment in the middle.
    const middle = at + (to - from) / 2n
    if (span !== spanBefore) heldEnd.value = middle < store.recordedNs ? middle : store.recordedNs
    else heldEnd.value = at < from ? at + (to - from) : at
  },
  { immediate: true },
)

const xOf = (t: bigint) => {
  const { from, to } = timeWindow.value
  return (Number(t - from) / Number(to - from)) * width.value
}

/** Also the parts of boards that are folded on the map. */
const stationById = computed(() => new Map(store.full.stations.map((s) => [s.id, s])))

const lanes = computed(() => {
  void store.samples
  const { from, to } = timeWindow.value
  return store.full.lines
    .filter((l) => l.signal !== 'network')
    .map((line) => {
      const changes: Change<number | null>[] = store.readings
        .within(line.id, from, to)
        .map((c) => ({ t: c.t, value: levelOf(c.value) }))
      return {
        id: line.id,
        signal: line.signal,
        part: stationById.value.get(line.from)?.kind === 'board' ? line.to : line.from,
        label: line.label,
        path: lanePath(changes, from, to, width.value, LANE_HEIGHT - 4, store.recordedNs),
        now: store.frame.levels[line.id]?.label ?? '',
      }
    })
})
const nameOf = (id: string) => stationById.value.get(id)?.name ?? id

/** At most one tick per pixel. */
function ticks<T extends { t: bigint }>(events: readonly T[], keep: (e: T) => boolean) {
  const { from, to } = timeWindow.value
  const seen = new Map<number, T>()
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!
    if (event.t > to) continue
    if (event.t < from) break
    if (keep(event)) seen.set(Math.round(xOf(event.t)), event)
  }
  return [...seen].map(([x, event]) => ({ x, event }))
}
const talkers = computed(() => {
  const ids = new Set(store.serial.map((s) => s.boardId))
  return [...ids].map((id) => ({ id, ticks: ticks(store.serial, (s) => s.boardId === id) }))
})
const messageTicks = computed(() => ticks(store.messages, () => true))

const axis = computed(() => {
  const { from, to } = timeWindow.value
  const [a, b] = [Number(from) / 1e9, Number(to) / 1e9]
  return ticksBetween(a, b, Math.max(2, Math.floor(width.value / 90))).map((s) => ({
    x: ((s - a) / (b - a)) * width.value,
    label: s < 60 ? `${s} s` : formatSimTime(BigInt(Math.round(s * 1e9))).replace(/\.000$/, ''),
  }))
})

/** What was said around the chosen moment, newest first. */
const saidAt = computed(() => {
  const at = store.cursorNs ?? store.recordedNs
  const out: { t: bigint; who: string; text: string; failed: boolean }[] = []
  for (let i = store.serial.length - 1; i >= 0 && out.length < 6; i--) {
    const s = store.serial[i]!
    if (s.t <= at) out.push({ t: s.t, who: nameOf(s.boardId), text: s.text, failed: false })
  }
  const spoken = out.length
  for (let i = store.messages.length - 1; i >= 0 && out.length < spoken + 6; i--) {
    const m = store.messages[i]!
    if (m.t <= at) {
      out.push({ t: m.t, who: `${nameOf(m.from)}, ${m.type}`, text: m.text, failed: m.failed })
    }
  }
  return out.sort((a, b) => (b.t > a.t ? 1 : b.t < a.t ? -1 : 0)).slice(0, 6)
})

// --- the marker -----------------------------------------------------------------------------

let dragging = false
function look(event: PointerEvent) {
  const rect = plot.value!.getBoundingClientRect()
  const share = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
  const { from, to } = timeWindow.value
  store.lookAt(from + BigInt(Math.round(Number(to - from) * share)))
}
function onDown(event: PointerEvent) {
  if (event.button !== 0 || store.recordedNs === 0n) return
  dragging = true
  plot.value?.setPointerCapture(event.pointerId)
  look(event)
}
const onMove = (event: PointerEvent) => dragging && look(event)
const onUp = () => (dragging = false)

function onKey(event: KeyboardEvent) {
  const at = store.cursorNs ?? store.recordedNs
  const step = event.shiftKey ? SECOND : SECOND / 10n
  if (event.key === 'ArrowLeft') store.lookAt(at - step)
  else if (event.key === 'ArrowRight') store.lookAt(at + step)
  else if (event.key === 'Home') store.lookAt(0n)
  else if (event.key === 'End') store.lookAt(store.recordedNs)
  else if (event.key === 'Escape' && store.cursorNs !== null) store.lookAt(null)
  else return
  event.preventDefault()
  event.stopPropagation()
}
const markerX = computed(() => (store.cursorNs === null ? null : xOf(store.cursorNs)))
const empty = computed(() => store.recordedNs === 0n)
</script>

<template>
  <div class="flex h-full min-h-0 flex-col" data-testid="timeline">
    <p
      v-if="empty"
      class="flex h-full items-center justify-center px-6 text-center text-[13.5px] text-skema-muted"
    >
      Press Run. Pin levels, serial lines and messages are recorded here, so you can go back to any
      moment.
    </p>
    <template v-else>
      <div class="flex h-10 shrink-0 items-center gap-1 pr-2 pl-1">
        <button
          v-for="span in SPANS"
          :key="span.id"
          type="button"
          :aria-pressed="spanId === span.id"
          :class="[
            'h-7 rounded-full px-3 text-[13px] font-medium transition-colors',
            spanId === span.id
              ? 'bg-skema-subtle text-skema-text'
              : 'text-skema-muted hover:text-skema-text',
          ]"
          @click="spanId = span.id"
        >
          {{ span.label }}
        </button>
        <span class="ml-3 text-[13.5px] font-semibold tabular-nums" aria-live="off">
          {{ formatSimTime(store.cursorNs ?? store.recordedNs) }}
        </span>
        <button
          v-if="store.cursorNs !== null"
          type="button"
          class="ml-2 h-8 rounded-full bg-brand px-3 text-[13px] font-medium text-on-ink"
          data-testid="timeline-live"
          @click="store.lookAt(null)"
        >
          {{ simulation.isLive ? 'Back to live' : 'Go to the end' }}
        </button>
        <span v-else class="ml-1 text-[13px] text-skema-muted">Drag the lanes to look back</span>
        <button
          v-if="store.cursorNs !== null"
          type="button"
          class="ml-1 h-7 rounded-full px-3 text-[13px] font-medium text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
          @click="$emit('show-map')"
        >
          Show on the map
        </button>
      </div>

      <div class="flex min-h-0 flex-1">
        <div class="flex min-w-0 flex-1 overflow-y-auto">
          <!-- Names -->
          <div class="w-60 shrink-0 pt-5 pr-3 pl-3 text-[12.5px]">
            <div
              v-for="lane in lanes"
              :key="lane.id"
              class="flex h-6 items-center gap-1.5 whitespace-nowrap"
            >
              <span
                class="size-2.5 shrink-0 rounded-full border-[3px]"
                :style="{ borderColor: `var(--signal-${lane.signal})` }"
              />
              <span class="truncate font-medium" :title="nameOf(lane.part)">{{
                nameOf(lane.part)
              }}</span>
              <span class="shrink-0 text-skema-muted">{{ lane.label }}</span>
              <span class="ml-auto pl-1.5 text-skema-muted tabular-nums">{{ lane.now }}</span>
            </div>
            <div v-for="talker in talkers" :key="talker.id" class="flex h-6 items-center gap-1.5">
              <span class="size-2.5 shrink-0 rounded-full border-[3px] border-signal-bus" />
              <span class="truncate font-medium">
                {{ nameOf(talker.id) }}
                <span class="font-normal text-skema-muted">Serial</span>
              </span>
            </div>
            <div v-if="messageTicks.length" class="flex h-6 items-center gap-1.5">
              <span class="size-2.5 shrink-0 rounded-full border-[3px] border-signal-network" />
              <span class="font-medium">Messages</span>
            </div>
          </div>

          <!-- Lanes -->
          <div
            ref="plot"
            role="slider"
            tabindex="0"
            aria-label="Moment shown on the map"
            :aria-valuemin="0"
            :aria-valuemax="Number(store.recordedNs / 1000000n)"
            :aria-valuenow="Number((store.cursorNs ?? store.recordedNs) / 1000000n)"
            :aria-valuetext="formatSimTime(store.cursorNs ?? store.recordedNs)"
            class="relative min-w-0 flex-1 cursor-ew-resize touch-none self-start outline-none focus-visible:outline-2 focus-visible:outline-ring"
            data-testid="timeline-plot"
            @pointerdown="onDown"
            @pointermove="onMove"
            @pointerup="onUp"
            @pointercancel="onUp"
            @keydown="onKey"
          >
            <div class="relative h-5 text-xs text-skema-muted tabular-nums">
              <span
                v-for="tick in axis"
                :key="tick.x"
                class="absolute top-0 -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full"
                :style="{ left: `${tick.x}px` }"
                >{{ tick.label }}</span
              >
            </div>
            <svg
              v-for="lane in lanes"
              :key="lane.id"
              class="block h-6 w-full overflow-visible border-b border-skema-border/60"
              aria-hidden="true"
            >
              <path
                :d="lane.path"
                transform="translate(0 5)"
                fill="none"
                stroke-width="2"
                stroke-linejoin="round"
                :stroke="`var(--signal-${lane.signal})`"
              />
            </svg>
            <svg
              v-for="talker in talkers"
              :key="talker.id"
              class="block h-6 w-full border-b border-skema-border/60"
              aria-hidden="true"
            >
              <path
                v-for="tick in talker.ticks"
                :key="tick.x"
                :d="`M${tick.x} 6V18`"
                class="stroke-signal-bus"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
            <svg v-if="messageTicks.length" class="block h-6 w-full" aria-hidden="true">
              <path
                v-for="tick in messageTicks"
                :key="tick.x"
                :d="tick.event.failed ? `M${tick.x - 3} 9l6 6m0-6l-6 6` : `M${tick.x} 6V18`"
                :class="tick.event.failed ? 'stroke-status-error' : 'stroke-signal-network'"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
            <div
              v-if="markerX !== null && markerX >= 0 && markerX <= width"
              class="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-skema-text"
              :style="{ left: `${markerX}px` }"
              data-testid="timeline-marker"
            >
              <span
                class="absolute top-0 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-skema-text"
              />
            </div>
          </div>
        </div>

        <!-- What was said then -->
        <div
          class="hidden w-72 shrink-0 overflow-y-auto border-l border-skema-border px-3 xl:block"
        >
          <p class="py-1 text-[12.5px] font-semibold">Up to this moment</p>
          <p v-if="saidAt.length === 0" class="text-[12.5px] text-skema-muted">
            No serial lines or messages yet.
          </p>
          <ul v-else class="space-y-1 pb-2">
            <li v-for="(said, i) in saidAt" :key="i">
              <button
                type="button"
                class="-mx-1.5 block w-[calc(100%+12px)] rounded-lg px-1.5 py-0.5 text-left text-[12.5px] leading-snug transition-colors hover:bg-skema-subtle"
                data-testid="timeline-said"
                @click="store.lookAt(said.t)"
              >
                <span class="text-skema-muted tabular-nums"
                  >{{ formatSimTime(said.t) }} {{ said.who }}</span
                >
                <span class="block truncate" :class="said.failed && 'text-status-error'">
                  {{ said.failed ? 'Not delivered: ' : '' }}{{ said.text }}
                </span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </template>
  </div>
</template>
