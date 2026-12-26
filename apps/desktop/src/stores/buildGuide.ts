import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { buildGuide, type BuildStep } from '@/services/build/buildGuide'
import { useEditorStore } from './editor'
import { useProjectStore } from './project'

const KEY = 'skema.build.v1'
/** Projects whose ticks are kept, newest last. */
const MAX_PROJECTS = 50

function readAll(): Record<string, string[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    if (!raw || typeof raw !== 'object') return {}
    return Object.fromEntries(
      Object.entries(raw).filter(
        ([, ids]) => Array.isArray(ids) && ids.every((id) => typeof id === 'string'),
      ),
    )
  } catch {
    return {}
  }
}

/** "Build it for real": the shopping list and steps of the open project, and what is done. */
export const useBuildGuideStore = defineStore('buildGuide', () => {
  const projectStore = useProjectStore()
  const editor = useEditorStore()

  const open = ref(false)
  const ticked = ref<ReadonlySet<string>>(new Set())
  const guide = computed(() =>
    buildGuide({
      name: projectStore.project.name,
      parts: projectStore.parts,
      wires: projectStore.wires,
    }),
  )
  const doneCount = computed(() => guide.value.steps.filter((s) => ticked.value.has(s.id)).length)
  const isDone = (id: string) => ticked.value.has(id)

  watch(
    () => projectStore.project.id,
    (id) => (ticked.value = new Set(readAll()[id] ?? [])),
    { immediate: true, flush: 'sync' },
  )

  function save(next: ReadonlySet<string>) {
    ticked.value = next
    const all = readAll()
    delete all[projectStore.project.id]
    if (next.size > 0) all[projectStore.project.id] = [...next]
    const kept = Object.entries(all).slice(-MAX_PROJECTS)
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)))
    } catch {
      // Storage full or blocked: the ticks last until the app closes.
    }
  }

  /** Lights the wire or part of a step in the scene. */
  function show(step: BuildStep) {
    if (step.wireId) editor.selectWire(step.wireId)
    else editor.selectPart(step.id)
  }

  function toggle(step: BuildStep) {
    const next = new Set(ticked.value)
    const done = !next.delete(step.id)
    if (done) next.add(step.id)
    save(next)
    if (!done) return
    const { steps } = guide.value
    const following = steps.slice(steps.indexOf(step) + 1).find((s) => !next.has(s.id))
    if (following) show(following)
  }

  const reset = () => save(new Set())

  return { open, guide, doneCount, isDone, show, toggle, reset }
})
