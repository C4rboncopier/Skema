<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { IconPlus, IconSearch, IconClose } from '@/icons'
import { usePlatform } from '@skema/ui'
import MarketPanel from '@/components/market/MarketPanel.vue'
import PartCard, { type CustomPartAction } from '@/components/parts/PartCard.vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { usePartDrag } from '@/composables/usePartDrag'
import { PART_FILTER_CHIPS, filterAndGroupParts, listCatalogParts } from '@/services/partsCatalog'
import { useAuthStore } from '@/stores/auth'
import { useCloudPartsStore } from '@/stores/cloudParts'
import { useCustomPartsStore } from '@/stores/customParts'
import { useEditorStore } from '@/stores/editor'
import { useMarketStore } from '@/stores/market'
import { usePartBuilderStore } from '@/stores/partBuilder'
import { useSimulationStore } from '@/stores/simulation'
import type { PartFilterChip } from '@/types/parts'

const platform = usePlatform()
const editorStore = useEditorStore()
const customParts = useCustomPartsStore()
const auth = useAuthStore()
const cloudParts = useCloudPartsStore()
const market = useMarketStore()

// Cloud visibility of my custom parts follows the signed-in user (step 4.9).
watch(
  () => auth.status,
  () => void cloudParts.refresh(platform),
  { immediate: true },
)
// Avatar menu "My parts (cloud)" shows the My parts filter.
watch(
  () => cloudParts.focusMyPartsSignal,
  () => {
    activeChip.value = 'mine'
    searchQuery.value = ''
  },
)

function partVisibility(partId: string, isCustom: boolean) {
  if (!isCustom || (auth.status !== 'signed-in' && auth.status !== 'signed-out')) return null
  return cloudParts.visibilityOf(partId)
}
const builder = usePartBuilderStore()
const simStore = useSimulationStore()
const { beginPartDrag } = usePartDrag()

function handleDragStart(partId: string, event: PointerEvent) {
  if (simStore.isEditingLocked) return
  beginPartDrag(partId, event)
}

function handleQuickPlace(partId: string) {
  if (simStore.isEditingLocked) return
  editorStore.requestQuickPlace(partId)
}

const allParts = computed(() => listCatalogParts())
const searchQuery = ref('')
const activeChip = ref<PartFilterChip>('all')
const searchInput = ref<HTMLInputElement | null>(null)

const groupedSections = computed(() =>
  filterAndGroupParts(allParts.value, activeChip.value, searchQuery.value),
)

const PLACES = [
  { id: 'library', label: 'Library' },
  { id: 'community', label: 'Community' },
] as const
const community = computed(() => editorStore.partsTab === 'community' && market.available)
const counts = computed(() => {
  const n: Partial<Record<PartFilterChip, number>> = {}
  for (const p of allParts.value) {
    n[p.group] = (n[p.group] ?? 0) + 1
    if (p.custom) n.mine = (n.mine ?? 0) + 1
  }
  return n
})

const actionError = ref<string | null>(null)

function onNewPart() {
  void builder.open({ kind: 'blank' })
}

async function onCustomAction(action: CustomPartAction, partId: string) {
  actionError.value = null
  if (action === 'edit') {
    actionError.value = await builder.open({ kind: 'edit', partId })
  } else if (action === 'duplicate') {
    if (!(await customParts.duplicate(platform, partId))) actionError.value = customParts.lastError
  } else if (action === 'export') {
    await customParts.exportPart(platform, partId)
    actionError.value = customParts.lastError
  } else if (action === 'publish') {
    market.openPublish(platform, partId)
  } else {
    pendingDelete.value = { id: partId, name: customParts.get(partId)?.pkg.manifest.name ?? partId }
  }
}

const pendingDelete = ref<{ id: string; name: string } | null>(null)

async function confirmDelete() {
  const target = pendingDelete.value
  pendingDelete.value = null
  if (target && !(await customParts.remove(platform, target.id))) {
    actionError.value = customParts.lastError
  }
}

watch(
  () => editorStore.partsSearchFocusTick,
  () => void nextTick(() => searchInput.value?.select()),
)
onMounted(() => searchInput.value?.focus())
</script>

<template>
  <!-- Hidden, not removed, while a part is dragged: the drag starts on one of its tiles. -->
  <section
    aria-label="Parts library"
    data-testid="parts-drawer"
    :class="[
      'pointer-events-auto flex max-h-full w-[468px] max-w-full flex-col overflow-hidden rounded-xl border border-skema-border bg-skema-panel shadow-float select-none',
      editorStore.placing && 'invisible',
    ]"
    @keydown.esc.stop="editorStore.closeParts()"
  >
    <header class="flex shrink-0 items-center gap-1 p-3 pb-2">
      <template v-if="market.available">
        <button
          v-for="t in PLACES"
          :key="t.id"
          type="button"
          :aria-pressed="editorStore.partsTab === t.id"
          :class="[
            'h-8 rounded-full px-3 text-[13.5px] font-medium transition-colors',
            editorStore.partsTab === t.id
              ? 'bg-skema-subtle text-skema-text'
              : 'text-skema-muted hover:text-skema-text',
          ]"
          @click="editorStore.openParts(t.id)"
        >
          {{ t.label }}
        </button>
        <span class="flex-1" />
      </template>
      <label
        v-if="!community"
        :class="[
          'flex h-8 min-w-0 items-center gap-2 rounded-full border border-skema-border-strong px-3 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30',
          market.available ? 'w-52' : 'flex-1',
        ]"
      >
        <IconSearch class="size-[17px] shrink-0 text-skema-muted" />
        <input
          ref="searchInput"
          v-model="searchQuery"
          type="search"
          placeholder="Find a part"
          aria-label="Search parts"
          class="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-skema-muted [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          v-if="searchQuery"
          type="button"
          aria-label="Clear search"
          class="text-skema-muted hover:text-skema-text"
          @click="searchQuery = ''"
        >
          <IconClose class="size-4" />
        </button>
      </label>
      <button
        type="button"
        aria-label="Close parts"
        title="Close (Esc)"
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
        @click="editorStore.closeParts()"
      >
        <IconClose class="size-[17px]" />
      </button>
    </header>

    <MarketPanel v-if="community" class="min-h-0" />

    <div v-else class="flex min-h-0 flex-1 overflow-hidden">
      <nav
        aria-label="Part kinds"
        class="flex w-[124px] shrink-0 flex-col gap-0.5 overflow-y-auto p-2 pt-1 [scrollbar-width:none]"
      >
        <button
          v-for="chip in PART_FILTER_CHIPS"
          :key="chip.key"
          type="button"
          :aria-pressed="activeChip === chip.key"
          :class="[
            'flex h-8 shrink-0 items-center justify-between rounded-full px-3 text-left text-[13.5px] font-medium transition-colors',
            activeChip === chip.key
              ? 'bg-skema-subtle text-skema-text'
              : 'text-skema-muted hover:text-skema-text',
          ]"
          @click="activeChip = chip.key"
        >
          {{ chip.label }}
          <span class="text-xs font-normal tabular-nums">{{ counts[chip.key] || '' }}</span>
        </button>
        <span class="flex-1" />
        <button
          type="button"
          class="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13.5px] font-medium text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
          @click="onNewPart"
        >
          <IconPlus class="size-[17px]" /> New part
        </button>
      </nav>

      <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <p
          v-if="cloudParts.error || actionError"
          role="alert"
          class="mx-1 mb-2 text-[13px] text-status-error"
        >
          {{ cloudParts.error || actionError }}
        </p>
        <p
          v-if="groupedSections.length === 0"
          class="px-4 py-12 text-center text-[13.5px] text-skema-muted"
        >
          <template v-if="activeChip === 'mine' && !searchQuery.trim()">
            Parts you make yourself appear here. Press "New part" to start.
          </template>
          <template v-else>No part matches "{{ searchQuery.trim() }}".</template>
        </p>
        <section v-for="section in groupedSections" :key="section.key" :aria-label="section.label">
          <h3
            v-if="groupedSections.length > 1"
            class="sticky top-0 z-10 bg-skema-panel px-2 py-1.5 text-[13.5px] font-semibold"
          >
            {{ section.label }}
          </h3>
          <div class="grid grid-cols-3 gap-1 pb-2">
            <PartCard
              v-for="part in section.parts"
              :key="part.id"
              :part="part"
              :dragging="editorStore.placing?.partId === part.id"
              :disabled="simStore.isEditingLocked"
              :visibility="partVisibility(part.id, Boolean(part.custom))"
              :upload-progress="cloudParts.progress[part.id] ?? null"
              :changed="cloudParts.isChanged(part.id)"
              :can-publish="market.available"
              @drag-start="handleDragStart"
              @quick-place="handleQuickPlace"
              @custom-action="onCustomAction"
              @set-visibility="(id, v) => void cloudParts.setVisibility(platform, id, v)"
              @upload-new-version="(id) => void cloudParts.uploadNewVersion(platform, id)"
            />
          </div>
        </section>
      </div>
    </div>
    <p
      v-if="!community"
      class="shrink-0 border-t border-skema-border px-4 py-2 text-xs text-skema-muted"
    >
      {{
        simStore.isEditingLocked
          ? 'Stop the simulation to add parts.'
          : 'Drag a part into the scene, or double-click it to place it.'
      }}
    </p>

    <Dialog :open="pendingDelete !== null" @update:open="(open) => !open && (pendingDelete = null)">
      <DialogContent class="sm:max-w-md border-skema-border bg-skema-panel">
        <DialogHeader>
          <DialogTitle class="text-[15px] font-semibold text-skema-text"
            >Delete custom part?</DialogTitle
          >
          <DialogDescription class="text-[13px] text-skema-text">
            "{{ pendingDelete?.name }}" will be removed from this PC. Projects that use it keep
            their own copy.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="gap-2 sm:justify-end">
          <Button variant="outline" size="sm" @click="pendingDelete = null">Cancel</Button>
          <Button size="sm" @click="void confirmDelete()">Delete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
</template>
