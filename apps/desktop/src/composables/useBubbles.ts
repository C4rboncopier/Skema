import { computed } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useSimulationStore } from '@/stores/simulation'

/** The text bubbles over pins during a run. Switched off, only faults (red) still show. */
export function useBubbles() {
  const editor = useEditorStore()
  const sim = useSimulationStore()
  return computed(() =>
    editor.bubbles ? sim.floatingBadges : sim.floatingBadges.filter((b) => b.tone === 'error'),
  )
}
