<script setup lang="ts">
import { computed } from 'vue'
import { IconClose, IconError, IconGlobe } from '@/icons'
import { useCompilerStore } from '@/stores/compiler'
import { useEditorStore } from '@/stores/editor'
import { useGraphicsStore } from '@/stores/graphics'
import { useRealNetStore } from '@/stores/realNet'
import { useSimulationStore } from '@/stores/simulation'

/** Things the person should know now: why a run failed, that the real internet is on, slower graphics. */
const compiler = useCompilerStore()
const sim = useSimulationStore()
const graphics = useGraphicsStore()
const realNet = useRealNetStore()
const editor = useEditorStore()

const error = computed(() => compiler.uploadError ?? sim.lastError)
function dismiss() {
  compiler.uploadError = null
  sim.lastError = null
}
const box =
  'pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-skema-border bg-skema-panel py-1.5 pr-2 pl-3 text-[13px] shadow-float'
</script>

<template>
  <div class="flex max-w-full flex-col items-center gap-2">
    <div v-if="error" role="alert" :class="[box, 'rounded-xl']" data-testid="run-error">
      <IconError class="size-[17px] shrink-0 text-status-error" />
      <span class="min-w-0 text-skema-text">{{ error }}</span>
      <button
        type="button"
        aria-label="Dismiss"
        class="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-skema-muted hover:bg-skema-subtle hover:text-skema-text"
        @click="dismiss"
      >
        <IconClose class="size-4" />
      </button>
    </div>
    <button
      v-if="realNet.chipVisible"
      type="button"
      :class="[box, 'pr-3 transition-colors hover:bg-skema-subtle']"
      data-testid="real-network-chip"
      @click="editor.openSide('network')"
    >
      <IconGlobe class="size-[17px] text-status-warn" />
      <span>Boards can reach the real internet</span>
      <span class="text-skema-muted tabular-nums">{{ realNet.realCallCount }} calls</span>
    </button>
    <div v-if="graphics.noteText" role="status" :class="box" data-testid="graphics-auto-note">
      <span>{{ graphics.noteText }}</span>
      <button
        type="button"
        class="h-6 rounded-full px-2 font-semibold hover:bg-skema-subtle"
        @click="graphics.undoAutoStep()"
      >
        Undo
      </button>
    </div>
  </div>
</template>
