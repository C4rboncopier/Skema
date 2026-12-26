<script setup lang="ts">
import { computed } from 'vue'
import {
  IconDown,
  IconCloudDown,
  IconSliders,
  IconClock,
  IconFileNew,
  IconFolder,
  IconFolderOpen,
  IconImport,
  IconSignOut,
  IconSave,
  IconSaveAs,
  IconSettings,
  IconMarket,
  IconTrash,
} from '@/icons'
import { usePlatform } from '@skema/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import SkemaLogo from '@/components/brand/SkemaLogo.vue'
import { pickModelFileFromDialog } from '@/services/modelImportService'
import { useAuthStore } from '@/stores/auth'
import { useCloudSyncStore } from '@/stores/cloudSync'
import { useEditorStore } from '@/stores/editor'
import { useMarketStore } from '@/stores/market'
import { useProjectFilesStore } from '@/stores/projectFiles'

const platform = usePlatform()
const editorStore = useEditorStore()
const filesStore = useProjectFilesStore()
const cloud = useCloudSyncStore()
const auth = useAuthStore()
const market = useMarketStore()

async function onImportModel() {
  const picked = await pickModelFileFromDialog(platform)
  if (picked) {
    editorStore.openModelImport(picked)
  }
}

const modKey = computed(() => (platform.os === 'macos' ? 'Cmd' : 'Ctrl'))

function onOpenChange(open: boolean) {
  if (open) {
    void filesStore.refreshRecentFiles(platform)
  }
}
</script>

<template>
  <DropdownMenu @update:open="onOpenChange">
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        aria-label="Project menu"
        class="inline-flex h-10 items-center gap-0.5 rounded-full pr-1.5 pl-1 transition-colors hover:bg-skema-subtle data-[state=open]:bg-skema-subtle"
      >
        <SkemaLogo :size="32" />
        <IconDown class="size-4 text-skema-muted" aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>

    <DropdownMenuContent align="start" class="w-60">
      <DropdownMenuItem data-testid="file-new-project" @select="filesStore.openNewProjectDialog()">
        <IconFileNew class="size-[17px] shrink-0 text-skema-muted" />
        <span>New project</span>
        <DropdownMenuShortcut>{{ modKey }}+N</DropdownMenuShortcut>
      </DropdownMenuItem>

      <DropdownMenuItem @select="void filesStore.openProjectDialog(platform)">
        <IconFolderOpen class="size-[17px] shrink-0 text-skema-muted" />
        <span>Open…</span>
        <DropdownMenuShortcut>{{ modKey }}+O</DropdownMenuShortcut>
      </DropdownMenuItem>

      <DropdownMenuItem
        v-if="auth.status !== 'unavailable'"
        data-testid="file-open-from-cloud"
        @select="cloud.openFromCloudDialog(platform)"
      >
        <IconCloudDown class="size-[17px] shrink-0 text-skema-muted" />
        <span>Open from cloud…</span>
      </DropdownMenuItem>

      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <IconClock class="size-[17px] shrink-0 text-skema-muted" />
          <span>Open recent</span>
        </DropdownMenuSubTrigger>

        <DropdownMenuSubContent class="w-76">
          <template v-if="filesStore.recentFiles.length === 0">
            <DropdownMenuItem disabled class="text-xs text-skema-muted">
              No recent projects
            </DropdownMenuItem>
          </template>

          <template v-else>
            <DropdownMenuItem
              v-for="entry in filesStore.recentFiles"
              :key="entry.path"
              :class="[
                'flex-col items-start gap-0.5 py-1.5',
                entry.missing && 'text-skema-muted opacity-60',
              ]"
              :title="entry.missing ? `${entry.path} (File not found)` : entry.path"
              @select="void filesStore.openRecentEntry(platform, entry)"
            >
              <div class="flex w-full items-center justify-between gap-2">
                <span class="truncate text-[13px] font-medium">
                  {{ entry.name }}
                </span>
                <span
                  v-if="entry.missing"
                  class="shrink-0 rounded bg-skema-subtle px-1 py-0.5 text-xs font-normal text-skema-muted"
                >
                  Missing
                </span>
              </div>
              <span class="w-full truncate font-mono text-xs text-skema-muted">
                {{ entry.folder || entry.path }}
              </span>
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuItem @select="void filesStore.clearRecent(platform)">
              <IconTrash class="size-[17px] shrink-0 text-skema-muted" />
              <span>Clear recent</span>
            </DropdownMenuItem>
          </template>
        </DropdownMenuSubContent>
      </DropdownMenuSub>

      <DropdownMenuItem @select="void filesStore.saveProject(platform)">
        <IconSave class="size-[17px] shrink-0 text-skema-muted" />
        <span>Save</span>
        <DropdownMenuShortcut>{{ modKey }}+S</DropdownMenuShortcut>
      </DropdownMenuItem>

      <DropdownMenuItem @select="void filesStore.saveProjectAs(platform)">
        <IconSaveAs class="size-[17px] shrink-0 text-skema-muted" />
        <span>Save as…</span>
        <DropdownMenuShortcut>{{ modKey }}+Shift+S</DropdownMenuShortcut>
      </DropdownMenuItem>

      <DropdownMenuItem
        v-if="market.available"
        data-testid="file-publish"
        :disabled="filesStore.readOnlyShare !== null"
        @select="market.openPublish(platform)"
      >
        <IconMarket class="size-[17px] shrink-0 text-skema-muted" />
        <span>Share with the community…</span>
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      <DropdownMenuItem @select="void onImportModel()">
        <IconImport class="size-[17px] shrink-0 text-skema-muted" />
        <span>Import a 3D model…</span>
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      <DropdownMenuItem
        :disabled="!filesStore.canRevealInFolder"
        @select="void filesStore.revealCurrentInFolder(platform)"
      >
        <IconFolder class="size-[17px] shrink-0 text-skema-muted" />
        <span>Show in folder</span>
      </DropdownMenuItem>

      <DropdownMenuItem
        v-if="auth.status !== 'unavailable'"
        @select="cloud.projectSettingsOpen = true"
      >
        <IconSliders class="size-[17px] shrink-0 text-skema-muted" />
        <span>Project settings…</span>
      </DropdownMenuItem>

      <DropdownMenuItem @select="editorStore.setSettingsOpen(true)">
        <IconSettings class="size-[17px] shrink-0 text-skema-muted" />
        <span>Settings…</span>
        <DropdownMenuShortcut>{{ modKey }}+,</DropdownMenuShortcut>
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      <DropdownMenuItem @select="void filesStore.quitApp(platform)">
        <IconSignOut class="size-[17px] shrink-0 text-skema-muted" />
        <span>Quit</span>
        <DropdownMenuShortcut>{{ modKey }}+Q</DropdownMenuShortcut>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
