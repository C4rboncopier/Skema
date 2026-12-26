<script setup lang="ts">
import { useProjectFilesStore } from '@/stores/projectFiles'
import SkemaLoader from './SkemaLoader.vue'

const files = useProjectFilesStore()
</script>

<template>
  <div
    v-if="files.loadingStep"
    role="status"
    class="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-skema-viewport/85"
  >
    <SkemaLoader :size="64" label="Opening project" />
    <p class="text-xs text-skema-muted">{{ files.loadingStep }}</p>
  </div>
</template>
