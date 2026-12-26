<script setup lang="ts">
import { IconPlus } from '@/icons'
import { getPartThumbnail } from '@skema/parts'
import { usePlatform } from '@skema/ui'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { templateMetas } from '@/services/templates'
import { useProjectFilesStore } from '@/stores/projectFiles'

/** New project: a blank one, or an example that runs. */
const platform = usePlatform()
const filesStore = useProjectFilesStore()

async function blank() {
  if (await filesStore.newProject(platform)) filesStore.closeNewProjectDialog()
}
</script>

<template>
  <Dialog
    :open="filesStore.newProjectOpen"
    @update:open="(open: boolean) => !open && filesStore.closeNewProjectDialog()"
  >
    <DialogContent
      class="flex max-h-[88vh] flex-col gap-4 border-skema-border bg-skema-panel p-0 sm:max-w-[860px]"
      data-testid="new-project-dialog"
    >
      <DialogHeader class="px-6 pt-5">
        <DialogTitle class="text-[22px] font-[750] tracking-tight text-skema-text">
          New project
        </DialogTitle>
        <DialogDescription class="text-[13.5px] text-skema-muted">
          Every example runs as it is. Open one, press Run, then change it.
        </DialogDescription>
      </DialogHeader>

      <!-- The padding keeps the focus ring from being cut off. -->
      <div class="min-h-0 overflow-y-auto px-4 pb-5" data-testid="new-project-templates-list">
        <div class="grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-4">
          <button
            type="button"
            data-testid="new-project-blank"
            class="group flex flex-col gap-2 rounded-xl p-2 text-left transition-colors hover:bg-skema-subtle"
            @click="void blank()"
          >
            <span
              class="flex h-24 w-full items-center justify-center rounded-[10px] border-2 border-dashed border-skema-border-strong/50"
            >
              <IconPlus class="size-7 text-skema-text" aria-hidden="true" />
            </span>
            <span class="px-0.5">
              <span class="block text-[13.5px] font-semibold text-skema-text">Blank project</span>
              <span class="block text-xs leading-snug text-skema-muted">An empty table.</span>
            </span>
          </button>
          <button
            v-for="t in templateMetas"
            :key="t.id"
            type="button"
            :data-testid="`template-${t.id}`"
            class="group flex flex-col gap-2 rounded-xl p-2 text-left transition-colors hover:bg-skema-subtle"
            @click="void filesStore.newProjectFromTemplate(platform, t.id)"
          >
            <span
              class="flex h-24 w-full items-center justify-center gap-1 overflow-hidden rounded-[10px] bg-skema-subtle px-2 transition-colors group-hover:bg-skema-panel"
            >
              <img
                v-for="partId in t.pictureParts"
                :key="partId"
                :src="getPartThumbnail(partId)"
                alt=""
                class="h-16 min-w-0 flex-1 object-contain"
              />
            </span>
            <span class="px-0.5">
              <span class="block text-[13.5px] font-semibold text-skema-text">{{ t.name }}</span>
              <span class="block text-xs leading-snug text-skema-muted">{{ t.description }}</span>
              <span class="mt-1 block text-xs font-medium text-skema-text">
                {{ t.boards.join(' and ') }}
              </span>
            </span>
          </button>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
