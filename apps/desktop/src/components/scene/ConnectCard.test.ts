import { beforeEach, describe, expect, it } from 'vitest'
import { config, mount } from '@vue/test-utils'
import { createMockPlatform, PlatformKey } from '@skema/ui'
import { createPinia, setActivePinia } from 'pinia'
import { useConnectStore } from '@/stores/connect'
import { useProjectStore } from '@/stores/project'
import ConnectSection from '../inspector/ConnectSection.vue'
import ConnectCard from './ConnectCard.vue'

config.global.provide = { [PlatformKey as symbol]: createMockPlatform() }

const at = (x: number) => ({ position: [x, 0, 0], rotation: [0, 0, 0, 1], scale: 1 })

describe('asking to connect parts that fit', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const { run } = useProjectStore()
    run('add_part', { id: 'u', partId: 'uno', name: 'Uno 1', transform: at(0) })
    run('add_part', { id: 'r', partId: 'shield_relay_4ch', name: 'Relays', transform: at(0.4) })
  })
  const shield = () => useProjectStore().project.parts.find((p) => p.id === 'r')!

  it('asks once the shield is put down next to the board, and mounts it with one undo step', async () => {
    const project = useProjectStore()
    const card = mount(ConnectCard)
    useConnectStore().putDown('r')
    await card.vm.$nextTick()
    expect(card.find('[data-testid="connect-card"]').exists()).toBe(false)

    project.run('move_part', { id: 'r', transform: at(0.08) })
    useConnectStore().putDown('r')
    await card.vm.$nextTick()
    expect(card.text()).toContain('Connect Relays to Uno 1?')
    await card.get('[data-testid="connect-yes"]').trigger('click')
    expect(shield().mount).toEqual({ hostId: 'u', header: 'arduino_r3' })
    expect(card.find('[data-testid="connect-card"]').exists()).toBe(false)
    project.undo()
    expect(shield().mount).toBeUndefined()
    expect(shield().transform.position[0]).toBe(0.08)
  })

  it('does not ask again after "Not now", but the inspector still offers it', async () => {
    const project = useProjectStore()
    const connect = useConnectStore()
    project.run('move_part', { id: 'r', transform: at(0.08) })
    connect.putDown('r')
    const card = mount(ConnectCard)
    await card.get('[data-testid="connect-no"]').trigger('click')
    connect.putDown('r')
    connect.putDown('u')
    await card.vm.$nextTick()
    expect(card.find('[data-testid="connect-card"]').exists()).toBe(false)

    const section = mount(ConnectSection, { props: { part: shield() } })
    await section.get('button').trigger('click')
    expect(shield().mount?.hostId).toBe('u')
  })
})
