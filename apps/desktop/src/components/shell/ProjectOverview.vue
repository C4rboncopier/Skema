<script setup lang="ts">
import { computed } from 'vue'
import { IconBoard, IconBuild, IconPlus } from '@/icons'
import PanelHead from '@/components/shell/PanelHead.vue'
import SceneLists from '@/components/shell/SceneLists.vue'
import { isArduinoBoardPartId } from '@/services/compilerService'
import { getCatalogPart } from '@/services/partsCatalog'
import { isPiPartId } from '@/services/piFiles'
import { sceneryModels } from '@/services/worldService'
import { buildProjectNetsSummary } from '@/services/wireService'
import { useBuildGuideStore } from '@/stores/buildGuide'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useProjectFilesStore } from '@/stores/projectFiles'

/** The side panel when nothing is selected: boards, parts, models and connections. */
const project = useProjectStore()
const editor = useEditorStore()
const files = useProjectFilesStore()
const guide = useBuildGuideStore()

const parts = computed(() => project.project.parts)
const boards = computed(() =>
  parts.value.filter((p) => isArduinoBoardPartId(p.partId) || isPiPartId(p.partId)),
)
const nets = computed(() => buildProjectNetsSummary(project.circuit))
const empty = computed(
  () => parts.value.length === 0 && sceneryModels(project.project).length === 0,
)
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const note = computed(
  () => `${count(parts.value.length, 'part')}, ${count(project.project.wires.length, 'wire')}`,
)

function openCode(id: string) {
  editor.selectPart(id)
  editor.openPartTab('code')
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <PanelHead title="Overview" :note="empty ? undefined : note" />

    <div v-if="empty" class="space-y-4 px-4 pt-1 text-[13.5px]">
      <p class="max-w-[42ch] text-skema-muted">
        Start with a board, such as an ESP32 or an Arduino Uno. Add sensors and outputs, wire them,
        then press Run.
      </p>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand pr-3.5 pl-2.5 font-medium text-on-ink transition-colors hover:bg-brand/85"
          @click="editor.requestPartsSearchFocus()"
        >
          <IconPlus class="size-[17px]" /> Add a part
        </button>
        <button
          type="button"
          class="h-8 rounded-full border border-skema-border-strong px-3.5 font-medium transition-colors hover:bg-skema-subtle"
          @click="files.openNewProjectDialog()"
        >
          Open an example
        </button>
      </div>
    </div>

    <div v-else class="min-h-0 flex-1 space-y-6 overflow-y-auto border-t border-skema-border p-4">
      <section v-if="boards.length" aria-label="Boards" class="space-y-1">
        <h3 class="pb-1 text-[13.5px] font-semibold">Boards</h3>
        <div v-for="b in boards" :key="b.id" class="flex items-center gap-2.5">
          <IconBoard class="size-[17px] shrink-0 text-skema-muted" />
          <span
            class="min-w-0 flex-1 truncate text-[13.5px]"
            :title="getCatalogPart(b.partId)?.name"
          >
            {{ b.name }}
          </span>
          <button
            type="button"
            :aria-label="`Open the code of ${b.name}`"
            class="h-8 rounded-full border border-skema-border-strong px-3 text-[13px] font-medium transition-colors hover:bg-skema-subtle"
            @click="openCode(b.id)"
          >
            Code
          </button>
        </div>
      </section>

      <button
        type="button"
        data-testid="open-build-guide"
        class="flex w-full items-center gap-3 rounded-xl bg-skema-subtle p-3 text-left transition-colors hover:bg-skema-border"
        @click="guide.open = true"
      >
        <IconBuild class="size-5 shrink-0" />
        <span class="min-w-0">
          <span class="block text-[13.5px] font-semibold">Build it for real</span>
          <span class="block text-xs text-skema-muted">
            Shopping list and wire-by-wire steps for this project
          </span>
        </span>
      </button>

      <SceneLists />

      <section aria-label="Connections" class="space-y-1">
        <h3 class="pb-1 text-[13.5px] font-semibold">Connections</h3>
        <p v-if="nets.length === 0" class="text-[13px] text-skema-muted">
          No wires yet. Press W, then click two pins.
        </p>
        <ul v-else aria-label="Nets list" class="-mx-2">
          <li v-for="net in nets" :key="net.id">
            <button
              type="button"
              :aria-pressed="editor.highlightedNetId === net.id"
              :class="[
                'flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13.5px] transition-colors',
                editor.highlightedNetId === net.id ? 'bg-skema-subtle' : 'hover:bg-skema-subtle',
              ]"
              @click="editor.toggleHighlightNet(net.id)"
            >
              <span
                class="h-1 w-5 shrink-0 rounded-full outline outline-skema-border"
                :style="{ backgroundColor: net.color }"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1 truncate">{{ net.name }}</span>
              <span v-if="net.isOpen" class="text-xs font-medium text-status-warn">
                goes nowhere
              </span>
              <span class="text-xs text-skema-muted tabular-nums">
                {{ count(net.pinCount, 'pin') }}
              </span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
