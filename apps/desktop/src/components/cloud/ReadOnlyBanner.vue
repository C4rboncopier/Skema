<script setup lang="ts">
import { IconFork, IconLock } from '@/icons'
import { usePlatform } from '@skema/ui'
import { useProjectFilesStore } from '@/stores/projectFiles'
import { useShareStore } from '@/stores/share'

/** Yellow bar for a shared project opened read-only (Accounts and Cloud v1, section C). */
const platform = usePlatform()
const files = useProjectFilesStore()
const share = useShareStore()
</script>

<template>
  <div
    v-if="files.readOnlyShare"
    role="status"
    data-testid="read-only-banner"
    class="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-status-warn/40 bg-status-warn/10 px-3 text-xs text-skema-text"
  >
    <div class="flex min-w-0 items-center gap-2">
      <IconLock class="size-4 shrink-0" aria-hidden="true" />
      <span class="truncate">
        Shared by <span class="font-semibold">{{ files.readOnlyShare.ownerName }}</span>, read-only
        <span v-if="files.readOnlySaveAttempts > 0" class="font-medium">
          . To keep changes, make your own copy with Remix.
        </span>
      </span>
    </div>
    <button
      type="button"
      data-testid="remix"
      class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-brand px-3 font-medium text-on-ink transition-colors hover:bg-brand/90"
      @click="void share.remix(platform)"
    >
      <IconFork class="size-4" />
      Remix
    </button>
  </div>
</template>
