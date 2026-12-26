import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMockPlatform, PlatformKey } from '@skema/ui'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'
import RunDock from './RunDock.vue'

function mountDock() {
  return mount(TooltipProvider, {
    slots: { default: RunDock },
    global: { provide: { [PlatformKey as symbol]: createMockPlatform() } },
  })
}

describe('RunDock', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('steps, changes speed, locks editing while paused, and unlocks on Stop', async () => {
    const project = useProjectStore()
    const sim = useSimulationStore()
    project.run('add_part', { id: 'uno-1', partId: 'uno', name: 'Uno 1' })
    const wrapper = mountDock()
    const wire = () => wrapper.get('button[aria-label="Wire"]')
    expect(wrapper.find('button[aria-label="Stop simulation"]').exists()).toBe(false)
    expect(wire().attributes('disabled')).toBeUndefined()

    await wrapper.get('select[aria-label="Simulation speed"]').setValue('2')
    expect(sim.speed).toBe(2)
    await wrapper.get('button[aria-label="Step simulation"]').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.get('[aria-label="Simulation clock"]').text()).toBe('00:00.001')
    })
    expect(wire().attributes('disabled')).toBeDefined()
    expect(wrapper.find('button[aria-label="Resume simulation"]').exists()).toBe(true)

    await wrapper.get('button[aria-label="Stop simulation"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[aria-label="Simulation clock"]').text()).toBe('00:00.000')
    expect(wire().attributes('disabled')).toBeUndefined()
  })

  it('picks a tool and deletes the selection', async () => {
    const project = useProjectStore()
    const editor = useEditorStore()
    project.run('add_part', { id: 'uno-1', partId: 'uno', name: 'Uno 1' })
    const wrapper = mountDock()
    await wrapper.get('button[aria-label="Move"]').trigger('click')
    expect(editor.activeTool).toBe('move')

    const remove = wrapper.get('button[aria-label="Delete selected"]')
    expect(remove.attributes('disabled')).toBeDefined()
    editor.selectPart('uno-1')
    await wrapper.vm.$nextTick()
    await remove.trigger('click')
    expect(project.project.parts).toEqual([])
  })

  it('says how fast it really runs when the computer cannot keep up', async () => {
    const sim = useSimulationStore()
    const wrapper = mountDock()
    sim.status = 'running'
    sim.speed = 2
    sim.realTimeRatio = 0.7
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="run-behind"]').text()).toBe('runs at 0.7×')
  })
})
