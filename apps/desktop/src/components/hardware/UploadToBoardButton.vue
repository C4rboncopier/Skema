<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { IconHelp, IconCheck, IconDown, IconRefresh, IconWarning, IconUsb } from '@/icons'
import { isTauri } from '@skema/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { portDisplay, portMismatch } from '@/services/hardware/hardwareFormat'
import { useOnboardingStore } from '@/stores/onboarding'
import { useEditorStore } from '@/stores/editor'
import { useHardwareStore } from '@/stores/hardware'
import { useSimulationStore } from '@/stores/simulation'

/** "Upload to board" next to Run (Real Boards USB v1, section A). User-only: no MCP tool. */
const hw = useHardwareStore()
const editorStore = useEditorStore()
const simStore = useSimulationStore()
const onboarding = useOnboardingStore()

const open = ref(false)
const pickedBoardId = ref<string | null>(null)
const pickedPort = ref<string | null>(null)

const boards = computed(() => hw.uploadableBoards)

/** Default board: the selected one, else the only one. */
const boardId = computed(() => {
  const list = boards.value
  if (pickedBoardId.value && list.some((b) => b.id === pickedBoardId.value)) {
    return pickedBoardId.value
  }
  const selected = editorStore.selectedPartIds.find((id) => list.some((b) => b.id === id))
  return selected ?? list[0]?.id ?? null
})

const board = computed(() => boards.value.find((b) => b.id === boardId.value) ?? null)
const fqbn = computed(() => (boardId.value ? (hw.boardInfo(boardId.value)?.fqbn ?? null) : null))

const ports = computed(() => hw.serialPorts)

/** Picked port if still plugged in, else the last port used for this board, else the first. */
const portAddress = computed(() => {
  const list = ports.value
  if (pickedPort.value && list.some((p) => p.address === pickedPort.value)) return pickedPort.value
  const last = boardId.value ? hw.lastPortFor(boardId.value) : null
  if (last && list.some((p) => p.address === last)) return last
  return list[0]?.address ?? null
})

const port = computed(() => ports.value.find((p) => p.address === portAddress.value) ?? null)
const mismatch = computed(() =>
  port.value && fqbn.value ? portMismatch(port.value, fqbn.value) : false,
)
const mismatchText = computed(() => {
  if (!mismatch.value || !port.value || !board.value) return ''
  const detected = port.value.detectedName ?? 'a different board'
  return `This port looks like ${/^an?\s/i.test(detected) ? detected : `an ${detected}`}, but you chose ${hw.boardInfo(board.value.id)?.spec.label ?? board.value.name}.`
})

const available = computed(() => isTauri())
const canUpload = computed(
  () => available.value && !!board.value && !!portAddress.value && !hw.isUploading,
)
const tooltip = computed(() => {
  if (!available.value) return 'Uploading to a real board needs the Skema desktop app'
  if (!board.value) return 'Place an Arduino, Pico or ESP32 board to upload a sketch'
  if (!portAddress.value) return 'Plug in a board with a USB cable'
  return `Upload ${board.value.name}'s sketch to the real board on ${portAddress.value}`
})

watch(open, (isOpen) => {
  if (isOpen) hw.startPortPolling()
  else hw.stopPortPolling()
})

// A cable plugged in while the app is open still needs one look at the list.
void (available.value && hw.refreshPorts())

function pickBoard(id: string) {
  pickedBoardId.value = id
  pickedPort.value = null
}

function pickPort(address: string) {
  pickedPort.value = address
}

async function upload() {
  if (!canUpload.value || !boardId.value || !portAddress.value) return
  await hw.uploadBoard(boardId.value, portAddress.value)
}

function openHelp() {
  open.value = false
  editorStore.setSettingsOpen(true, 'hardware')
}
</script>

<template>
  <div class="inline-flex items-center" role="group" aria-label="Upload to a real board">
    <Tooltip>
      <TooltipTrigger as-child>
        <span class="inline-flex">
          <button
            type="button"
            data-testid="upload-to-board"
            aria-label="Upload to board"
            :disabled="!canUpload"
            :class="[
              'inline-flex h-8 items-center gap-1.5 rounded-l-full border border-skema-border-strong pr-2 pl-3 text-[13px] font-medium transition-colors',
              canUpload
                ? 'bg-skema-panel text-skema-text hover:bg-skema-subtle'
                : 'cursor-not-allowed bg-skema-subtle text-skema-muted opacity-70',
            ]"
            @click="void upload()"
          >
            <IconUsb class="size-[17px]" />
            <span>Upload to board</span>
          </button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{{ tooltip }}</TooltipContent>
    </Tooltip>

    <DropdownMenu v-model:open="open">
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          data-testid="upload-to-board-menu"
          aria-label="Choose board and port"
          class="inline-flex h-8 w-7 items-center justify-center rounded-r-full border border-l-0 border-skema-border-strong bg-skema-panel text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
        >
          <IconDown class="size-[17px]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" class="w-72" data-testid="upload-menu">
        <div class="px-2.5 pt-1 pb-0.5 text-xs font-medium text-skema-muted">Board to upload</div>
        <div v-if="boards.length === 0" class="px-2.5 py-1.5 text-xs text-skema-muted">
          No board in the scene can be uploaded to
        </div>
        <DropdownMenuItem
          v-for="b in boards"
          :key="b.id"
          :data-testid="`upload-board-${b.id}`"
          @select.prevent="pickBoard(b.id)"
        >
          <IconCheck :class="['size-[17px]', b.id === boardId ? 'opacity-100' : 'opacity-0']" />
          <span class="truncate">{{ b.name }}</span>
          <span class="ml-auto text-xs text-skema-muted">
            {{ hw.boardInfo(b.id)?.spec.label }}
          </span>
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <div class="px-2.5 pt-1 pb-0.5 text-xs font-medium text-skema-muted">Port</div>
        <div v-if="ports.length === 0" class="px-2.5 py-1.5 text-xs text-skema-muted">
          No ports found. Plug in a board with a USB cable.
        </div>
        <DropdownMenuItem
          v-if="ports.length === 0"
          data-testid="upload-learn-more"
          @select="onboarding.openHelp({ topic: 'boards' })"
        >
          <IconHelp class="size-[17px] text-skema-muted" />
          <span>Learn more</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          v-for="p in ports"
          :key="p.address"
          :data-testid="`upload-port-${p.address}`"
          @select.prevent="pickPort(p.address)"
        >
          <IconCheck
            :class="['size-[17px]', p.address === portAddress ? 'opacity-100' : 'opacity-0']"
          />
          <span class="truncate">{{ portDisplay(p) }}</span>
        </DropdownMenuItem>
        <div
          v-if="mismatch"
          role="note"
          data-testid="upload-port-mismatch"
          class="mx-2 my-1 flex items-start gap-1.5 rounded-md border border-status-warn/40 bg-status-warn/10 px-2 py-1.5 text-xs text-status-warn"
        >
          <IconWarning class="mt-px size-3.5 shrink-0" />
          <span>{{ mismatchText }}</span>
        </div>

        <DropdownMenuSeparator />
        <DropdownMenuItem @select.prevent="void hw.refreshPorts()">
          <IconRefresh class="size-[17px] text-skema-muted" />
          <span>Refresh ports</span>
        </DropdownMenuItem>
        <DropdownMenuItem @select="openHelp">
          <span class="pl-5.5">Help: my board isn't listed</span>
        </DropdownMenuItem>
        <div v-if="simStore.isLive" class="px-2.5 pb-1 text-xs text-skema-muted">
          The simulation keeps running while you upload.
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
</template>
