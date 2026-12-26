<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePlatform } from '@skema/ui'
import {
  IconCable,
  IconCheck,
  IconDown,
  IconRight,
  IconCode,
  IconBoard,
  IconSliders,
  IconUndo,
  IconWarning,
  IconCompile,
} from '@/icons'
import { Button } from '@/components/ui/button'
import PartPreview from '@/components/assistant/PartPreview.vue'
import { useAssistantStore } from '@/stores/assistant'
import { useCustomPartDraftsStore } from '@/stores/customPartDrafts'
import type { ChatEntry, ProposedStep, StepKind } from '@/types/assistant'

/** The proposed change card of Suggest mode (steps 6.3, 6.4, 6.6). */
const props = defineProps<{ entry: ChatEntry }>()
const platform = usePlatform()
const assistant = useAssistantStore()
const openDiff = ref<string | null>(null)
const drafts = useCustomPartDraftsStore()

/** The part drafts this card is about, newest version, one preview each. */
const previewDrafts = computed(() => {
  const ids = new Set(
    props.entry.proposal?.steps.map((s) => s.partId).filter((id): id is string => !!id),
  )
  return [...ids].map((id) => drafts.get(id)).filter((d) => d !== null)
})

const ICONS: Record<StepKind, typeof IconBoard> = {
  part: IconBoard,
  wire: IconCable,
  code: IconCode,
  setting: IconSliders,
  other: IconCompile,
}

function selectedCount(): number {
  return props.entry.proposal?.steps.filter((s) => s.selected).length ?? 0
}

function toggleDiff(step: ProposedStep) {
  openDiff.value = openDiff.value === step.id ? null : step.id
}
</script>

<template>
  <div
    v-if="entry.proposal"
    class="mt-2 rounded-lg border border-skema-border bg-skema-panel"
    data-testid="change-card"
  >
    <div
      class="border-b border-skema-border px-3 py-1.5 text-[13.5px] font-semibold text-skema-text"
    >
      Proposed change
      <span v-if="entry.proposal.status === 'applied'" class="ml-1.5 font-medium text-status-run"
        >Applied</span
      >
      <span v-else-if="entry.proposal.status === 'undone'" class="ml-1">Undone</span>
      <span v-else-if="entry.proposal.status === 'discarded'" class="ml-1">Discarded</span>
    </div>
    <PartPreview v-for="d in previewDrafts" :key="d.partId" :draft="d" />
    <ul class="divide-y divide-skema-border">
      <li
        v-for="step in entry.proposal.steps"
        :key="step.id"
        class="px-3 py-1.5"
        data-testid="change-step"
      >
        <div class="flex items-center gap-2">
          <input
            v-if="entry.proposal.status === 'pending'"
            type="checkbox"
            :checked="step.selected"
            :disabled="step.locked"
            :aria-label="step.label"
            @change="assistant.toggleStep(entry.id, step.id)"
          />
          <IconCheck
            v-else-if="entry.proposal.status === 'applied'"
            class="size-4 text-status-run"
          />
          <component :is="ICONS[step.kind]" class="size-4 shrink-0 text-skema-muted" />
          <span
            :class="[
              'min-w-0 flex-1 text-[13px] leading-snug',
              entry.proposal.status === 'discarded'
                ? 'text-skema-muted line-through'
                : 'text-skema-text',
            ]"
          >
            {{ step.label }}
          </span>
          <button
            v-if="step.code"
            type="button"
            class="inline-flex items-center text-xs text-brand hover:underline"
            @click="toggleDiff(step)"
          >
            <component :is="openDiff === step.id ? IconDown : IconRight" class="size-3" />
            Diff
          </button>
        </div>
        <div
          v-if="step.code && openDiff === step.id"
          class="mt-1.5 grid grid-cols-2 gap-1.5"
          data-testid="code-diff"
        >
          <pre
            class="max-h-48 overflow-auto rounded bg-status-error/10 p-1.5 tabular-nums text-xs text-skema-text"
            >{{ step.code.before || '(new file)' }}</pre>
          <pre
            class="max-h-48 overflow-auto rounded bg-status-run-subtle p-1.5 tabular-nums text-xs text-skema-text"
            >{{ step.code.after }}</pre>
        </div>
      </li>
    </ul>

    <div
      v-for="warning in entry.proposal.warnings"
      :key="warning.message"
      class="flex items-start gap-1.5 border-t border-skema-border bg-status-warn/10 px-3 py-1.5 text-xs text-status-warn"
      data-testid="change-warning"
    >
      <IconWarning class="mt-0.5 size-4 shrink-0" />
      <span>{{ warning.message }}</span>
    </div>
    <p
      v-if="entry.proposal.error"
      class="border-t border-skema-border px-3 py-1.5 text-xs text-status-error"
      role="alert"
    >
      {{ entry.proposal.error }}
    </p>

    <div class="flex flex-wrap items-center gap-1.5 border-t border-skema-border px-3 py-2">
      <template v-if="entry.proposal.status === 'pending' || entry.proposal.status === 'applying'">
        <Button
          size="sm"
          :disabled="assistant.busy || entry.proposal.status === 'applying'"
          data-testid="apply-all"
          @click="void assistant.apply(platform, entry.id, true)"
        >
          {{ entry.proposal.steps.length > 1 ? 'Apply all' : 'Apply' }}
        </Button>
        <Button
          v-if="entry.proposal.steps.length > 1"
          size="sm"
          variant="outline"
          :disabled="
            assistant.busy || selectedCount() === 0 || entry.proposal.status === 'applying'
          "
          data-testid="apply-selected"
          @click="void assistant.apply(platform, entry.id, false)"
        >
          Apply selected
        </Button>
        <Button size="sm" variant="ghost" @click="assistant.discard(entry.id)">Discard</Button>
      </template>
      <Button
        v-else-if="entry.proposal.status === 'applied'"
        size="sm"
        variant="outline"
        data-testid="undo-applied"
        @click="void assistant.undoApplied(platform, entry.id)"
      >
        <IconUndo class="size-3.5" /> Undo (Ctrl+Z)
      </Button>
    </div>
  </div>
</template>
