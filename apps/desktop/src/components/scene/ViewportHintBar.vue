<script setup lang="ts">
import { hintForTool } from '@/components/scene/viewportHints'
import { useEditorStore } from '@/stores/editor'

const editorStore = useEditorStore()
</script>

<template>
  <Transition
    enter-active-class="transition duration-150 ease-out"
    enter-from-class="opacity-0 translate-y-1"
    leave-active-class="transition duration-200 ease-in"
    leave-to-class="opacity-0 translate-y-1"
  >
    <div
      v-if="!editorStore.cameraHintDismissed"
      class="pointer-events-none rounded-full bg-skema-inverse/90 px-3.5 py-1.5 text-xs font-medium text-on-ink shadow-sm select-none"
    >
      {{ hintForTool(editorStore.activeTool) }}. F to focus
    </div>
  </Transition>
</template>
