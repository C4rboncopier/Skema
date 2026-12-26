<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePlatform } from '@skema/ui'
import { IconCheck, IconClose } from '@/icons'
import IconButton from '@/components/shell/IconButton.vue'
import PillTabs from '@/components/shell/PillTabs.vue'
import { guideCsv, guidePage, STEP_GROUPS } from '@/services/build/buildGuide'
import { useBuildGuideStore } from '@/stores/buildGuide'
import { useProjectStore } from '@/stores/project'
import { useToastsStore } from '@/stores/toasts'

/** Shopping list and steps to build the project on a real table, beside the 3D scene. */
const store = useBuildGuideStore()
const project = useProjectStore()
const toasts = useToastsStore()
const platform = usePlatform()

const tab = ref<'steps' | 'shopping'>('steps')
const TABS = [
  { id: 'steps', label: 'Steps' },
  { id: 'shopping', label: 'Shopping list' },
] as const
const groups = computed(() =>
  STEP_GROUPS.map((g) => ({
    ...g,
    steps: store.guide.steps.filter((s) => s.kind === g.kind),
  })).filter((g) => g.steps.length > 0),
)

async function save(kind: 'csv' | 'html') {
  const name = project.project.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Project'
  const path = await platform.saveFileDialog({
    title: kind === 'csv' ? 'Save as spreadsheet' : 'Save a page to print',
    defaultPath: `${name}, parts and steps.${kind}`,
    filters: [{ name: kind === 'csv' ? 'CSV' : 'Web page', extensions: [kind] }],
  })
  if (!path) return
  const text = kind === 'csv' ? guideCsv(project.project) : guidePage(project.project)
  try {
    await platform.writeTextFile(path, text)
    toasts.show('Saved.', 'success')
  } catch (error) {
    toasts.show(`Could not save the file: ${String(error)}`, 'error')
  }
}
</script>

<template>
  <aside
    v-if="store.open"
    aria-label="Build it for real"
    data-testid="build-guide"
    class="fixed top-17 bottom-3 left-3 z-40 flex w-[348px] flex-col overflow-hidden rounded-xl border border-skema-border bg-skema-panel shadow-float"
  >
    <header class="flex items-start justify-between gap-2 px-4 pt-3.5 pb-1">
      <div class="min-w-0">
        <h2 class="text-[16px] font-[650]">Build it for real</h2>
        <p class="text-[13px] text-skema-muted tabular-nums">
          {{ store.doneCount }} of {{ store.guide.steps.length }} steps done
        </p>
      </div>
      <IconButton label="Close" side="bottom" @click="store.open = false"><IconClose /></IconButton>
    </header>
    <div class="px-3 py-1.5"><PillTabs v-model="tab" :tabs="TABS" label="Build guide" /></div>

    <p
      v-if="store.guide.steps.length === 0"
      class="flex-1 px-4 py-3 text-[13.5px] text-skema-muted"
    >
      Add parts and wire them first. The list and the steps are made from your project.
    </p>

    <div v-else-if="tab === 'steps'" class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
      <section v-for="group in groups" :key="group.kind" :aria-label="group.title">
        <h3 class="px-2 pt-3 pb-1 text-[13.5px] font-semibold">{{ group.title }}</h3>
        <ul>
          <li
            v-for="step in group.steps"
            :key="step.id"
            class="flex items-start gap-1 rounded-lg transition-colors hover:bg-skema-subtle"
          >
            <button
              type="button"
              role="checkbox"
              :aria-checked="store.isDone(step.id)"
              :aria-label="`Done: ${step.text}`"
              class="flex size-8 shrink-0 items-center justify-center"
              @click="store.toggle(step)"
            >
              <span
                :class="[
                  'flex size-[17px] items-center justify-center rounded-full border-2 transition-colors',
                  store.isDone(step.id)
                    ? 'border-brand bg-brand text-on-ink'
                    : 'border-skema-border-strong',
                ]"
              >
                <IconCheck v-if="store.isDone(step.id)" class="size-3.5" :stroke-width="3" />
              </span>
            </button>
            <button
              type="button"
              class="min-w-0 flex-1 py-1.5 pr-2 text-left text-[13.5px] leading-snug"
              :class="store.isDone(step.id) && 'text-skema-muted line-through'"
              @click="store.show(step)"
            >
              {{ step.text
              }}<span v-if="step.color" class="text-skema-muted"
                >, {{ step.color.toLowerCase() }} wire</span
              >
            </button>
          </li>
        </ul>
      </section>
      <button
        v-if="store.doneCount > 0"
        type="button"
        class="mt-2 ml-2 h-8 rounded-full px-3 text-[13px] font-medium text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
        @click="store.reset()"
      >
        Start over
      </button>
    </div>

    <div v-else class="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
      <table class="w-full text-[13.5px]">
        <thead class="sr-only">
          <tr>
            <th>Part</th>
            <th>Quantity</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in store.guide.shopping"
            :key="`${row.partId}-${row.detail}`"
            class="border-b border-skema-border last:border-0"
          >
            <td class="py-2 pr-2 leading-snug">
              {{ row.name }}
              <span v-if="row.detail" class="block text-[13px] text-skema-muted">{{
                row.detail
              }}</span>
            </td>
            <td class="py-2 text-right font-semibold tabular-nums">{{ row.quantity }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="flex gap-2 border-t border-skema-border p-3">
      <button
        type="button"
        class="h-8 flex-1 rounded-full border border-skema-border-strong text-[13px] font-medium transition-colors hover:bg-skema-subtle"
        @click="save('html')"
      >
        Page to print
      </button>
      <button
        type="button"
        class="h-8 flex-1 rounded-full border border-skema-border-strong text-[13px] font-medium transition-colors hover:bg-skema-subtle"
        @click="save('csv')"
      >
        Spreadsheet
      </button>
    </footer>
  </aside>
</template>
