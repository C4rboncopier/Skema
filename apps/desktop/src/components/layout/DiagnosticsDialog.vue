<script setup lang="ts">
import { ref, watch } from 'vue'
import { IconWarning, IconSuccess, IconRefresh } from '@/icons'
import { usePlatform } from '@skema/ui'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { collectDiagnostics } from '@/services/diagnosticsService'
import { useEditorStore } from '@/stores/editor'
import type { DiagnosticsSnapshot } from '@/types/diagnostics'

const platform = usePlatform()
const editorStore = useEditorStore()

const loading = ref(false)
const snapshot = ref<DiagnosticsSnapshot | null>(null)

async function refresh() {
  loading.value = true
  try {
    snapshot.value = await collectDiagnostics(platform)
  } finally {
    loading.value = false
  }
}

watch(
  () => editorStore.diagnosticsOpen,
  (open) => {
    if (open && !snapshot.value) {
      void refresh()
    }
  },
)
</script>

<template>
  <Dialog :open="editorStore.diagnosticsOpen" @update:open="editorStore.setDiagnosticsOpen">
    <DialogContent class="sm:max-w-md bg-skema-panel border-skema-border">
      <DialogHeader>
        <DialogTitle class="text-[15px] font-semibold text-skema-text">
          Webview Diagnostics
        </DialogTitle>
        <DialogDescription class="text-xs text-skema-muted">
          Runtime capability checks for WebGL 2, Web Workers, Rapier WASM, and shared memory.
        </DialogDescription>
      </DialogHeader>

      <div v-if="loading && !snapshot" class="py-6 text-center text-xs text-skema-muted">
        Running checks...
      </div>

      <div v-else-if="snapshot" class="space-y-3">
        <div class="flex items-center justify-between rounded-md bg-skema-subtle px-3 py-2 text-xs">
          <span class="text-skema-muted">Runtime</span>
          <span class="font-mono text-skema-text">
            Skema v{{ snapshot.appVersion }}, {{ snapshot.platformKind }}
          </span>
        </div>

        <ul class="divide-y divide-skema-border rounded-md border border-skema-border">
          <li
            v-for="check in snapshot.checks"
            :key="check.name"
            class="flex items-start gap-2.5 px-3 py-2.5 text-xs"
          >
            <IconSuccess v-if="check.ok" class="mt-0.5 size-4 shrink-0 text-status-run" />
            <IconWarning v-else class="mt-0.5 size-4 shrink-0 text-status-warn" />
            <div class="min-w-0 flex-1">
              <div class="font-medium text-skema-text">{{ check.name }}</div>
              <div class="break-words font-mono text-xs text-skema-muted">
                {{ check.detail }}
              </div>
            </div>
          </li>
        </ul>
      </div>

      <DialogFooter>
        <Button variant="outline" size="sm" :disabled="loading" @click="refresh">
          <IconRefresh :class="['mr-1.5 size-4', loading && 'animate-spin']" />
          Re-run checks
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
