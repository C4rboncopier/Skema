<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { IconCamera, IconExternal, IconFolderOpen } from '@/icons'
import { usePlatform } from '@skema/ui'
import CameraInfo from '@/components/camera/CameraInfo.vue'
import CameraPicture from '@/components/camera/CameraPicture.vue'
import { useCameraStore } from '@/stores/camera'
import { useSimulationStore } from '@/stores/simulation'

/**
 * Camera tab next to Serial monitor (Phase 9 UI v1, section C): what each camera sees, a picker
 * when there are several, resolution / fps / source under the picture, Snapshot and Pop out.
 */
const platform = usePlatform()
const cameraStore = useCameraStore()
const simStore = useSimulationStore()
const fileInput = ref<HTMLInputElement | null>(null)

onMounted(() => {
  cameraStore.panelOpen = true
  void cameraStore.syncFeeds()
})
onBeforeUnmount(() => {
  cameraStore.panelOpen = false
  void cameraStore.syncFeeds()
})

const cam = computed(() => cameraStore.activeCamera)
const frame = computed(() => (cam.value ? (cameraStore.frames[cam.value.id] ?? null) : null))
const needsFile = computed(
  () => cam.value?.source === 'file' && !cameraStore.fileNameOf(cam.value.id),
)
const emptyText = computed(() => {
  if (needsFile.value) return 'Choose an image or video file to use as this camera’s picture.'
  if (cam.value?.source === 'webcam') return 'Waiting for the webcam…'
  return simStore.isLive ? 'Waiting for the first picture…' : 'Starting the preview…'
})

function onPick(event: Event) {
  cameraStore.pick((event.target as HTMLSelectElement).value || null)
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file && cam.value) cameraStore.chooseFile(cam.value.id, file)
  input.value = ''
}

function popOut() {
  cameraStore.popout = true
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col" data-testid="camera-panel">
    <div v-if="!cam" class="flex h-full items-center justify-center p-4" data-testid="camera-empty">
      <div class="flex flex-col items-center gap-1.5 text-center text-skema-muted">
        <IconCamera class="size-4.5 opacity-60" />
        <p class="text-xs">Place an ESP32-CAM or a Pi Camera to see its picture here</p>
      </div>
    </div>

    <template v-else>
      <div class="flex shrink-0 items-center gap-2 border-b border-skema-border px-3 py-1.5">
        <select
          v-if="cameraStore.cameras.length > 1"
          :value="cam.id"
          aria-label="Camera"
          data-testid="camera-picker"
          class="h-8 rounded-md border border-skema-border bg-skema-subtle/80 px-2 text-[13px] font-medium text-skema-text outline-none focus:border-brand"
          @change="onPick"
        >
          <option v-for="c in cameraStore.cameras" :key="c.id" :value="c.id">
            {{ c.name }}{{ c.hostName ? ` (on ${c.hostName})` : '' }}
          </option>
        </select>
        <span v-else class="truncate text-xs font-medium text-skema-text" data-testid="camera-name">
          {{ cam.name }}
        </span>
        <span class="flex-1" />
        <button
          v-if="needsFile || cam.source === 'file'"
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-full border border-skema-border px-3 text-[13px] font-medium text-skema-text hover:bg-skema-subtle"
          data-testid="camera-choose-file"
          @click="fileInput?.click()"
        >
          <IconFolderOpen class="size-3.5 text-skema-muted" />
          <span>Choose file…</span>
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-full border border-skema-border px-3 text-[13px] font-medium text-skema-text hover:bg-skema-subtle disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!frame"
          data-testid="camera-snapshot"
          @click="void cameraStore.snapshot(platform)"
        >
          <IconCamera class="size-3.5 text-skema-muted" />
          <span>Snapshot</span>
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-full border border-skema-border px-3 text-[13px] font-medium text-skema-text hover:bg-skema-subtle disabled:opacity-50"
          :disabled="cameraStore.popout"
          data-testid="camera-popout"
          @click="popOut"
        >
          <IconExternal class="size-3.5 text-skema-muted" />
          <span>Pop out</span>
        </button>
        <input
          ref="fileInput"
          type="file"
          accept="image/*,video/*"
          class="hidden"
          data-testid="camera-file-input"
          @change="onFile"
        />
      </div>

      <div
        class="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 bg-skema-subtle/40 p-2"
      >
        <div class="flex min-h-0 flex-1 items-center justify-center">
          <CameraPicture v-if="frame && !cameraStore.popout" :frame="frame" />
          <p
            v-else-if="cameraStore.popout"
            class="text-xs text-skema-muted"
            data-testid="camera-popped-out"
          >
            The picture is in the pop-out window.
          </p>
          <p v-else class="text-xs text-skema-muted" data-testid="camera-waiting">
            {{ emptyText }}
          </p>
        </div>
        <CameraInfo :camera-id="cam.id" class="w-full text-center" />
      </div>
    </template>
  </div>
</template>
