<script setup lang="ts">
import { computed } from 'vue'
import { IconCompile, IconFileCode, IconLibrary, IconMore } from '@/icons'
import { usePlatform } from '@skema/ui'
import type { PartInstance } from '@skema/project-format'
import SkemaLoader from '@/components/brand/SkemaLoader.vue'
import MonacoCodeEditor from '@/components/code/MonacoCodeEditor.vue'
import PiCodePanel from '@/components/code/PiCodePanel.vue'
import HwUploadStrip from '@/components/hardware/HwUploadStrip.vue'
import UploadToBoardButton from '@/components/hardware/UploadToBoardButton.vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  formatBinarySize,
  formatCompileSummary,
  getArduinoBoardSpec,
} from '@/services/compilerService'
import { isPiPartId } from '@/services/piFiles'
import { useCompilerStore } from '@/stores/compiler'
import { useEditorStore } from '@/stores/editor'
import { useLibrariesStore } from '@/stores/libraries'
import { useSimulationStore } from '@/stores/simulation'

/** The program of one board: its code, compile, and upload to the real thing. */
const props = defineProps<{ board: PartInstance }>()

const platform = usePlatform()
const compiler = useCompilerStore()
const editor = useEditorStore()
const sim = useSimulationStore()
const libraries = useLibrariesStore()

const isPi = computed(() => isPiPartId(props.board.partId))
const build = computed(() => compiler.getBuildState(props.board.id))
const failed = computed(() => build.value.lastResult?.success === false)

const status = computed(() => {
  if (compiler.isCompiling) return 'Compiling…'
  const b = build.value
  if (b.customHexName) {
    return [b.customHexName, formatBinarySize(b.sizeBytes)].filter(Boolean).join(', ')
  }
  if (b.lastResult) return formatCompileSummary(b.lastResult)
  return getArduinoBoardSpec(props.board.partId)?.languageLabel ?? 'Arduino C++'
})

function onSource(next: string) {
  if (!sim.isEditingLocked) compiler.updateBoardSource(props.board, next)
}

async function compile() {
  if (compiler.isCompiling || sim.isEditingLocked) return
  const result = await compiler.compileBoard(platform, props.board.id)
  if (!result.success) editor.openStrip('checks')
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col" data-testid="board-code">
    <template v-if="isPi">
      <PiCodePanel :pi-id="board.id" class="min-h-0 w-full flex-1" />
      <p class="shrink-0 border-t border-skema-border px-4 py-2 text-xs text-skema-muted">
        Python runs as written. Pins are simulated, Linux itself is not.
      </p>
    </template>

    <template v-else>
      <div class="min-h-0 flex-1">
        <MonacoCodeEditor
          :model-value="compiler.getBoardSource(board)"
          :diagnostics="build.diagnostics"
          :read-only="sim.isEditingLocked"
          :reveal-location="editor.codeRevealRequest"
          @update:model-value="onSource"
        />
      </div>
      <HwUploadStrip />
      <div class="flex shrink-0 flex-wrap items-center gap-2 border-t border-skema-border p-3">
        <button
          type="button"
          aria-label="Compile"
          :disabled="compiler.isCompiling || sim.isEditingLocked"
          :title="sim.isEditingLocked ? 'Stop the simulation to compile' : 'Compile on this PC'"
          class="inline-flex h-8 items-center gap-1.5 rounded-full border border-skema-border-strong pr-3.5 pl-2.5 text-[13.5px] font-medium transition-colors hover:bg-skema-subtle disabled:cursor-not-allowed disabled:opacity-40"
          @click="void compile()"
        >
          <SkemaLoader v-if="compiler.isCompiling" :size="17" label="Compiling" />
          <IconCompile v-else class="size-[17px]" />
          Compile
        </button>
        <UploadToBoardButton />
        <button
          type="button"
          title="Find and add Arduino libraries"
          data-testid="open-libraries"
          class="inline-flex h-8 items-center gap-1.5 rounded-full border border-skema-border-strong pr-3.5 pl-2.5 text-[13.5px] font-medium transition-colors hover:bg-skema-subtle"
          @click="void libraries.show(platform, '', board.id)"
        >
          <IconLibrary class="size-[17px]" />
          Libraries
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              aria-label="More code options"
              :disabled="sim.isEditingLocked"
              class="ml-auto inline-flex size-8 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text disabled:cursor-not-allowed disabled:opacity-40"
            >
              <IconMore class="size-[17px]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-52">
            <DropdownMenuItem @select="void compiler.uploadHexForBoard(platform, board.id)">
              <IconFileCode class="size-[17px] text-skema-muted" />
              Use a finished .hex file…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <p
          :title="status"
          data-testid="compile-status"
          :class="[
            'w-full truncate text-xs',
            failed ? 'font-medium text-status-error' : 'text-skema-muted',
          ]"
        >
          {{ status }}
        </p>
      </div>
    </template>
  </div>
</template>
