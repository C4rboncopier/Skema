import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h, type Component } from 'vue'
import { createMockPlatform, PlatformKey } from '@skema/ui'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useBoardFiles } from '@/composables/useBoardFiles'
import type { SimPacketRow } from '@/sim/simTypes'
import { useEditorStore } from '@/stores/editor'
import { useNetworkStore } from '@/stores/network'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'
import MapStrip from './MapStrip.vue'
import SceneNotices from './SceneNotices.vue'
import SidePanel from './SidePanel.vue'

/** jsdom has no layout, so nothing is ever resized. */
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

function show(component: Component) {
  const Host = defineComponent({
    setup() {
      useBoardFiles()
      return () => h(component)
    },
  })
  return mount(TooltipProvider, {
    slots: { default: Host },
    global: { provide: { [PlatformKey as symbol]: createMockPlatform() } },
  })
}
const tabs = (wrapper: ReturnType<typeof show>) =>
  wrapper.findAll('[role="tab"]').map((t) => t.text())

const row = (seq: number, real: boolean): SimPacketRow => ({
  seq,
  sentNs: 0n,
  deliveredNs: 1n,
  from: 'a',
  to: 'b',
  type: 'HTTP',
  summary: '',
  size: 1,
  retransmits: 0,
  detail: { real },
})

describe('side panel', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('follows the selection: overview, a board with its code, a part with its settings', async () => {
    const project = useProjectStore()
    const editor = useEditorStore()
    project.run('add_part', { id: 'uno-1', partId: 'uno', name: 'Uno' })
    project.run('add_part', { id: 'dht-1', partId: 'dht22', name: 'Air' })
    const wrapper = show(SidePanel)
    expect(wrapper.text()).toContain('Overview')

    editor.selectPart('uno-1')
    await wrapper.vm.$nextTick()
    expect(tabs(wrapper)).toContain('Code')
    expect(wrapper.find('[data-testid="board-code"]').exists()).toBe(true)
    expect(wrapper.get('button[aria-label="Compile"]')).toBeTruthy()

    editor.selectPart('dht-1')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="board-code"]').exists()).toBe(false)
    expect(wrapper.get<HTMLInputElement>('input[aria-label="Part name"]').element.value).toBe('Air')
  })

  it('gives a Pi main.py, the Python editor and a terminal, and no Compile', async () => {
    const project = useProjectStore()
    const editor = useEditorStore()
    project.run('add_part', { id: 'pi-1', partId: 'pi4b', name: 'Pi 4' })
    const wrapper = show(SidePanel)
    expect(project.project.files.some((f) => f.path === 'pi-1/main.py')).toBe(true)

    editor.selectPart('pi-1')
    await wrapper.vm.$nextTick()
    expect(tabs(wrapper)).toContain('Terminal')
    expect(wrapper.find('button[aria-label="Compile"]').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'MonacoCodeEditor' }).props('language')).toBe('python')

    editor.openPartTab('terminal')
    await wrapper.vm.$nextTick()
    expect(wrapper.findComponent({ name: 'PiTerminalPanel' }).exists()).toBe(true)
  })
})

describe('strip', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('starts with the live map and opens messages, timeline, plot and checks', async () => {
    const editor = useEditorStore()
    const wrapper = show(MapStrip)
    expect(tabs(wrapper)).toEqual(['Live map', 'Timeline', 'Messages', 'Plot', 'Checks'])
    expect(wrapper.find('[data-testid="live-map"]').exists()).toBe(true)
    await wrapper.get('[data-testid="strip-messages"]').trigger('click')
    expect(wrapper.find('[aria-label="Network packets"]').exists()).toBe(true)
    await wrapper.get('[data-testid="strip-timeline"]').trigger('click')
    expect(wrapper.find('[data-testid="timeline"]').exists()).toBe(true)
    editor.setStripCollapsed(true)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false)
  })

  it('draws a station for a board and asks for one when there is none', async () => {
    const wrapper = show(MapStrip)
    expect(wrapper.text()).toContain('Add a board to start your map.')
    useProjectStore().run('add_part', { id: 'uno-1', partId: 'uno', name: 'My Uno' })
    await wrapper.vm.$nextTick()
    const station = wrapper.get('[data-station="uno-1"]')
    expect(station.attributes('aria-label')).toBe('My Uno')
    await station.trigger('click')
    expect(useEditorStore().selectedPartId).toBe('uno-1')
  })

  it('offers "Learn more" only for problems the help explains', async () => {
    const editor = useEditorStore()
    editor.setErcProblems([
      { id: 'erc:short_vcc_gnd:n1', severity: 'error', message: 'Short' },
      { id: 'erc:invalid_pin:n2', severity: 'error', message: 'Odd pin' },
    ])
    const wrapper = show(MapStrip)
    editor.openStrip('checks')
    await wrapper.vm.$nextTick()
    const rows = wrapper.findAll('[aria-label="Problems list"] li')
    expect(rows.map((r) => r.find('[data-testid="help-link"]').exists())).toEqual([true, false])
  })
})

describe('real internet notice', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('shows only while running with the switch on, counts real calls, opens the network', async () => {
    const wrapper = show(SceneNotices)
    const chip = () => wrapper.find('[data-testid="real-network-chip"]')
    expect(chip().exists()).toBe(false)
    useProjectStore().run('set_real_network', {
      enabled: true,
      defaultRoute: 'real',
      hosts: [],
      secretNames: [],
    })
    expect(chip().exists()).toBe(false)

    useSimulationStore().status = 'running'
    useNetworkStore().packets = [row(1, true), row(2, false), row(3, true)]
    await wrapper.vm.$nextTick()
    expect(chip().text()).toContain('2 calls')
    await chip().trigger('click')
    expect(useEditorStore().sidePanel).toBe('network')
  })
})

it('records a run while the strip shows something else', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  useEditorStore().openStrip('checks')
  show(MapStrip)
  expect(Object.keys(pinia.state.value)).toContain('systemMap')
})
