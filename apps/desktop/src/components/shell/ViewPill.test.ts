import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it } from 'vitest'
import { h } from 'vue'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useBubbles } from '@/composables/useBubbles'
import { useEditorStore } from '@/stores/editor'
import { useSimulationStore } from '@/stores/simulation'
import ViewPill from './ViewPill.vue'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

it('hides the bubbles of a run, but not the faults, and remembers it', async () => {
  const sim = useSimulationStore()
  sim.floatingBadges = [
    { id: 'a', partInstanceId: 'uno', pinId: 'D3', text: 'D3 LOW', tone: 'info' },
    { id: 'b', partInstanceId: 'led', pinId: 'anode', text: 'Burned out', tone: 'error' },
  ]
  const texts = () => useBubbles().value.map((b) => b.text)
  const pill = mount(TooltipProvider, { slots: { default: () => h(ViewPill) } })
  const button = () => pill.get('[data-testid="toggle-bubbles"]')

  expect(button().attributes('aria-label')).toBe('Hide bubbles')
  expect(texts()).toEqual(['D3 LOW', 'Burned out'])
  await button().trigger('click')
  expect(button().attributes('aria-label')).toBe('Show bubbles')
  expect(texts()).toEqual(['Burned out'])

  setActivePinia(createPinia())
  expect(useEditorStore().bubbles).toBe(false)
})
