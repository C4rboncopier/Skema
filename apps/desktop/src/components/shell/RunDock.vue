<script setup lang="ts">
import { computed } from 'vue'
import {
  IconHand,
  IconMove,
  IconPause,
  IconPlay,
  IconPointer,
  IconRotate,
  IconStep,
  IconStop,
  IconTrash,
  IconWire,
} from '@/icons'
import { usePlatform } from '@skema/ui'
import SkemaLoader from '@/components/brand/SkemaLoader.vue'
import IconButton from '@/components/shell/IconButton.vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { isArduinoBoardPartId } from '@/services/compilerService'
import { describeCpuBudget } from '@/services/cpuBudget'
import { isPiPartId } from '@/services/piFiles'
import { deleteSelection } from '@/services/selectionCommands'
import { useEditorStore } from '@/stores/editor'
import { useGraphicsStore } from '@/stores/graphics'
import { useProjectStore } from '@/stores/project'
import { SIM_SPEED_OPTIONS, useSimulationStore, type SimSpeed } from '@/stores/simulation'
import type { ViewportTool } from '@/types/layout'

/** Run, pause, step, clock and speed, then the tools for the scene. Floats on the scene. */
const props = withDefaults(defineProps<{ tools?: boolean }>(), { tools: true })

const platform = usePlatform()
const editor = useEditorStore()
const project = useProjectStore()
const sim = useSimulationStore()
const graphics = useGraphicsStore()

const TOOLS: readonly { id: ViewportTool; label: string; key: string; icon: typeof IconHand }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: IconPointer },
  { id: 'move', label: 'Move', key: 'G', icon: IconMove },
  { id: 'rotate', label: 'Rotate', key: 'R', icon: IconRotate },
  { id: 'wire', label: 'Wire', key: 'W', icon: IconWire },
  { id: 'hand', label: 'Pan', key: 'H', icon: IconHand },
]
const LOCKED = 'Stop the simulation to edit'

const locked = computed(() => sim.isEditingLocked)
/** Pan and Select only look and pick, so they work while the simulation runs. */
const toolLocked = (tool: ViewportTool) => locked.value && tool !== 'hand' && tool !== 'select'
const hasSelection = computed(
  () => editor.selectedPartIds.length > 0 || editor.selectedWireId !== null,
)

function deleteSelected() {
  if (locked.value) return
  if (editor.selectedWireId) {
    project.run('remove_wire', { id: editor.selectedWireId })
    editor.selectWire(null)
  } else deleteSelection(project, editor)
}

const budget = computed(() =>
  describeCpuBudget({
    boards: project.project.parts.filter(
      (p) => isArduinoBoardPartId(p.partId) || isPiPartId(p.partId),
    ).length,
    speed: sim.speed,
    realTimeRatio: sim.realTimeRatio,
    canLowerGraphics: graphics.level !== 'low',
  }),
)
const behind = computed(() => sim.isRunning && budget.value.tone === 'behind')

function onSpeed(event: Event) {
  sim.setSpeed(Number((event.target as HTMLSelectElement).value) as SimSpeed)
}
</script>

<template>
  <div
    class="pointer-events-auto flex h-13 items-center gap-0.5 rounded-full border border-skema-border bg-skema-panel px-1.5 shadow-float select-none"
  >
    <div class="flex items-center gap-0.5" role="group" aria-label="Simulation controls">
      <button
        v-if="sim.isRunning || sim.isPaused"
        type="button"
        aria-label="Stop simulation"
        title="Stop and go back to editing"
        class="inline-flex h-10 items-center gap-2 rounded-full bg-brand pr-4 pl-3 text-[13.5px] font-semibold text-on-ink transition-colors hover:bg-brand/85 active:bg-brand/75"
        @click="sim.stop()"
      >
        <IconStop class="size-[17px]" />
        Stop
      </button>
      <button
        v-else
        type="button"
        data-tour="run"
        aria-label="Run simulation"
        title="Compile what changed, then run"
        :disabled="sim.isCompiling"
        class="inline-flex h-10 items-center gap-2 rounded-full bg-brand pr-4 pl-3 text-[13.5px] font-semibold text-on-ink transition-colors hover:bg-brand/85 active:bg-brand/75 disabled:cursor-wait"
        @click="void sim.startOrResume(platform)"
      >
        <SkemaLoader v-if="sim.isCompiling" :size="17" label="Compiling" />
        <IconPlay v-else class="size-[17px]" />
        {{ sim.isCompiling ? 'Compiling…' : 'Run' }}
      </button>

      <IconButton
        v-if="sim.isPaused"
        large
        label="Resume simulation"
        @click="void sim.startOrResume(platform)"
      >
        <IconPlay />
      </IconButton>
      <IconButton
        v-else
        large
        label="Pause simulation"
        :disabled="!sim.isRunning"
        @click="sim.pause()"
      >
        <IconPause />
      </IconButton>
      <IconButton
        large
        label="Step simulation"
        tip="Step 1 ms"
        :disabled="sim.isCompiling"
        @click="void sim.stepOnce(platform)"
      >
        <IconStep />
      </IconButton>

      <!-- The warning goes under the clock: beside it, it would push Stop to where Pause was. -->
      <span class="flex min-w-[82px] flex-col items-center px-1">
        <span aria-label="Simulation clock" class="text-base leading-5 font-[650] tabular-nums">{{
          sim.formattedSimTime
        }}</span>
        <span
          v-if="behind"
          data-testid="run-behind"
          class="text-xs leading-4 font-medium whitespace-nowrap text-status-warn"
        >
          runs at {{ sim.realTimeRatio.toFixed(1) }}×
        </span>
      </span>

      <Tooltip :disabled="!behind">
        <TooltipTrigger as-child>
          <span class="inline-flex items-center" data-testid="run-speed" :data-behind="behind">
            <select
              :value="sim.speed"
              aria-label="Simulation speed"
              :class="[
                'h-8 cursor-pointer appearance-none rounded-full bg-transparent px-2 text-center text-[13.5px] font-medium tabular-nums transition-colors outline-none hover:bg-skema-subtle focus-visible:ring-2 focus-visible:ring-ring',
                behind ? 'text-status-warn' : 'text-skema-muted hover:text-skema-text',
              ]"
              @change="onSpeed"
            >
              <option v-for="s in SIM_SPEED_OPTIONS" :key="s" :value="s">{{ s }}×</option>
            </select>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" class="max-w-72">
          <p class="mb-1 font-medium">This PC cannot keep up with that speed</p>
          <ul class="list-disc space-y-0.5 pl-4">
            <li v-for="tip in budget.tips" :key="tip">{{ tip }}</li>
          </ul>
        </TooltipContent>
      </Tooltip>
    </div>

    <template v-if="props.tools">
      <span class="mx-1 h-6 w-px bg-skema-border" aria-hidden="true" />
      <div role="toolbar" aria-label="Scene tools" class="flex items-center gap-0.5">
        <span v-for="tool in TOOLS" :key="tool.id" :data-tour="tool.id === 'wire' ? 'wire' : null">
          <IconButton
            large
            :label="tool.label"
            :tip="toolLocked(tool.id) ? LOCKED : `${tool.label} (${tool.key})`"
            :active="editor.activeTool === tool.id && !toolLocked(tool.id)"
            :disabled="toolLocked(tool.id)"
            @click="editor.setActiveTool(tool.id)"
          >
            <component :is="tool.icon" />
          </IconButton>
        </span>
        <IconButton
          large
          label="Delete selected"
          :tip="locked ? LOCKED : 'Delete selected (Del)'"
          :disabled="locked || !hasSelection"
          @click="deleteSelected"
        >
          <IconTrash />
        </IconButton>
      </div>
    </template>
  </div>
</template>
