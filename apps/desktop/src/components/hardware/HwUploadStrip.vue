<script setup lang="ts">
import { computed, ref } from 'vue'
import { IconSuccess, IconError, IconCopy, IconDownload, IconClose } from '@/icons'
import { usePlatform } from '@skema/ui'
import SkemaLoader from '@/components/brand/SkemaLoader.vue'
import { useCompilerStore } from '@/stores/compiler'
import { useEditorStore } from '@/stores/editor'
import { useHardwareStore } from '@/stores/hardware'

/** Progress strip at the bottom of the Code panel (Real Boards USB v1, section B2/B4). */
const platform = usePlatform()
const hw = useHardwareStore()
const compilerStore = useCompilerStore()
const editorStore = useEditorStore()

const showDetails = ref(false)
const copied = ref(false)

const u = computed(() => hw.upload)
const busy = computed(() => u.value?.phase === 'compiling' || u.value?.phase === 'uploading')

const label = computed(() => {
  const s = u.value
  if (!s) return ''
  if (s.phase === 'compiling') return 'Compiling for real hardware…'
  if (s.phase === 'uploading')
    return `Uploading…${s.percent === null ? '' : ` ${Math.round(s.percent)}%`}`
  if (s.phase === 'done') return `Done: uploaded to ${s.boardLabel} on ${s.port}`
  return s.errorTitle ?? 'The upload failed.'
})

const downloadingCore = computed(
  () => u.value?.coreId !== null && compilerStore.activeCoreActionId === u.value?.coreId,
)

async function copyCommand() {
  if (!u.value?.copyCommand) return
  await navigator.clipboard?.writeText(u.value.copyCommand)
  copied.value = true
}

function openSerial() {
  const s = u.value
  if (!s) return
  void hw.showRealSerial(s.port, s.boardId)
  editorStore.selectPart(s.boardId)
  editorStore.openPartTab('serial')
}

async function downloadCore() {
  const id = u.value?.coreId
  if (!id) return
  const ok = await compilerStore.installCore(platform, id as never)
  if (ok) {
    compilerStore.pendingCorePrompt = null
    if (u.value) await hw.uploadBoard(u.value.boardId, u.value.port)
  }
}

function retry() {
  if (u.value) void hw.uploadBoard(u.value.boardId, u.value.port)
}
</script>

<template>
  <div
    v-if="u"
    data-testid="hw-upload-strip"
    role="status"
    :class="[
      'shrink-0 border-t px-3 py-1.5 text-xs',
      u.phase === 'done'
        ? 'border-status-run/40 bg-status-run-subtle text-status-run'
        : u.phase === 'error'
          ? 'border-status-error/40 bg-status-error/10 text-status-error'
          : 'border-skema-border bg-skema-subtle/60 text-skema-text',
    ]"
  >
    <div class="flex items-center gap-2">
      <SkemaLoader v-if="busy" :size="16" label="Uploading" />
      <IconSuccess v-else-if="u.phase === 'done'" class="size-4 shrink-0" />
      <IconError v-else class="size-4 shrink-0" />
      <span class="min-w-0 flex-1 truncate font-medium" :title="label">{{ label }}</span>

      <button
        v-if="u.phase === 'done'"
        type="button"
        class="rounded px-2 py-0.5 font-medium underline"
        @click="openSerial"
      >
        Open Serial Monitor
      </button>
      <template v-if="u.phase === 'error'">
        <button
          v-if="u.coreId"
          type="button"
          class="inline-flex items-center gap-1 rounded bg-brand px-2 py-0.5 font-medium text-on-ink disabled:opacity-60"
          :disabled="downloadingCore"
          data-testid="hw-upload-download-core"
          @click="void downloadCore()"
        >
          <IconDownload class="size-3.5" />
          {{ downloadingCore ? 'Downloading…' : 'Download' }}
        </button>
        <button
          v-if="u.copyCommand"
          type="button"
          class="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium underline"
          @click="void copyCommand()"
        >
          <IconCopy class="size-3.5" />
          {{ copied ? 'Copied' : 'Copy command' }}
        </button>
        <button
          v-if="u.log"
          type="button"
          class="rounded px-2 py-0.5 font-medium underline"
          @click="showDetails = !showDetails"
        >
          {{ showDetails ? 'Hide details' : 'Show details' }}
        </button>
        <button type="button" class="rounded px-2 py-0.5 font-medium underline" @click="retry">
          Try again
        </button>
      </template>
      <button
        v-if="!busy"
        type="button"
        aria-label="Dismiss upload message"
        class="inline-flex size-5 items-center justify-center rounded-full hover:bg-skema-text/5"
        @click="hw.dismissUpload()"
      >
        <IconClose class="size-3.5" />
      </button>
    </div>

    <div
      v-if="busy"
      class="mt-1 h-1 w-full overflow-hidden rounded-full bg-skema-border"
      aria-hidden="true"
    >
      <div
        class="h-full rounded-full bg-brand transition-all duration-150"
        :style="{ width: `${u.percent ?? (u.phase === 'compiling' ? 15 : 50)}%` }"
      />
    </div>

    <ul
      v-if="u.phase === 'error' && u.diagnostics.length > 0"
      class="mt-1 max-h-24 space-y-0.5 overflow-y-auto font-mono"
    >
      <li v-for="(d, i) in u.diagnostics.slice(0, 20)" :key="i">
        <button
          type="button"
          class="text-left hover:underline"
          :data-testid="`hw-diagnostic-${i}`"
          @click="hw.revealDiagnostic(d)"
        >
          Ln {{ d.line }}: {{ d.message }}
        </button>
      </li>
    </ul>
    <pre
      v-if="showDetails && u.log"
      class="mt-1 max-h-32 overflow-auto rounded bg-skema-panel/70 p-1.5 font-mono text-xs whitespace-pre-wrap text-skema-text select-text"
      >{{ u.log }}</pre>
  </div>
</template>
