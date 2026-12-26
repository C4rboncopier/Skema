import { describe, expect, it } from 'vitest'
import type { PartInstance } from '@skema/project-format'
import { computeMountTargets, mountLinksOf } from './mountTargets'

function part(
  id: string,
  partId: string,
  name: string,
  extra: Partial<PartInstance> = {},
): PartInstance {
  return {
    id,
    partId,
    name,
    transform: { position: [0.1, 0, 0.2], rotation: [0, 0, 0, 1], scale: 1 },
    properties: {},
    ...extra,
  } as PartInstance
}

describe('computeMountTargets', () => {
  it('is empty for a part that is not an expansion board', () => {
    expect(computeMountTargets('led_5mm', [part('u', 'uno', 'Uno 1')])).toEqual([])
  })

  it('snaps a shield onto the free header of an Uno', () => {
    const [target] = computeMountTargets('shield_lcd_keypad', [part('u', 'uno', 'Uno 1')])
    expect(target).toMatchObject({ hostId: 'u', state: 'fits', header: 'arduino_r3' })
    expect(target!.pose.position[0]).toBeCloseTo(0.1)
    expect(target!.pose.position[1]).toBeGreaterThan(0.005)
    expect(target!.pose.position[2]).toBeCloseTo(0.2)
  })

  it('snaps a motor under a gearbox, and shows nothing red over other parts', () => {
    const parts = [part('g', 'gearbox_nema17_4to1', 'Gearbox'), part('u', 'uno', 'Uno 1')]
    const targets = computeMountTargets('stepper_nema17', parts)
    expect(targets).toMatchObject([{ hostId: 'g', state: 'fits', header: 'nema17' }])
    expect(targets[0]!.pose.position[1]).toBeCloseTo(-0.04)
  })

  it('marks a header that already holds a board as taken', () => {
    const parts = [
      part('u', 'uno', 'Uno 1'),
      part('s', 'shield_sensor_v5', 'Sensor shield', {
        mount: { hostId: 'u', header: 'arduino_r3' },
      }),
    ]
    const targets = computeMountTargets('shield_lcd_keypad', parts)
    expect(targets.find((t) => t.hostId === 'u')).toMatchObject({ state: 'taken' })
    expect(targets.find((t) => t.hostId === 's')).toMatchObject({
      state: 'blocked',
      tip: expect.stringContaining('Nothing can stack on the'),
    })
  })

  it('stacks on a shield with pass-through headers', () => {
    const parts = [
      part('u', 'uno', 'Uno 1'),
      part('s', 'shield_relay_4ch', 'Relay shield', {
        mount: { hostId: 'u', header: 'arduino_r3' },
      }),
    ]
    const targets = computeMountTargets('shield_lcd_keypad', parts)
    expect(targets.find((t) => t.hostId === 's')).toMatchObject({ state: 'fits' })
  })

  it('shows "This shield fits Uno and Mega" on a board it does not fit and puts it beside', () => {
    const [target] = computeMountTargets('shield_lcd_keypad', [part('p', 'pi4b', 'Pi 1')])
    expect(target).toMatchObject({
      hostId: 'p',
      state: 'wrong',
      tip: 'This shield fits Uno and Mega',
    })
    expect(target!.besidePosition[0]).toBeCloseTo(0.18)
  })

  it('leaves breadboards and other parts out so the shield places normally there', () => {
    const targets = computeMountTargets('shield_lcd_keypad', [
      part('b', 'breadboard_830', 'Breadboard 1'),
      part('l', 'led_5mm', 'LED 1'),
    ])
    expect(targets).toEqual([])
  })
})

describe('mountLinksOf', () => {
  it('lists the mounted boards with their host', () => {
    const parts = [
      part('u', 'uno', 'Uno'),
      part('s', 'shield_proto', 'Proto', { mount: { hostId: 'u', header: 'arduino_r3' } }),
    ]
    expect(mountLinksOf(parts)).toEqual([{ id: 's', hostId: 'u' }])
  })
})
