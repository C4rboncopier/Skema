<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { IconGauge, IconPlot, IconValue, IconToggleOn, type Icon } from '@/icons'
import type { DashboardWidget, DashboardWidgetType } from '@skema/project-format'
import {
  clampCellRect,
  createWidgetInput,
  DASHBOARD_COLUMNS,
  DASHBOARD_ROW_HEIGHT_PX,
  DASHBOARD_WIDGET_KINDS,
  DASHBOARD_WIDGET_MIME,
  isDashboardWidgetType,
  widgetKind,
  type CellRect,
} from '@/services/dashboard'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'
import DashboardSettings from './DashboardSettings.vue'
import DashboardWidgetCard from './DashboardWidgetCard.vue'

/** `compact` (Split view): no palette or settings pane, just the live grid. */
const props = withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })

const projectStore = useProjectStore()
const editorStore = useEditorStore()
const simStore = useSimulationStore()

const ICONS: Record<DashboardWidgetType, Icon> = {
  gauge: IconGauge,
  line_chart: IconPlot,
  switch: IconToggleOn,
  value_tile: IconValue,
}

const widgets = computed<DashboardWidget[]>(() => projectStore.project.dashboard?.widgets ?? [])
const locked = computed(() => simStore.isEditingLocked)
const selected = computed(
  () => widgets.value.find((w) => w.id === editorStore.selectedDashboardWidgetId) ?? null,
)

const gridRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLElement | null>(null)
const isDragOver = ref(false)

/** Live move/resize preview (committed as one command on pointer up). */
interface Interaction {
  id: string
  mode: 'move' | 'resize'
  startX: number
  startY: number
  origin: CellRect
  current: CellRect
}
const interaction = shallowRef<Interaction | null>(null)

function rectOf(w: DashboardWidget): CellRect {
  const i = interaction.value
  if (i && i.id === w.id) return i.current
  return { x: w.x, y: w.y, w: w.w, h: w.h }
}

const rowCount = computed(() => {
  let rows = 0
  for (const w of widgets.value) rows = Math.max(rows, rectOf(w).y + rectOf(w).h)
  return Math.max(8, rows + 3)
})

function colWidth(): number {
  const width = gridRef.value?.clientWidth ?? 0
  return width > 0 ? width / DASHBOARD_COLUMNS : 80
}

function widgetStyle(w: DashboardWidget) {
  const r = rectOf(w)
  const pct = 100 / DASHBOARD_COLUMNS
  return {
    left: `${r.x * pct}%`,
    width: `${r.w * pct}%`,
    top: `${r.y * DASHBOARD_ROW_HEIGHT_PX}px`,
    height: `${r.h * DASHBOARD_ROW_HEIGHT_PX}px`,
  }
}

function select(id: string | null) {
  editorStore.selectDashboardWidget(id)
}

function addWidget(type: DashboardWidgetType, at: { x: number; y: number } | null) {
  if (locked.value) return
  const input = createWidgetInput(type, at, widgets.value)
  projectStore.run('add_dashboard_widget', input)
  select(input.id)
}

function removeWidget(id: string) {
  if (locked.value) return
  projectStore.run('remove_dashboard_widget', { id })
  if (editorStore.selectedDashboardWidgetId === id) select(null)
}

// Palette → grid drag and drop.
function onPaletteDragStart(event: DragEvent, type: DashboardWidgetType) {
  if (locked.value || !event.dataTransfer) return
  event.dataTransfer.setData(DASHBOARD_WIDGET_MIME, type)
  event.dataTransfer.effectAllowed = 'copy'
}

function hasWidgetData(event: DragEvent): boolean {
  const types = event.dataTransfer?.types
  return !!types && Array.from(types).includes(DASHBOARD_WIDGET_MIME)
}

function onGridDragOver(event: DragEvent) {
  if (locked.value || !hasWidgetData(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  isDragOver.value = true
}

function onGridDrop(event: DragEvent) {
  isDragOver.value = false
  const type = event.dataTransfer?.getData(DASHBOARD_WIDGET_MIME)
  if (locked.value || !isDashboardWidgetType(type)) return
  event.preventDefault()
  const rect = gridRef.value?.getBoundingClientRect()
  const kind = widgetKind(type)
  const x = Math.floor(((event.clientX ?? 0) - (rect?.left ?? 0)) / colWidth())
  const y = Math.floor(((event.clientY ?? 0) - (rect?.top ?? 0)) / DASHBOARD_ROW_HEIGHT_PX)
  addWidget(type, clampCellRect({ x, y, w: kind.w, h: kind.h }))
}

// Move / resize with pointer events.
function startInteraction(event: PointerEvent, w: DashboardWidget, mode: 'move' | 'resize') {
  select(w.id)
  canvasRef.value?.focus({ preventScroll: true })
  if (locked.value || event.button !== 0) return
  event.preventDefault()
  const origin = { x: w.x, y: w.y, w: w.w, h: w.h }
  interaction.value = {
    id: w.id,
    mode,
    startX: event.clientX,
    startY: event.clientY,
    origin,
    current: origin,
  }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', cancelInteraction)
}

function onPointerMove(event: PointerEvent) {
  const i = interaction.value
  if (!i) return
  const dx = (event.clientX - i.startX) / colWidth()
  const dy = (event.clientY - i.startY) / DASHBOARD_ROW_HEIGHT_PX
  const o = i.origin
  const next =
    i.mode === 'move'
      ? clampCellRect({ x: o.x + dx, y: o.y + dy, w: o.w, h: o.h })
      : clampCellRect({
          x: o.x,
          y: o.y,
          w: Math.min(o.w + dx, DASHBOARD_COLUMNS - o.x),
          h: o.h + dy,
        })
  const c = i.current
  if (next.x !== c.x || next.y !== c.y || next.w !== c.w || next.h !== c.h) {
    interaction.value = { ...i, current: next }
  }
}

function removeListeners() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', cancelInteraction)
}

function onPointerUp() {
  const i = interaction.value
  removeListeners()
  interaction.value = null
  if (!i || locked.value) return
  const { origin: o, current: c } = i
  if (o.x === c.x && o.y === c.y && o.w === c.w && o.h === c.h) return
  projectStore.run('move_dashboard_widget', { id: i.id, ...c })
}

function cancelInteraction() {
  removeListeners()
  interaction.value = null
}

onBeforeUnmount(removeListeners)

function onCanvasKeydown(event: KeyboardEvent) {
  if (event.target !== canvasRef.value) return
  if (event.key === 'Escape') {
    select(null)
    return
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && selected.value) {
    // Keep the global Delete shortcut from also removing a part.
    event.preventDefault()
    event.stopPropagation()
    removeWidget(selected.value.id)
  }
}

function onCanvasPointerDown(event: PointerEvent) {
  if (event.target === event.currentTarget || event.target === gridRef.value) select(null)
}
</script>

<template>
  <div class="flex h-full min-h-0 w-full flex-col bg-skema-viewport" data-testid="dashboard-view">
    <!-- Widgets to add -->
    <div
      v-if="!props.compact"
      class="flex h-16 shrink-0 items-center gap-1 overflow-x-auto pr-28 pl-3 [scrollbar-width:none]"
      role="toolbar"
      aria-label="Dashboard widgets"
    >
      <button
        v-for="kind in DASHBOARD_WIDGET_KINDS"
        :key="kind.type"
        type="button"
        :draggable="!locked"
        :disabled="locked"
        :data-widget-type="kind.type"
        class="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-skema-border bg-skema-panel pr-4 pl-3 text-[13.5px] font-medium transition-colors hover:bg-skema-subtle active:bg-skema-border disabled:cursor-not-allowed disabled:opacity-50"
        :title="locked ? 'Stop the simulation to edit' : 'Drag onto the grid, or click to add'"
        @dragstart="onPaletteDragStart($event, kind.type)"
        @click="addWidget(kind.type, null)"
      >
        <component :is="ICONS[kind.type]" class="size-[17px] text-skema-muted" />
        {{ kind.label }}
      </button>
    </div>

    <div class="flex min-h-0 flex-1">
      <!-- Grid canvas -->
      <div
        ref="canvasRef"
        tabindex="0"
        aria-label="Dashboard grid"
        class="relative min-h-0 min-w-0 flex-1 overflow-auto px-3 pt-1 pb-24 outline-none"
        @keydown="onCanvasKeydown"
        @pointerdown="onCanvasPointerDown"
      >
        <div
          ref="gridRef"
          data-testid="dashboard-grid"
          :class="[
            'relative w-full rounded-lg transition-colors',
            isDragOver ? 'bg-brand/5 ring-2 ring-brand/40' : '',
          ]"
          :style="{
            height: `${rowCount * DASHBOARD_ROW_HEIGHT_PX}px`,
            backgroundImage:
              'linear-gradient(to right, rgb(127 127 127 / 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgb(127 127 127 / 0.12) 1px, transparent 1px)',
            backgroundSize: `calc(100% / ${DASHBOARD_COLUMNS}) ${DASHBOARD_ROW_HEIGHT_PX}px`,
          }"
          @dragover="onGridDragOver"
          @dragleave="isDragOver = false"
          @drop="onGridDrop"
        >
          <div
            v-for="w in widgets"
            :key="w.id"
            class="absolute p-1"
            :style="widgetStyle(w)"
            data-testid="dashboard-widget"
          >
            <DashboardWidgetCard
              :widget="w"
              :selected="w.id === editorStore.selectedDashboardWidgetId"
              :locked="locked"
              @move-start="startInteraction($event, w, 'move')"
              @resize-start="startInteraction($event, w, 'resize')"
              @remove="removeWidget(w.id)"
            />
          </div>

          <div
            v-if="widgets.length === 0"
            class="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-skema-muted"
          >
            {{
              props.compact
                ? 'No dashboard widgets yet. Open the Dashboard view to add some.'
                : 'Add a gauge, chart, switch or value above. Then select it to choose its MQTT topic.'
            }}
          </div>
        </div>
      </div>

      <!-- Settings of the selected widget -->
      <aside
        v-if="!props.compact && selected"
        class="w-72 shrink-0 overflow-y-auto border-l border-skema-border bg-skema-panel pb-20"
        aria-label="Widget settings"
      >
        <DashboardSettings
          :widget="selected"
          :locked="locked"
          @remove="removeWidget(selected.id)"
        />
      </aside>
    </div>
  </div>
</template>
