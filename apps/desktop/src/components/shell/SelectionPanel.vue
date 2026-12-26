<script setup lang="ts">
import { computed } from 'vue'
import ModelInspector from '@/components/inspector/ModelInspector.vue'
import MultiSelectInspector from '@/components/inspector/MultiSelectInspector.vue'
import PlacingInspector from '@/components/inspector/PlacingInspector.vue'
import WireInspector from '@/components/inspector/WireInspector.vue'
import PanelHead from '@/components/shell/PanelHead.vue'
import PartPanel from '@/components/shell/PartPanel.vue'
import ProjectOverview from '@/components/shell/ProjectOverview.vue'
import { getCatalogPart } from '@/services/partsCatalog'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'

/** The side panel for whatever is picked in the scene, or the whole project when nothing is. */
const project = useProjectStore()
const editor = useEditorStore()
const sim = useSimulationStore()

const placing = computed(() =>
  editor.placing ? (getCatalogPart(editor.placing.partId) ?? null) : null,
)
const parts = computed(() => {
  const ids = new Set(editor.selectedPartIds)
  return project.project.parts.filter((p) => ids.has(p.id))
})
const part = computed(
  () => project.project.parts.find((p) => p.id === editor.selectedPartId) ?? null,
)
const wire = computed(
  () => project.project.wires.find((w) => w.id === editor.selectedWireId) ?? null,
)
const model = computed(
  () => project.project.scene.models?.find((m) => m.id === editor.selectedModelId) ?? null,
)
</script>

<template>
  <PartPanel v-if="part && parts.length === 1 && !placing && !wire && !model" :part="part" />
  <ProjectOverview v-else-if="!placing && !wire && !model && parts.length === 0" />
  <div v-else class="flex h-full min-h-0 flex-col">
    <PanelHead
      :title="
        placing
          ? 'Place a part'
          : wire
            ? 'Wire'
            : model
              ? '3D model'
              : `${parts.length} parts selected`
      "
    />
    <div class="min-h-0 flex-1 overflow-y-auto border-t border-skema-border">
      <PlacingInspector v-if="placing" :part="placing" />
      <WireInspector v-else-if="wire" :wire="wire" :locked="sim.isEditingLocked" />
      <ModelInspector v-else-if="model" :model="model" />
      <MultiSelectInspector v-else :parts="parts" />
    </div>
  </div>
</template>
