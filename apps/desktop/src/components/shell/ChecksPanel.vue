<script setup lang="ts">
import { IconError, IconSuccess, IconWarning } from '@/icons'
import { usePlatform } from '@skema/ui'
import HelpLink from '@/components/common/HelpLink.vue'
import { problemHelp } from '@/services/help'
import { missingHeader, searchWordsForHeader } from '@/services/libraryService'
import { useEditorStore } from '@/stores/editor'
import { useLibrariesStore } from '@/stores/libraries'
import { useProjectStore } from '@/stores/project'
import type { EditorProblem } from '@/types/layout'

/** What is wrong with the circuit or the code, and where. */
const editor = useEditorStore()
const project = useProjectStore()
const libraries = useLibrariesStore()
const platform = usePlatform()

function findLibrary(problem: EditorProblem) {
  const header = missingHeader(problem.message)
  if (header) void libraries.show(platform, searchWordsForHeader(header), problem.partInstanceId)
}

function show(problem: EditorProblem) {
  if (problem.source === 'compiler' && typeof problem.line === 'number') {
    editor.requestCodeReveal(problem.line, problem.column ?? 1, problem.partInstanceId)
    return
  }
  if (problem.wireId) editor.selectWire(problem.wireId)
  else if (problem.partInstanceId) editor.selectPart(problem.partInstanceId)
  const part = project.project.parts.find((p) => p.id === problem.partInstanceId)
  if (part) editor.requestCameraFocus([...part.transform.position])
}
</script>

<template>
  <div class="h-full overflow-y-auto px-4 py-2">
    <p
      v-if="editor.problems.length === 0"
      class="flex h-full items-center justify-center gap-2 text-[13.5px] text-skema-muted"
    >
      <IconSuccess class="size-[17px] text-status-run" />
      No faults found in the wiring or the code.
    </p>
    <ul v-else aria-label="Problems list">
      <li
        v-for="problem in editor.problems"
        :key="problem.id"
        class="flex min-h-9 items-center gap-2.5 border-b border-skema-border py-1.5 text-[13.5px] last:border-0"
      >
        <IconWarning
          v-if="problem.severity === 'warning'"
          class="size-[17px] shrink-0 text-status-warn"
        />
        <IconError v-else class="size-[17px] shrink-0 text-status-error" />
        <span class="sr-only">{{ problem.severity === 'warning' ? 'Warning:' : 'Error:' }}</span>
        <span class="min-w-0 flex-1">{{ problem.message }}</span>
        <span
          v-if="problem.source === 'compiler' && problem.line"
          class="shrink-0 text-xs text-skema-muted tabular-nums"
        >
          line {{ problem.line }}
        </span>
        <button
          v-if="problem.source === 'compiler' && missingHeader(problem.message)"
          type="button"
          class="h-8 shrink-0 rounded-full border border-skema-border-strong px-3 text-[13px] font-medium transition-colors hover:bg-skema-subtle"
          @click="findLibrary(problem)"
        >
          Find library
        </button>
        <HelpLink v-if="problemHelp(problem)" :to="problemHelp(problem)!" about="this problem" />
        <button
          v-if="problem.partInstanceId || problem.wireId || problem.line"
          type="button"
          class="h-8 shrink-0 rounded-full border border-skema-border-strong px-3 text-[13px] font-medium transition-colors hover:bg-skema-subtle"
          @click="show(problem)"
        >
          Show
        </button>
      </li>
    </ul>
  </div>
</template>
