<script setup lang="ts">
import { computed } from 'vue'
import { IconCloud, IconCloudAlert, IconCloudOk, IconCloudOff, IconSpinner } from '@/icons'
import { usePlatform } from '@skema/ui'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useCloudSyncStore } from '@/stores/cloudSync'

/** Cloud state next to "Saved" (Accounts and Cloud v1, section B). */
const platform = usePlatform()
const cloud = useCloudSyncStore()

const label = computed(() => {
  switch (cloud.syncState) {
    case 'synced':
      return 'Synced'
    case 'syncing':
      return 'Syncing…'
    case 'offline':
      return 'Offline, will sync later'
    case 'error':
      return 'Sync error'
    case 'local-only':
      return 'Only on this PC'
    default:
      return null
  }
})

function onClick() {
  if (cloud.syncState === 'error' || cloud.syncState === 'offline') {
    void cloud.syncNow(platform)
  } else if (cloud.syncState === 'local-only' || cloud.syncState === 'synced') {
    cloud.projectSettingsOpen = true
  }
}
</script>

<template>
  <template v-if="label">
    <Tooltip>
      <TooltipTrigger as-child>
        <button
          type="button"
          data-testid="cloud-sync-status"
          :class="[
            'inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs transition-colors hover:bg-skema-subtle',
            cloud.syncState === 'error' ? 'text-status-error' : 'text-skema-muted',
          ]"
          @click="onClick"
        >
          <IconSpinner v-if="cloud.syncState === 'syncing'" class="size-3.5 animate-spin" />
          <IconCloudOk v-else-if="cloud.syncState === 'synced'" class="size-3.5" />
          <IconCloudOff v-else-if="cloud.syncState === 'offline'" class="size-3.5" />
          <IconCloudAlert v-else-if="cloud.syncState === 'error'" class="size-3.5" />
          <IconCloud v-else class="size-3.5" />
          <span>{{ label }}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <template v-if="cloud.syncState === 'error'">
          {{ cloud.syncError || 'Could not sync' }}. Click to try again.
        </template>
        <template v-else-if="cloud.syncState === 'offline'">Click to try again now</template>
        <template v-else>Saved to the cloud. Click for project settings.</template>
      </TooltipContent>
    </Tooltip>
  </template>
</template>
