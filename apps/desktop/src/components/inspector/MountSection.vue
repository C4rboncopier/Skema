<script setup lang="ts">
import { computed } from 'vue'
import { IconArrowRight, IconUnplug } from '@/icons'
import type { PartInstance } from '@skema/project-format'
import { buildMountInspectorModel } from '@/services/mountInspector'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'

/**
 * Mounting section of the inspector (Phase 9 UI v1, section B): where the board sits, the stack
 * (pick any layer), the pins it uses (a red dot where another board uses the same pin) and Unmount.
 */
const props = defineProps<{ part: PartInstance }>()

const projectStore = useProjectStore()
const editorStore = useEditorStore()
const simStore = useSimulationStore()

const model = computed(() => buildMountInspectorModel(props.part, projectStore.project.parts))
/** Top board first, like "Ethernet shield → Uno". */
const stackTopFirst = computed(() => [...model.value.stack].reverse())
/** What this piece is screwed onto, and what is on it. */
const pieceRows = computed(() =>
  [
    { label: 'Screwed onto', pieces: model.value.mountedOn ? [model.value.mountedOn] : [] },
    { label: 'Carries', pieces: model.value.carries },
  ].filter((row) => row.pieces.length > 0),
)
const isMounted = computed(() => props.part.mount !== undefined)

function unmount() {
  if (simStore.isEditingLocked) return
  projectStore.run('unmount_part', { id: props.part.id })
}

function showProblems() {
  editorStore.openStrip('checks')
}
</script>

<template>
  <section class="space-y-2.5" aria-label="Mounting" data-testid="mount-section">
    <h3 class="text-[13.5px] font-semibold text-skema-text">Mounting</h3>

    <dl v-if="model.screwed" class="space-y-1 text-xs" data-testid="mount-pieces">
      <div v-for="row in pieceRows" :key="row.label" class="flex flex-wrap items-baseline gap-x-1">
        <dt class="text-skema-muted">{{ row.label }}</dt>
        <dd v-for="piece in row.pieces" :key="piece.id">
          <button
            type="button"
            :title="`Select ${piece.name}`"
            :data-layer="piece.id"
            class="rounded-md px-1.5 py-0.5 font-medium text-skema-text transition-colors hover:bg-skema-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
            @click="editorStore.selectPart(piece.id)"
          >
            {{ piece.name }}
          </button>
        </dd>
      </div>
    </dl>
    <p v-else-if="model.mountedOn" class="text-xs text-skema-text" data-testid="mount-mounted-on">
      <span class="text-skema-muted">Mounted on:</span>
      {{ model.mountedOn.label }} ({{ model.mountedOn.name }})
    </p>

    <ul
      v-if="model.otherProblems.length > 0"
      class="space-y-1 text-xs text-status-warn"
      data-testid="mount-problems"
    >
      <li v-for="message in model.otherProblems" :key="message">{{ message }}</li>
    </ul>

    <nav
      v-if="model.stack.length > 1"
      class="flex flex-wrap items-center gap-1 text-xs"
      aria-label="Stack"
      data-testid="mount-stack"
    >
      <template v-for="(layer, index) in stackTopFirst" :key="layer.id">
        <IconArrowRight v-if="index > 0" class="size-3 text-skema-muted" aria-hidden="true" />
        <span
          v-if="layer.current"
          class="rounded-full bg-brand/10 px-1.5 py-0.5 font-semibold text-brand"
          aria-current="true"
          :data-layer="layer.id"
        >
          {{ layer.label }}
        </span>
        <button
          v-else
          type="button"
          :title="`Select ${layer.name}`"
          :data-layer="layer.id"
          class="rounded-md px-1.5 py-0.5 font-medium text-skema-text transition-colors hover:bg-skema-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
          @click="editorStore.selectPart(layer.id)"
        >
          {{ layer.label }}
        </button>
      </template>
    </nav>

    <div v-if="model.pinsUsed.length > 0" class="space-y-1" data-testid="mount-pins">
      <p class="text-[13.5px] font-semibold text-skema-text">Pins used ({{ model.boardLabel }})</p>
      <ul class="flex flex-wrap gap-x-2 gap-y-1 tabular-nums text-xs text-skema-text">
        <li
          v-for="pin in model.pinsUsed"
          :key="pin.pinId"
          class="inline-flex items-center gap-1"
          :data-pin="pin.pinId"
          :data-conflict="pin.conflict ? 'true' : 'false'"
        >
          <span
            v-if="pin.conflict"
            class="size-1.5 rounded-full bg-status-error"
            role="img"
            :aria-label="pin.conflict.message"
          />
          <span>{{ pin.pinId }} {{ pin.job }}</span>
        </li>
      </ul>
      <ul v-if="model.pinsUsed.some((p) => p.conflict)" class="space-y-1">
        <template v-for="pin in model.pinsUsed" :key="`c-${pin.pinId}`">
          <li
            v-if="pin.conflict"
            class="flex items-start gap-1.5 text-xs text-status-error"
            data-testid="mount-conflict"
          >
            <span class="min-w-0 flex-1">{{ pin.conflict.message }}</span>
            <button
              type="button"
              class="shrink-0 font-semibold underline underline-offset-2 hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-status-error/20"
              data-testid="mount-open-problems"
              @click="showProblems"
            >
              Problems
            </button>
          </li>
        </template>
      </ul>
    </div>

    <button
      v-if="isMounted"
      type="button"
      :disabled="simStore.isEditingLocked"
      :title="
        simStore.isEditingLocked
          ? 'Stop the simulation to edit'
          : model.screwed
            ? 'Take it off, with everything on it, and put it on the table (or drag it off with Alt held)'
            : 'Lift it off and place it next to the board (or drag it off with Alt held)'
      "
      class="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full border border-skema-border bg-skema-panel px-2.5 text-xs font-medium text-skema-text transition-colors hover:bg-skema-subtle focus:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-45"
      data-testid="mount-unmount"
      @click="unmount"
    >
      <IconUnplug class="size-4 text-skema-muted" aria-hidden="true" />
      <span>Unmount</span>
    </button>
  </section>
</template>
