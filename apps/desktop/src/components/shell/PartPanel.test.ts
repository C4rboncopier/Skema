import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMockPlatform, PlatformKey } from '@skema/ui'
import type { PartInstance } from '@skema/project-format'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import PartPanel from './PartPanel.vue'

/** The menu's items are drawn in place, so a test can press them without opening it. */
const passthrough = { template: '<div><slot /></div>' }
const show = (part: PartInstance) =>
  mount(PartPanel, {
    props: { part },
    global: {
      provide: { [PlatformKey as symbol]: createMockPlatform() },
      stubs: {
        DropdownMenu: passthrough,
        DropdownMenuTrigger: passthrough,
        DropdownMenuContent: passthrough,
        DropdownMenuShortcut: true,
        DropdownMenuItem: {
          emits: ['select'],
          template: '<div role="menuitem" @click="$emit(\'select\')"><slot /></div>',
        },
      },
    },
  })

describe('PartPanel', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('renames part via the header, reverts empty names, warns on duplicates, and undoes', async () => {
    const store = useProjectStore()
    store.run('add_part', { id: 'led-1', partId: 'led_5mm', name: 'LED 1' })
    store.run('add_part', { id: 'led-2', partId: 'led_5mm', name: 'LED 2' })

    const wrapper = show(store.project.parts[1]!)

    const nameInput = wrapper.get<HTMLInputElement>('input[aria-label="Part name"]')
    // Empty name reverts to old value
    await nameInput.setValue('   ')
    await nameInput.trigger('blur')
    expect(store.project.parts[1]?.name).toBe('LED 2')
    expect(nameInput.element.value).toBe('LED 2')

    // Duplicate name is allowed but shows amber warning
    await nameInput.setValue('LED 1')
    await nameInput.trigger('blur')
    expect(store.project.parts[1]?.name).toBe('LED 1')
    await wrapper.setProps({ part: store.project.parts[1]! })
    expect(wrapper.text()).toContain('Another part is called LED 1')

    store.undo()
    expect(store.project.parts[1]?.name).toBe('LED 2')
  })

  it('duplicates 2 cm to the side as LED 2 and deletes from the menu, with undo', async () => {
    const project = useProjectStore()
    const editor = useEditorStore()
    project.run('add_part', {
      id: 'led-1',
      partId: 'led_5mm',
      name: 'LED 1',
      transform: { position: [0.02, 0, 0.01], rotation: [0, 0, 0, 1], scale: 1 },
    })
    project.run('set_part_property', { id: 'led-1', key: 'color', value: 'green' })
    editor.selectPart('led-1')
    const wrapper = show(project.project.parts[0]!)
    const item = (text: string) =>
      wrapper.findAll('[role="menuitem"]').find((i) => i.text().startsWith(text))!

    await item('Duplicate').trigger('click')
    expect(project.project.parts).toHaveLength(2)
    const copy = project.project.parts[1]!
    expect(copy.name).toBe('LED 2')
    expect(copy.transform.position[0]).toBeCloseTo(0.04, 6)
    expect(copy.properties.color).toBe('green')
    expect(editor.selectedPartId).toBe(copy.id)
    project.undo()
    expect(project.project.parts).toHaveLength(1)

    await item('Delete').trigger('click')
    expect(project.project.parts).toHaveLength(0)
    expect(editor.selectedPartId).toBeNull()
    project.undo()
    expect(project.project.parts).toHaveLength(1)
  })
})
