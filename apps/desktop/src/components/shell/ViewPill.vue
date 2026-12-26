<script setup lang="ts">
import { computed } from 'vue'
import {
  IconBubble,
  IconBubbleOff,
  IconCheck,
  IconDown,
  IconExpand,
  IconFoldLeft,
  IconReset,
  IconShrink,
} from '@/icons'
import IconButton from '@/components/shell/IconButton.vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import type { CameraPresetId } from '@/types/layout'

/** Where you look from, the bubbles of a run, full screen, and the button that brings the side panel back. */
const props = withDefaults(defineProps<{ camera?: boolean }>(), { camera: true })

const editor = useEditorStore()
const project = useProjectStore()

const PRESETS: readonly { id: CameraPresetId; label: string }[] = [
  { id: 'orbit', label: 'Perspective' },
  { id: 'top', label: 'From above' },
  { id: 'front', label: 'From the front' },
]
const current = computed(() => project.project.scene.camera.preset)
const label = computed(() => PRESETS.find((p) => p.id === current.value)?.label ?? 'Own view')
</script>

<template>
  <div
    class="pointer-events-auto flex h-10 items-center rounded-full border border-skema-border bg-skema-panel px-1 shadow-float select-none"
  >
    <DropdownMenu v-if="props.camera">
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          aria-label="Camera view"
          class="inline-flex h-8 items-center gap-1.5 rounded-full pr-2 pl-3 text-[13.5px] font-medium transition-colors hover:bg-skema-subtle data-[state=open]:bg-skema-subtle"
        >
          {{ label }}
          <IconDown class="size-4 text-skema-muted" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-52">
        <DropdownMenuItem
          v-for="p in PRESETS"
          :key="p.id"
          :data-testid="`camera-${p.id}`"
          @select="editor.requestCameraPreset(p.id)"
        >
          <IconCheck :class="['size-4', p.id !== current && 'invisible']" />
          {{ p.label }}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem @select="editor.requestCameraHome()">
          <IconReset class="size-4 text-skema-muted" />
          Reset the view
          <DropdownMenuShortcut>Home</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    <IconButton
      data-testid="toggle-bubbles"
      :label="editor.bubbles ? 'Hide bubbles' : 'Show bubbles'"
      :tip="
        editor.bubbles
          ? 'Hide the bubbles over pins during a run (B)'
          : 'Show the bubbles over pins during a run (B)'
      "
      side="bottom"
      @click="editor.toggleBubbles()"
    >
      <IconBubble v-if="editor.bubbles" />
      <IconBubbleOff v-else />
    </IconButton>

    <IconButton
      :label="editor.fullscreen ? 'Leave full screen' : 'Full screen'"
      :tip="editor.fullscreen ? 'Leave full screen (Esc)' : 'Full screen'"
      side="bottom"
      @click="editor.toggleFullscreen()"
    >
      <IconShrink v-if="editor.fullscreen" />
      <IconExpand v-else />
    </IconButton>

    <IconButton
      v-if="editor.sideCollapsed && !editor.fullscreen"
      label="Show side panel"
      side="bottom"
      @click="editor.setSideCollapsed(false)"
    >
      <IconFoldLeft />
    </IconButton>
  </div>
</template>
