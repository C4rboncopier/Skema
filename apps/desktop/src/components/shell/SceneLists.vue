<script setup lang="ts">
import { computed } from 'vue'
import {
  IconModel,
  IconBoard,
  IconEye,
  IconEyeOff,
  IconGauge,
  IconRoom,
  IconLamp,
  IconLock,
  IconPlug,
  IconSliders,
  IconToggleOff,
  IconTrash,
  IconUnlock,
} from '@/icons'
import type { PartInstance, SceneModel } from '@skema/project-format'
import { selectModeFromModifiers } from '@skema/scene'
import { getCatalogPart } from '@/services/partsCatalog'
import { sceneryModels } from '@/services/worldService'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'
import type { PartGroupKey } from '@/types/parts'

const projectStore = useProjectStore()
const editorStore = useEditorStore()
const simStore = useSimulationStore()

const parts = computed(() => projectStore.project.parts)
// Files of moving objects are listed in the World panel instead.
const models = computed(() => sceneryModels(projectStore.project))

function iconForPart(part: PartInstance) {
  const group: PartGroupKey = getCatalogPart(part.partId)?.group ?? 'other'
  switch (group) {
    case 'boards':
      return IconBoard
    case 'sensors':
      return IconGauge
    case 'output':
      return IconLamp
    case 'input':
      return IconToggleOff
    case 'power':
      return IconPlug
    default:
      return IconModel
  }
}

function onPartRowClick(id: string, event: MouseEvent) {
  const mode = selectModeFromModifiers(event)
  if (mode === 'replace') editorStore.selectPart(id)
  else editorStore.updatePartSelection([id], mode)
}

function focusPart(part: PartInstance) {
  editorStore.selectPart(part.id)
  editorStore.requestCameraFocus([...part.transform.position])
}

function focusModel(model: SceneModel) {
  editorStore.selectModel(model.id)
  editorStore.requestCameraFocus([...model.transform.position])
}

function toggleModelLock(model: SceneModel) {
  if (simStore.isEditingLocked) return
  projectStore.run('update_model', { id: model.id, locked: !model.locked })
}

function toggleModelVisible(model: SceneModel) {
  projectStore.run('update_model', { id: model.id, visible: !model.visible })
}

function deleteModel(model: SceneModel) {
  if (simStore.isEditingLocked) return
  projectStore.run('remove_model', { id: model.id })
  if (editorStore.selectedModelId === model.id) {
    editorStore.selectModel(null)
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- Imported 3D Models section (World and Custom Parts v1 C) -->
    <section v-if="models.length > 0" class="space-y-1.5" aria-label="Imported models">
      <div class="flex items-center justify-between">
        <h3 class="text-[13.5px] font-semibold text-skema-text">Models</h3>
        <span class="text-xs text-skema-muted">{{ models.length }}</span>
      </div>

      <ul class="-mx-2 space-y-0.5" role="listbox" aria-label="Models">
        <li v-for="model in models" :key="model.id">
          <div
            role="option"
            :aria-selected="editorStore.selectedModelId === model.id"
            :class="[
              'group flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13.5px] transition-colors',
              editorStore.selectedModelId === model.id
                ? 'bg-brand-subtle font-medium text-brand'
                : 'text-skema-text hover:bg-skema-subtle',
              !model.visible && 'opacity-50',
            ]"
            @click="editorStore.selectModel(model.id)"
            @dblclick="focusModel(model)"
            @contextmenu.prevent="!simStore.isEditingLocked && editorStore.openModelSetup(model.id)"
          >
            <IconRoom v-if="model.role === 'room'" class="size-4 shrink-0 opacity-80" />
            <IconModel v-else class="size-4 shrink-0 opacity-80" />
            <span class="min-w-0 flex-1 truncate">{{ model.name }}</span>

            <button
              type="button"
              title="Set up model…"
              :disabled="simStore.isEditingLocked"
              :aria-label="`Set up ${model.name}`"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-panel hover:text-skema-text disabled:opacity-40"
              @click.stop="editorStore.openModelSetup(model.id)"
            >
              <IconSliders class="size-3.5" />
            </button>

            <button
              type="button"
              :title="model.locked ? 'Unlock model' : 'Lock model'"
              :disabled="simStore.isEditingLocked"
              :aria-label="model.locked ? `Unlock ${model.name}` : `Lock ${model.name}`"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-panel hover:text-skema-text disabled:opacity-40"
              @click.stop="toggleModelLock(model)"
            >
              <IconLock v-if="model.locked" class="size-3.5 text-brand" />
              <IconUnlock v-else class="size-3.5" />
            </button>

            <button
              type="button"
              :aria-label="model.visible ? `Hide ${model.name}` : `Show ${model.name}`"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-panel hover:text-skema-text"
              @click.stop="toggleModelVisible(model)"
            >
              <IconEyeOff v-if="!model.visible" class="size-3.5" />
              <IconEye v-else class="size-3.5" />
            </button>

            <button
              type="button"
              :disabled="simStore.isEditingLocked"
              :aria-label="`Delete ${model.name}`"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-status-error/10 hover:text-status-error disabled:opacity-40"
              @click.stop="deleteModel(model)"
            >
              <IconTrash class="size-3.5" />
            </button>
          </div>
        </li>
      </ul>
    </section>

    <!-- Placed parts -->
    <section class="space-y-1.5" aria-label="Placed parts section">
      <div class="flex items-center justify-between">
        <h3 class="text-[13.5px] font-semibold text-skema-text">Parts</h3>
        <span class="text-xs text-skema-muted">{{ parts.length }}</span>
      </div>

      <ul v-if="parts.length > 0" class="space-y-0.5" role="listbox" aria-label="Placed parts">
        <li v-for="part in parts" :key="part.id">
          <div
            role="option"
            :aria-selected="editorStore.isPartSelected(part.id)"
            :class="[
              'group flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13.5px] transition-colors',
              editorStore.isPartSelected(part.id)
                ? 'bg-brand-subtle font-medium text-brand'
                : 'text-skema-text hover:bg-skema-subtle',
              editorStore.isPartHidden(part.id) && 'opacity-50',
            ]"
            @click="onPartRowClick(part.id, $event)"
            @dblclick="focusPart(part)"
          >
            <component :is="iconForPart(part)" class="size-4 shrink-0 opacity-80" />
            <span class="min-w-0 flex-1 truncate">{{ part.name }}</span>
            <button
              type="button"
              :aria-label="
                editorStore.isPartHidden(part.id) ? `Show ${part.name}` : `Hide ${part.name}`
              "
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-panel hover:text-skema-text"
              @click.stop="editorStore.togglePartVisibility(part.id)"
            >
              <IconEyeOff v-if="editorStore.isPartHidden(part.id)" class="size-4" />
              <IconEye v-else class="size-4" />
            </button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
