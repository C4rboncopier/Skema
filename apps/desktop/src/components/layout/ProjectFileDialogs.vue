<script setup lang="ts">
import { computed } from 'vue'
import { IconWarning, IconReset } from '@/icons'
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
import { formatRecoveryTimestamp } from '@/services/projectFileService'
import { useProjectFilesStore } from '@/stores/projectFiles'

const platform = usePlatform()
const filesStore = useProjectFilesStore()

const recoveryTimeLabel = computed(() =>
  filesStore.recoveryPrompt ? formatRecoveryTimestamp(filesStore.recoveryPrompt.savedAt) : '',
)

function onUnsavedOpenChange(open: boolean) {
  if (!open) {
    filesStore.resolveUnsavedPrompt('cancel')
  }
}

function onOpenErrorChange(open: boolean) {
  if (!open) {
    filesStore.dismissOpenError()
  }
}

function onMissingRecentChange(open: boolean) {
  if (!open) {
    filesStore.dismissMissingRecent()
  }
}
</script>

<template>
  <!-- 1. Unsaved changes prompt -->
  <Dialog :open="filesStore.unsavedPrompt !== null" @update:open="onUnsavedOpenChange">
    <DialogContent class="sm:max-w-md border-skema-border bg-skema-panel">
      <DialogHeader>
        <DialogTitle class="text-[15px] font-semibold text-skema-text">
          Save changes to {{ filesStore.unsavedPrompt?.projectName }} before closing?
        </DialogTitle>
        <DialogDescription class="text-xs text-skema-muted">
          Your unsaved changes will be lost if you don't save them.
        </DialogDescription>
      </DialogHeader>

      <DialogFooter class="gap-2 sm:justify-end">
        <Button variant="outline" size="sm" @click="filesStore.resolveUnsavedPrompt('cancel')">
          Cancel
        </Button>
        <Button variant="outline" size="sm" @click="filesStore.resolveUnsavedPrompt('dont-save')">
          Don't save
        </Button>
        <Button size="sm" @click="filesStore.resolveUnsavedPrompt('save')">Save</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <!-- 2. Damaged or newer-version .skema error dialog -->
  <Dialog :open="filesStore.openError !== null" @update:open="onOpenErrorChange">
    <DialogContent class="sm:max-w-md border-skema-border bg-skema-panel">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2 text-[15px] font-semibold text-skema-text">
          <IconWarning class="size-4 shrink-0 text-status-error" aria-hidden="true" />
          <span>{{ filesStore.openError?.title }}</span>
        </DialogTitle>
        <DialogDescription class="text-[13px] text-skema-text">
          {{ filesStore.openError?.message }}
        </DialogDescription>
      </DialogHeader>

      <p
        v-if="filesStore.openError?.detail"
        class="rounded-md bg-skema-subtle px-3 py-2 tabular-nums text-xs break-words text-skema-muted"
      >
        {{ filesStore.openError.detail }}
      </p>

      <DialogFooter>
        <Button size="sm" @click="filesStore.dismissOpenError()">OK</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <!-- 3. Missing recent file prompt -->
  <Dialog :open="filesStore.missingRecentPrompt !== null" @update:open="onMissingRecentChange">
    <DialogContent class="sm:max-w-md border-skema-border bg-skema-panel">
      <DialogHeader>
        <DialogTitle class="text-[15px] font-semibold text-skema-text">File not found</DialogTitle>
        <DialogDescription class="text-[13px] text-skema-text">
          "{{ filesStore.missingRecentPrompt?.entry.name }}" could not be found. It may have been
          moved or deleted. Remove it from recent files?
        </DialogDescription>
      </DialogHeader>

      <p
        v-if="filesStore.missingRecentPrompt"
        class="rounded-md bg-skema-subtle px-3 py-2 tabular-nums text-xs break-all text-skema-muted"
      >
        {{ filesStore.missingRecentPrompt.entry.path }}
      </p>

      <DialogFooter class="gap-2 sm:justify-end">
        <Button variant="outline" size="sm" @click="filesStore.dismissMissingRecent()">
          Cancel
        </Button>
        <Button size="sm" @click="void filesStore.confirmRemoveMissingRecent(platform)">
          Remove
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <!-- 4. Crash recovery prompt -->
  <Dialog :open="filesStore.recoveryPrompt !== null">
    <DialogContent
      class="sm:max-w-md border-skema-border bg-skema-panel"
      :show-close-button="false"
      @escape-key-down.prevent
      @pointer-down-outside.prevent
    >
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2 text-[15px] font-semibold text-skema-text">
          <IconReset class="size-4 shrink-0 text-brand" aria-hidden="true" />
          <span>Restore unsaved work</span>
        </DialogTitle>
        <DialogDescription class="text-[13px] text-skema-text">
          Skema closed unexpectedly. Restore your unsaved work from {{ recoveryTimeLabel }}?
        </DialogDescription>
      </DialogHeader>

      <p class="text-xs text-skema-muted">
        Restored work opens as unsaved changes so you can choose where to save it.
      </p>

      <DialogFooter class="gap-2 sm:justify-end">
        <Button variant="outline" size="sm" @click="void filesStore.discardRecovery(platform)">
          Discard
        </Button>
        <Button size="sm" @click="void filesStore.restoreRecovery(platform)">Restore</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
