<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { IconRedo, IconShare, IconUndo } from '@/icons'
import { usePlatform } from '@skema/ui'
import AccountButton from '@/components/account/AccountButton.vue'
import CloudSyncIndicator from '@/components/cloud/CloudSyncIndicator.vue'
import HelpMenu from '@/components/layout/HelpMenu.vue'
import IconButton from '@/components/shell/IconButton.vue'
import ProjectMenu from '@/components/shell/ProjectMenu.vue'
import { useAuthStore } from '@/stores/auth'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useProjectFilesStore } from '@/stores/projectFiles'
import { useShareStore } from '@/stores/share'
import { useSimulationStore } from '@/stores/simulation'
import type { ViewMode } from '@/types/layout'

const platform = usePlatform()
const editor = useEditorStore()
const project = useProjectStore()
const files = useProjectFilesStore()
const sim = useSimulationStore()
const auth = useAuthStore()
const share = useShareStore()

const VIEWS: readonly { value: ViewMode; label: string }[] = [
  { value: '3d', label: '3D' },
  { value: 'breadboard', label: 'Breadboard' },
  { value: 'dashboard', label: 'Dashboard' },
  { value: 'split', label: 'Side by side' },
]

const accounts = computed(() => auth.status === 'signed-in' || auth.status === 'signed-out')
const mod = computed(() => (platform.os === 'macos' ? 'Cmd' : 'Ctrl'))
const locked = computed(() => sim.isEditingLocked)
const roomOpen = computed(() => editor.sidePanel === 'room' && !editor.sideCollapsed)

const renaming = ref(false)
const draft = ref('')
const nameInput = ref<HTMLInputElement | null>(null)

function startRename() {
  draft.value = project.project.name
  renaming.value = true
  void nextTick(() => nameInput.value?.select())
}

function endRename(keep: boolean) {
  if (!renaming.value) return
  renaming.value = false
  const name = draft.value.trim()
  if (keep && name && name !== project.project.name) project.run('rename_project', { name })
}

const pill = (on: boolean) => [
  'h-8 rounded-full px-3 text-[13.5px] font-medium transition-colors duration-100',
  on
    ? 'bg-brand text-on-ink'
    : 'text-skema-muted hover:bg-skema-subtle hover:text-skema-text active:bg-skema-border',
]
</script>

<template>
  <header
    class="flex h-14 shrink-0 items-center gap-1 border-b border-skema-border bg-skema-panel px-3 select-none"
  >
    <ProjectMenu />

    <div class="flex min-w-0 flex-1 items-center gap-1">
      <input
        v-if="renaming"
        ref="nameInput"
        v-model="draft"
        type="text"
        maxlength="200"
        aria-label="Project name"
        class="h-8 w-52 rounded-full border border-skema-border-strong bg-skema-panel px-3 text-[15px] font-semibold outline-none focus:border-ring"
        @keydown.enter.prevent="endRename(true)"
        @keydown.esc.prevent="endRename(false)"
        @blur="endRename(true)"
      />
      <button
        v-else
        type="button"
        aria-label="Rename project"
        class="h-8 min-w-0 truncate rounded-full px-2.5 text-[15px] font-semibold transition-colors hover:bg-skema-subtle"
        :title="files.currentFilePath ?? 'Rename project'"
        @click="startRename"
      >
        {{ files.displayTitle }}
      </button>

      <button
        v-if="files.saveStatus === 'error'"
        type="button"
        class="shrink-0 rounded-full px-2 py-1 text-xs font-medium text-status-error underline underline-offset-2 hover:bg-status-error/10"
        :title="files.saveError || 'The file could not be saved'"
        @click="void files.saveProject(platform)"
      >
        Couldn't save. Try again
      </button>
      <span v-else class="shrink-0 text-xs text-skema-muted" data-testid="save-state">
        {{
          files.saveStatus === 'saving'
            ? 'Saving…'
            : files.saveStatus === 'dirty'
              ? 'Unsaved changes'
              : 'Saved'
        }}
      </span>
      <CloudSyncIndicator />

      <div class="ml-2 flex shrink-0">
        <IconButton
          label="Undo"
          side="bottom"
          :tip="locked ? 'Stop the simulation to edit' : `Undo (${mod}+Z)`"
          :disabled="locked || !project.canUndo"
          @click="project.undo()"
        >
          <IconUndo />
        </IconButton>
        <IconButton
          label="Redo"
          side="bottom"
          :tip="locked ? 'Stop the simulation to edit' : `Redo (${mod}+Shift+Z)`"
          :disabled="locked || !project.canRedo"
          @click="project.redo()"
        >
          <IconRedo />
        </IconButton>
      </div>
    </div>

    <nav aria-label="Views" class="flex shrink-0 items-center gap-0.5">
      <button
        v-for="view in VIEWS"
        :key="view.value"
        type="button"
        :data-testid="`view-${view.value}`"
        :aria-pressed="editor.viewMode === view.value"
        :class="pill(editor.viewMode === view.value)"
        @click="editor.setViewMode(view.value)"
      >
        {{ view.label }}
      </button>
    </nav>

    <span class="mx-1.5 h-5 w-px bg-skema-border" aria-hidden="true" />

    <div class="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        data-testid="open-room"
        :aria-pressed="roomOpen"
        :class="pill(roomOpen)"
        @click="editor.toggleSide('room')"
      >
        Room
      </button>
      <button
        type="button"
        data-testid="open-assistant"
        :aria-pressed="editor.assistantOpen"
        :class="pill(editor.assistantOpen)"
        @click="editor.toggleAssistant()"
      >
        Ask AI
      </button>
      <HelpMenu />
      <button
        v-if="accounts"
        type="button"
        data-testid="top-bar-share"
        :disabled="files.readOnlyShare !== null"
        :class="[pill(false), 'inline-flex items-center gap-1.5 disabled:opacity-35']"
        @click="share.openShareDialog(platform)"
      >
        <IconShare class="size-[17px]" />
        Share
      </button>
      <AccountButton />
    </div>
  </header>
</template>
