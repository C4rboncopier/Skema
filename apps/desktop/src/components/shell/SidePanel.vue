<script setup lang="ts">
import { onBeforeUnmount, provide } from 'vue'
import { usePlatform } from '@skema/ui'
import AssistantPanel from '@/components/assistant/AssistantPanel.vue'
import ResizeHandle from '@/components/layout/ResizeHandle.vue'
import NetworkPanel from '@/components/network/NetworkPanel.vue'
import { piTerminalKey } from '@/components/shell/piTerminals'
import SelectionPanel from '@/components/shell/SelectionPanel.vue'
import { createPiTerminalHost } from '@/components/terminal/piTerminalHost'
import WorldPanel from '@/components/world/WorldPanel.vue'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'

/** The one panel on the right. It follows the selection, or shows the room, network or AI. */
const editor = useEditorStore()

// Lives here, not in the part panel, so terminals keep running when something else is selected.
const terminals = createPiTerminalHost({
  projectStore: useProjectStore(),
  simStore: useSimulationStore(),
  platform: usePlatform(),
})
provide(piTerminalKey, terminals)
onBeforeUnmount(() => terminals.dispose())
</script>

<template>
  <div
    v-show="!editor.sideCollapsed && !editor.fullscreen"
    class="flex h-full max-w-[46vw] shrink-0"
    data-tour="side"
  >
    <ResizeHandle
      axis="horizontal"
      :direction="-1"
      :get-size="() => editor.sideWidth"
      label="Resize side panel"
      @resize="editor.setSideWidth"
    />
    <aside
      aria-label="Side panel"
      :data-panel="editor.sidePanel"
      class="flex h-full min-w-0 flex-col overflow-hidden bg-skema-panel select-none"
      :style="{ width: `${editor.sideWidth}px` }"
    >
      <AssistantPanel v-if="editor.sidePanel === 'assistant'" />
      <WorldPanel v-else-if="editor.sidePanel === 'room'" />
      <NetworkPanel v-else-if="editor.sidePanel === 'network'" />
      <SelectionPanel v-else />
    </aside>
  </div>
</template>
