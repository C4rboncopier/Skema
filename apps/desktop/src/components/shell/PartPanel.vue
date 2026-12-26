<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { IconCopy, IconFoldRight, IconMore, IconTarget, IconTrash, IconWarning } from '@/icons'
import type { PartInstance } from '@skema/project-format'
import CameraPanel from '@/components/camera/CameraPanel.vue'
import SerialMonitorPanel from '@/components/code/SerialMonitorPanel.vue'
import HelpLink from '@/components/common/HelpLink.vue'
import PartInspector from '@/components/inspector/PartInspector.vue'
import BoardCode from '@/components/shell/BoardCode.vue'
import PillTabs from '@/components/shell/PillTabs.vue'
import PinStrip from '@/components/shell/PinStrip.vue'
import { piTerminalKey } from '@/components/shell/piTerminals'
import PiTerminalPanel from '@/components/terminal/PiTerminalPanel.vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { isArduinoBoardPartId } from '@/services/compilerService'
import { createDuplicatePartPayload } from '@/services/partPlacement'
import { getCatalogPart } from '@/services/partsCatalog'
import { isPiPartId } from '@/services/piFiles'
import { useCameraStore } from '@/stores/camera'
import { useCompilerStore } from '@/stores/compiler'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'
import type { PartTab } from '@/types/layout'

/** Everything about the selected part: name, pins, code, serial, settings. */
const props = defineProps<{ part: PartInstance }>()

const project = useProjectStore()
const editor = useEditorStore()
const sim = useSimulationStore()
const compiler = useCompilerStore()
const cameras = useCameraStore()
const terminals = inject(piTerminalKey, null)

const catalog = computed(() => getCatalogPart(props.part.partId))
const isPi = computed(() => isPiPartId(props.part.partId))
const isBoard = computed(() => isPi.value || isArduinoBoardPartId(props.part.partId))
const isCamera = computed(() => cameras.cameras.some((c) => c.id === props.part.id))

const tabs = computed<{ id: PartTab; label: string }[]>(() => [
  ...(isBoard.value
    ? [
        { id: 'code' as const, label: 'Code' },
        { id: 'serial' as const, label: 'Serial' },
      ]
    : []),
  ...(isPi.value ? [{ id: 'terminal' as const, label: 'Terminal' }] : []),
  ...(isCamera.value || (isBoard.value && cameras.cameras.length > 0)
    ? [{ id: 'camera' as const, label: 'Camera' }]
    : []),
  { id: 'about', label: 'Settings' },
])
/** A part without the chosen tab shows its first one; the choice is kept for the next board. */
const tab = computed(() =>
  tabs.value.some((t) => t.id === editor.partTab)
    ? editor.partTab
    : isBoard.value
      ? 'code'
      : 'about',
)

// The code, serial and plot of the app follow the board that is selected.
watch(
  () => props.part.id,
  (id) => {
    if (isBoard.value) compiler.selectBoard(id)
  },
  { immediate: true },
)

const name = ref(props.part.name)
watch(
  () => [props.part.id, props.part.name],
  () => (name.value = props.part.name),
)
const sameName = computed(() => {
  const wanted = name.value.trim().toLowerCase()
  return (
    wanted !== '' &&
    project.project.parts.some(
      (p) => p.id !== props.part.id && p.name.trim().toLowerCase() === wanted,
    )
  )
})
function saveName() {
  const next = name.value.trim()
  if (next && next !== props.part.name && !sim.isEditingLocked) {
    project.run('rename_part', { id: props.part.id, name: next })
  }
  name.value = props.part.name
}
function resetName(event: Event) {
  name.value = props.part.name
  ;(event.target as HTMLInputElement).blur()
}

function duplicate() {
  const payload = createDuplicatePartPayload({
    source: props.part,
    existingParts: project.project.parts,
  })
  project.run('duplicate_part', payload)
  editor.selectPart(payload.newId)
}
function remove() {
  project.run('remove_part', { id: props.part.id })
  editor.selectPart(null)
}
/** A Pi's shell, kept by the side panel while another part is selected. */
const terminalSession = computed(() => terminals?.session(props.part.id) ?? null)
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <header class="flex shrink-0 items-start gap-3 px-4 pt-4 pb-3">
      <div
        class="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-skema-subtle p-1.5"
      >
        <img
          v-if="catalog?.thumbnailUrl"
          :src="catalog.thumbnailUrl"
          alt=""
          draggable="false"
          class="max-h-full max-w-full object-contain"
        />
      </div>
      <div class="min-w-0 flex-1">
        <input
          v-model="name"
          type="text"
          maxlength="100"
          aria-label="Part name"
          :disabled="sim.isEditingLocked"
          class="-ml-2 h-8 w-[calc(100%+8px)] rounded-full border border-transparent bg-transparent px-2 text-[19px] leading-6 font-bold text-ellipsis text-skema-text transition-colors outline-none hover:enabled:bg-skema-subtle focus:border-ring"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
          @keydown.esc.prevent="resetName"
          @blur="saveName"
        />
        <p class="flex items-center gap-2 text-xs text-skema-muted">
          <span class="truncate">{{ catalog?.displayName ?? part.partId }}</span>
          <span v-if="sim.isLive" class="shrink-0 font-semibold text-status-run">
            {{ sim.isPaused ? 'Paused' : 'Running' }}
          </span>
          <HelpLink v-if="catalog" :to="{ part: catalog.id }" :about="catalog.displayName" />
        </p>
      </div>
      <div class="-mr-1.5 flex shrink-0">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              aria-label="Part actions"
              class="inline-flex size-8 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
            >
              <IconMore class="size-[17px]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-52">
            <DropdownMenuItem @select="editor.requestCameraFocus([...part.transform.position])">
              <IconTarget class="size-[17px] text-skema-muted" /> Look at it
              <DropdownMenuShortcut>F</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem :disabled="sim.isEditingLocked" @select="duplicate">
              <IconCopy class="size-[17px] text-skema-muted" /> Duplicate
              <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              :disabled="sim.isEditingLocked"
              @select="remove"
            >
              <IconTrash class="size-[17px]" /> Delete
              <DropdownMenuShortcut>Del</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          type="button"
          aria-label="Hide side panel"
          title="Hide side panel"
          class="inline-flex size-8 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
          @click="editor.setSideCollapsed(true)"
        >
          <IconFoldRight class="size-[17px]" />
        </button>
      </div>
    </header>
    <p
      v-if="sameName"
      role="status"
      class="mx-4 mb-3 flex items-center gap-1.5 text-xs font-medium text-status-warn"
    >
      <IconWarning class="size-4 shrink-0" />
      Another part is called {{ name.trim() }}
    </p>

    <PinStrip v-if="isBoard" :part="part" />
    <PillTabs
      v-if="tabs.length > 1"
      :tabs="tabs"
      :model-value="tab"
      label="Part sections"
      @update:model-value="editor.openPartTab($event)"
    />

    <div class="min-h-0 flex-1 overflow-y-auto border-t border-skema-border">
      <BoardCode v-if="tab === 'code'" :key="part.id" :board="part" />
      <SerialMonitorPanel v-else-if="tab === 'serial'" :board-id="part.id" />
      <PiTerminalPanel
        v-else-if="tab === 'terminal' && terminalSession"
        :key="part.id"
        :session="terminalSession"
        :board-name="part.name"
      />
      <CameraPanel v-else-if="tab === 'camera'" />
      <PartInspector v-else :key="part.id" :part="part" />
    </div>
  </div>
</template>
