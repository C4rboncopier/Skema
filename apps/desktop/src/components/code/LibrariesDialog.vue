<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { usePlatform, type ArduinoLibrary } from '@skema/ui'
import SkemaLoader from '@/components/brand/SkemaLoader.vue'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { IconDownload, IconFileCode, IconFolderOpen, IconSearch, IconTrash } from '@/icons'
import { getCatalogPart } from '@/services/partsCatalog'
import {
  addIncludes,
  boardArchitecture,
  looksLikeRepository,
  madeForBoard,
} from '@/services/libraryService'
import { useCompilerStore } from '@/stores/compiler'
import { useLibrariesStore } from '@/stores/libraries'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'
import { useToastsStore } from '@/stores/toasts'

/** Arduino libraries: what is there, a search of the Arduino list, and adding from GitHub or a ZIP. */
const platform = usePlatform()
const store = useLibrariesStore()
const compiler = useCompilerStore()
const project = useProjectStore()
const sim = useSimulationStore()
const toasts = useToastsStore()

const pendingExample = ref<{ library: ArduinoLibrary; example: string } | null>(null)

/** The board whose sketch gets the library: the one the window was opened from, else the first. */
const board = computed(() => {
  const boards = project.project.parts.filter((p) => boardArchitecture(p.partId) !== null)
  return boards.find((p) => p.id === store.boardId) ?? boards[0] ?? null
})
const architecture = computed(() => (board.value ? boardArchitecture(board.value.partId) : null))
const boardName = computed(() =>
  board.value ? (getCatalogPart(board.value.partId)?.name ?? board.value.name) : '',
)
const isAddress = computed(() => looksLikeRepository(store.query))
const canWrite = computed(() => board.value !== null && !sim.isEditingLocked)

let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => store.query,
  () => {
    clearTimeout(timer)
    if (store.open) timer = setTimeout(() => void store.search(platform), 350)
  },
)

function useIt(library: ArduinoLibrary) {
  if (!board.value || !canWrite.value) return
  const source = compiler.getBoardSource(board.value)
  const next = addIncludes(source, library.headers)
  if (next !== source) compiler.updateBoardSource(board.value, next, true)
  toasts.show(
    next === source
      ? `The sketch already includes ${library.name}.`
      : `${library.name} is in the sketch.`,
    'success',
  )
}

async function install(library: ArduinoLibrary) {
  if (await store.install(platform, library.name)) {
    toasts.show(`${library.name} is installed.`, 'success')
  }
}

async function add(address: string) {
  const added = await store.add(platform, address)
  if (store.error) return
  const names = added.map((l) => l.name).join(', ')
  toasts.show(names ? `${names} is installed.` : 'The library is up to date.', 'success')
}

async function addZip() {
  const path = await platform.openFileDialog({
    title: 'Add a library from a ZIP file',
    filters: [{ name: 'Arduino library', extensions: ['zip'] }],
  })
  if (path) await add(path)
}

async function openExample() {
  const wanted = pendingExample.value
  pendingExample.value = null
  if (!wanted || !board.value || !canWrite.value) return
  try {
    const code = await platform.readLibraryExample(wanted.library.name, wanted.example)
    compiler.updateBoardSource(board.value, code.replace(/\r\n/g, '\n'), true)
    store.open = false
  } catch (e) {
    toasts.show(e instanceof Error ? e.message : String(e), 'error')
  }
}

const exampleName = (path: string) =>
  path
    .split('/')
    .at(-1)!
    .replace(/\.ino$/, '')
</script>

<template>
  <Dialog :open="store.open" @update:open="(open) => (store.open = open)">
    <DialogContent
      class="flex h-[min(640px,88vh)] max-w-[min(720px,94vw)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(720px,94vw)]"
      data-testid="libraries"
    >
      <header class="shrink-0 px-6 pt-5 pb-4">
        <DialogTitle class="text-lg font-semibold">Libraries</DialogTitle>
        <DialogDescription class="mt-1 text-[13.5px] text-skema-muted">
          Ready-made Arduino code for sensors, displays and motors. Installed ones work offline.
        </DialogDescription>
        <div class="mt-4 flex gap-2">
          <label
            class="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-skema-border-strong px-3.5 text-skema-muted focus-within:border-brand"
          >
            <IconSearch class="size-[17px] shrink-0" />
            <input
              v-model="store.query"
              type="search"
              aria-label="Search libraries, or paste a GitHub address"
              placeholder="Search by part or name, or paste a GitHub address"
              data-testid="library-search"
              class="min-w-0 flex-1 bg-transparent text-[14px] text-skema-text outline-none"
              @keydown.enter="isAddress && void add(store.query)"
            />
          </label>
          <button
            type="button"
            :disabled="store.busy !== null"
            class="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-skema-border-strong px-4 text-[13.5px] font-medium transition-colors hover:bg-skema-subtle disabled:opacity-40"
            @click="void addZip()"
          >
            <IconFolderOpen class="size-[17px]" />
            Add ZIP
          </button>
        </div>
        <div
          v-if="isAddress"
          class="mt-3 flex items-center gap-3 rounded-xl bg-skema-subtle px-4 py-3 text-[13.5px]"
        >
          <p class="min-w-0 flex-1">
            Add the library at this address. Only add code from people you trust.
          </p>
          <button
            type="button"
            :disabled="store.busy !== null"
            data-testid="library-add-address"
            class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[13px] font-medium text-on-ink hover:opacity-90 disabled:opacity-40"
            @click="void add(store.query)"
          >
            <SkemaLoader v-if="store.busy === store.query" :size="16" label="Adding" />
            <IconDownload v-else class="size-4" />
            Add library
          </button>
        </div>
        <p
          v-if="store.error"
          role="alert"
          class="mt-3 text-[13.5px] font-medium text-status-error"
          data-testid="library-error"
        >
          {{ store.error }}
        </p>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto border-t border-skema-border px-6 pb-6">
        <section
          v-for="group in [
            { title: 'On this computer', list: store.shownInstalled, here: true },
            { title: 'In the Arduino library list', list: store.shownOnline, here: false },
          ]"
          v-show="group.list.length > 0"
          :key="group.title"
          class="pt-5"
        >
          <h3 class="pb-1 text-[13px] font-semibold text-skema-muted">{{ group.title }}</h3>
          <ul>
            <li
              v-for="lib in group.list"
              :key="lib.name"
              :data-library="lib.name"
              class="flex items-start gap-4 border-b border-skema-border py-3 last:border-0"
            >
              <div class="min-w-0 flex-1">
                <p class="text-[14px] font-semibold">
                  {{ lib.name }}
                  <span class="ml-1 text-xs font-normal text-skema-muted tabular-nums">
                    {{ lib.version }}<template v-if="lib.bundled">, built in</template>
                  </span>
                </p>
                <p class="mt-0.5 line-clamp-2 text-[13.5px] text-skema-muted">{{ lib.sentence }}</p>
                <p class="mt-1 flex flex-wrap gap-x-3 text-xs text-skema-muted">
                  <span v-if="lib.author" class="max-w-64 truncate">By {{ lib.author }}</span>
                  <button
                    v-if="lib.website.startsWith('https://')"
                    type="button"
                    class="rounded font-medium underline underline-offset-3 hover:text-skema-text"
                    @click="void platform.openExternalUrl(lib.website)"
                  >
                    Web page
                  </button>
                  <span
                    v-if="!madeForBoard(lib, architecture)"
                    class="font-medium text-status-warn"
                  >
                    Not made for the {{ boardName }}
                  </span>
                </p>
              </div>
              <div class="flex shrink-0 items-center gap-1.5">
                <template v-if="group.here">
                  <DropdownMenu v-if="lib.examples.length > 0">
                    <DropdownMenuTrigger as-child>
                      <button
                        type="button"
                        :disabled="!canWrite"
                        class="h-8 rounded-full px-3 text-[13px] font-medium text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text disabled:opacity-40"
                      >
                        Examples
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" class="max-h-72 w-60 overflow-y-auto">
                      <DropdownMenuItem
                        v-for="example in lib.examples"
                        :key="example"
                        :title="example"
                        @select="pendingExample = { library: lib, example }"
                      >
                        <IconFileCode class="size-[17px] text-skema-muted" />
                        {{ exampleName(example) }}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <button
                    type="button"
                    :disabled="!canWrite"
                    :title="
                      board ? `Include it in the ${boardName} sketch` : 'Add an Arduino board first'
                    "
                    class="h-8 rounded-full border border-skema-border-strong px-3 text-[13px] font-medium transition-colors hover:bg-skema-subtle disabled:opacity-40"
                    @click="useIt(lib)"
                  >
                    Use in sketch
                  </button>
                  <button
                    v-if="!lib.bundled"
                    type="button"
                    :aria-label="`Remove ${lib.name}`"
                    title="Remove"
                    :disabled="store.busy !== null"
                    class="inline-flex size-8 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-status-error disabled:opacity-40"
                    @click="void store.remove(platform, lib.name)"
                  >
                    <SkemaLoader v-if="store.busy === lib.name" :size="16" label="Removing" />
                    <IconTrash v-else class="size-[17px]" />
                  </button>
                </template>
                <button
                  v-else
                  type="button"
                  :disabled="store.busy !== null"
                  class="inline-flex h-8 items-center gap-1.5 rounded-full border border-skema-border-strong px-3 text-[13px] font-medium transition-colors hover:bg-skema-subtle disabled:opacity-40"
                  @click="void install(lib)"
                >
                  <SkemaLoader v-if="store.busy === lib.name" :size="16" label="Installing" />
                  <IconDownload v-else class="size-4" />
                  Install
                </button>
              </div>
            </li>
          </ul>
        </section>

        <p
          v-if="store.searching"
          class="flex items-center gap-2 pt-5 text-[13.5px] text-skema-muted"
        >
          <SkemaLoader :size="17" label="Searching" />
          Searching the Arduino library list…
        </p>
        <p
          v-else-if="
            store.shownInstalled.length === 0 && store.shownOnline.length === 0 && !store.error
          "
          class="pt-8 text-center text-[13.5px] text-skema-muted"
        >
          Nothing found. Try the name of the part, or paste the address of a library on GitHub.
        </p>
      </div>
    </DialogContent>
  </Dialog>

  <AlertDialog
    :open="pendingExample !== null"
    @update:open="(open) => !open && (pendingExample = null)"
  >
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Replace the sketch?</AlertDialogTitle>
        <AlertDialogDescription>
          The example {{ pendingExample ? exampleName(pendingExample.example) : '' }} takes the
          place of the code of the {{ boardName }}. Undo brings your code back.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Keep my sketch</AlertDialogCancel>
        <AlertDialogAction @click="void openExample()">Replace</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
