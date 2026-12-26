<script setup lang="ts">
import { computed } from 'vue'
import {
  IconCheck,
  IconDown,
  IconCloud,
  IconCloudUp,
  IconCopy,
  IconDownload,
  IconGlobe,
  IconLink,
  IconLock,
  IconPencil,
  IconMarket,
  IconTrash,
} from '@/icons'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PART_VISIBILITY_OPTIONS, type PartVisibility } from '@/services/cloud/cloudPartsService'
import type { CatalogPartItem } from '@/types/parts'

export type CustomPartAction = 'edit' | 'duplicate' | 'export' | 'publish' | 'delete'

const props = defineProps<{
  part: CatalogPartItem
  dragging?: boolean
  disabled?: boolean
  /** Custom parts only (step 4.9): cloud visibility, upload progress 0..1. */
  visibility?: PartVisibility | null
  uploadProgress?: number | null
  /** Edited since its upload (ADR-040): "Changed" badge and "Upload new version". */
  changed?: boolean
  /** The marketplace is on: offer "Share with the community…". */
  canPublish?: boolean
}>()

const emit = defineEmits<{
  dragStart: [partId: string, event: PointerEvent]
  quickPlace: [partId: string]
  customAction: [action: CustomPartAction, partId: string]
  setVisibility: [partId: string, visibility: PartVisibility]
  uploadNewVersion: [partId: string]
}>()

const visibilityLabel = computed(
  () => PART_VISIBILITY_OPTIONS.find((o) => o.value === props.visibility)?.label ?? 'Only me',
)

function onPointerDown(event: PointerEvent) {
  if (props.disabled || event.button !== 0) return
  emit('dragStart', props.part.id, event)
}

function onQuickPlace() {
  if (props.disabled) return
  emit('quickPlace', props.part.id)
}
</script>

<template>
  <ContextMenu :modal="false" :disabled="!part.custom">
    <ContextMenuTrigger as-child>
      <article
        role="button"
        :tabindex="disabled ? -1 : 0"
        :aria-disabled="disabled"
        :aria-label="`Place ${part.displayName}`"
        :class="[
          'group relative flex flex-col rounded-lg p-1.5 transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-ring',
          disabled
            ? 'cursor-not-allowed opacity-50'
            : dragging
              ? 'cursor-grabbing bg-skema-subtle'
              : 'cursor-grab hover:bg-skema-subtle active:cursor-grabbing',
        ]"
        :title="disabled ? 'Stop the simulation to edit' : part.name"
        @pointerdown.prevent="onPointerDown"
        @dblclick="onQuickPlace"
        @keydown.enter="onQuickPlace"
      >
        <div class="relative flex h-16 w-full items-center justify-center">
          <img
            v-if="part.thumbnailUrl"
            :src="part.thumbnailUrl"
            :alt="part.displayName"
            loading="lazy"
            draggable="false"
            class="max-h-full max-w-full object-contain"
          />
          <span v-else class="tabular-nums text-xs text-skema-muted">{{ part.id }}</span>
          <span
            v-if="part.custom?.badge"
            :class="[
              'absolute top-1 left-1 rounded px-1 py-px text-xs leading-tight font-semibold',
              part.custom.badge.startsWith('AI')
                ? 'bg-status-warn/90 text-on-ink'
                : 'bg-skema-inverse/80 text-on-ink',
            ]"
          >
            {{ part.custom.badge }}
          </span>
        </div>

        <div class="mt-1 line-clamp-2 min-h-[34px] text-center text-xs leading-[17px]">
          {{ part.displayName }}
        </div>

        <!-- Cloud visibility (Accounts and Cloud v1, section D) -->
        <div
          v-if="part.custom && visibility"
          class="mt-1"
          @pointerdown.stop
          @dblclick.stop
          @keydown.enter.stop
        >
          <div
            v-if="uploadProgress !== null && uploadProgress !== undefined"
            class="h-5.5 px-0.5 pt-1"
            role="progressbar"
            :aria-valuenow="Math.round(uploadProgress * 100)"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="`Uploading ${part.displayName}`"
          >
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-skema-subtle">
              <div
                class="h-full rounded-full bg-brand transition-all duration-150"
                :style="{ width: `${Math.max(4, uploadProgress * 100)}%` }"
              />
            </div>
          </div>
          <div v-else class="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <button
                  type="button"
                  data-testid="part-visibility"
                  :title="visibilityLabel"
                  :aria-label="`Visibility of ${part.displayName}: ${visibilityLabel}${changed ? ', changed since upload' : ''}`"
                  class="flex h-5.5 min-w-0 flex-1 items-center justify-center gap-1 rounded px-1 text-xs text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
                >
                  <IconLock v-if="visibility === 'only-me'" class="size-3.5 shrink-0" />
                  <IconCloud v-else-if="visibility === 'private'" class="size-3.5 shrink-0" />
                  <IconLink v-else-if="visibility === 'unlisted'" class="size-3.5 shrink-0" />
                  <IconGlobe v-else class="size-3.5 shrink-0" />
                  <!-- Narrow card: with the badge, the label lives in the tooltip and aria-label. -->
                  <span v-if="!changed" class="truncate">{{ visibilityLabel }}</span>
                  <IconDown class="size-2.5 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" class="w-56">
                <template v-if="changed">
                  <DropdownMenuItem
                    data-testid="part-upload-new-version"
                    @select="emit('uploadNewVersion', part.id)"
                  >
                    <IconCloudUp class="size-4 shrink-0 text-brand" />
                    <span class="flex flex-col">
                      <span class="text-[13px]">Upload new version</span>
                      <span class="text-xs text-skema-muted">Replace the cloud copy</span>
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </template>
                <DropdownMenuItem
                  v-for="option in PART_VISIBILITY_OPTIONS"
                  :key="option.value"
                  @select="emit('setVisibility', part.id, option.value)"
                >
                  <IconCheck
                    :class="[
                      'size-4 shrink-0',
                      option.value === visibility ? 'text-brand' : 'invisible',
                    ]"
                  />
                  <span class="flex flex-col">
                    <span class="text-[13px]">{{ option.label }}</span>
                    <span class="text-xs text-skema-muted">{{ option.hint }}</span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span
              v-if="changed"
              data-testid="part-changed"
              title="Edited since it was uploaded"
              class="shrink-0 rounded bg-status-warn px-1 py-px text-xs leading-tight font-semibold text-on-ink"
            >
              Changed
            </span>
          </div>
        </div>
      </article>
    </ContextMenuTrigger>
    <ContextMenuContent v-if="part.custom">
      <ContextMenuItem @select="emit('customAction', 'edit', part.id)">
        <IconPencil class="size-4 text-skema-muted" /> Edit
      </ContextMenuItem>
      <ContextMenuItem @select="emit('customAction', 'duplicate', part.id)">
        <IconCopy class="size-4 text-skema-muted" /> Duplicate
      </ContextMenuItem>
      <ContextMenuItem @select="emit('customAction', 'export', part.id)">
        <IconDownload class="size-4 text-skema-muted" /> Export .skemapart
      </ContextMenuItem>
      <ContextMenuItem v-if="canPublish" @select="emit('customAction', 'publish', part.id)">
        <IconMarket class="size-4 text-skema-muted" /> Share with the community…
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" @select="emit('customAction', 'delete', part.id)">
        <IconTrash class="size-4" /> Delete
      </ContextMenuItem>
    </ContextMenuContent>
  </ContextMenu>
</template>
