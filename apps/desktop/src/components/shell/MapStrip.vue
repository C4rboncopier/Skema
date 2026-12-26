<script setup lang="ts">
import { computed } from 'vue'
import {
  IconChecks,
  IconDown,
  IconMap,
  IconMessages,
  IconPlot,
  IconTimeline,
  IconUp,
} from '@/icons'
import SerialPlotterPanel from '@/components/code/SerialPlotterPanel.vue'
import ResizeHandle from '@/components/layout/ResizeHandle.vue'
import LiveMap from '@/components/map/LiveMap.vue'
import TimelinePanel from '@/components/map/TimelinePanel.vue'
import PacketInspectorPanel from '@/components/packets/PacketInspectorPanel.vue'
import ChecksPanel from '@/components/shell/ChecksPanel.vue'
import { useEditorStore } from '@/stores/editor'
import { useSystemMapStore } from '@/stores/systemMap'
import type { StripTab } from '@/types/layout'

/** The strip under the scene: the live map, and other views of the same system. */
const editor = useEditorStore()
// Records every run from here on, also while the strip is folded or shows something else.
useSystemMapStore()

const TABS: readonly { id: StripTab; label: string; icon: typeof IconMap }[] = [
  { id: 'map', label: 'Live map', icon: IconMap },
  { id: 'timeline', label: 'Timeline', icon: IconTimeline },
  { id: 'messages', label: 'Messages', icon: IconMessages },
  { id: 'plot', label: 'Plot', icon: IconPlot },
  { id: 'checks', label: 'Checks', icon: IconChecks },
]
const folded = computed(() => editor.stripCollapsed)
const hasErrors = computed(() => editor.problems.some((p) => p.severity === 'error'))
</script>

<template>
  <section
    aria-label="Live map and data"
    data-tour="map"
    class="flex shrink-0 flex-col border-t border-skema-border bg-skema-panel select-none"
    :style="{ height: folded ? '44px' : `min(${editor.stripHeight}px, 46vh)` }"
  >
    <ResizeHandle
      v-if="!folded"
      class="-mt-px"
      axis="vertical"
      :direction="-1"
      :get-size="() => editor.stripHeight"
      label="Resize the strip"
      @resize="editor.setStripHeight"
    />
    <div :class="['flex min-h-0 flex-1', folded ? 'items-center' : '']">
      <div
        role="tablist"
        aria-label="Strip views"
        :aria-orientation="folded ? 'horizontal' : 'vertical'"
        :class="[
          'flex shrink-0 gap-0.5 p-2',
          folded ? 'flex-row py-1.5' : 'w-[136px] flex-col overflow-y-auto',
        ]"
      >
        <button
          v-for="tab in TABS"
          :key="tab.id"
          type="button"
          role="tab"
          :data-testid="`strip-${tab.id}`"
          :aria-selected="!folded && editor.stripTab === tab.id"
          :class="[
            'inline-flex h-8 shrink-0 items-center gap-2 rounded-full pr-3 pl-2.5 text-[13.5px] font-medium transition-colors duration-100',
            !folded && editor.stripTab === tab.id
              ? 'bg-skema-subtle text-skema-text'
              : 'text-skema-muted hover:text-skema-text',
          ]"
          @click="editor.openStrip(tab.id)"
        >
          <component :is="tab.icon" class="size-[17px]" />
          {{ tab.label }}
          <span
            v-if="tab.id === 'checks' && editor.problems.length"
            :class="[
              'ml-auto font-semibold tabular-nums',
              hasErrors ? 'text-status-error' : 'text-status-warn',
            ]"
            >{{ editor.problems.length }}</span
          >
        </button>
      </div>

      <div v-if="!folded" class="min-h-0 min-w-0 flex-1" role="tabpanel">
        <LiveMap v-if="editor.stripTab === 'map'" />
        <TimelinePanel
          v-else-if="editor.stripTab === 'timeline'"
          @show-map="editor.openStrip('map')"
        />
        <PacketInspectorPanel v-else-if="editor.stripTab === 'messages'" />
        <SerialPlotterPanel v-else-if="editor.stripTab === 'plot'" />
        <ChecksPanel v-else />
      </div>
      <span v-else class="flex-1" />

      <button
        type="button"
        :aria-label="folded ? 'Unfold the strip' : 'Fold the strip'"
        :title="folded ? 'Unfold' : 'Fold'"
        class="m-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
        @click="editor.setStripCollapsed(!folded)"
      >
        <IconUp v-if="folded" class="size-[17px]" />
        <IconDown v-else class="size-[17px]" />
      </button>
    </div>
  </section>
</template>
