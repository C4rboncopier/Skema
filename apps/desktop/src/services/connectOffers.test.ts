import { partCatalog } from '@skema/parts'
import type { PartInstance, Wire } from '@skema/project-format'
import { describe, expect, it } from 'vitest'
import { connectOffersFor, isNear } from './connectOffers'

const part = (
  id: string,
  partId: string,
  x = 0,
  extra: Partial<PartInstance> = {},
): PartInstance => ({
  ...{ id, partId, name: id, properties: {}, pinLabels: {} },
  transform: { position: [x, 0, 0], rotation: [0, 0, 0, 1], scale: 1 },
  ...extra,
})
const wire = (from: string, to: string): Wire => {
  const end = (text: string) => {
    const [partInstanceId, pinId] = text.split('.') as [string, string]
    return { partInstanceId, pinId }
  }
  return { id: `${from}-${to}`, from: end(from), to: end(to), color: '#000000', bends: [] }
}
const offers = (id: string, parts: PartInstance[], wires: Wire[] = []) =>
  connectOffersFor(id, { parts, wires }, partCatalog)

describe('boards that fit on each other', () => {
  const shield = (x = 0.1) => part('Relays', 'shield_relay_4ch', x)
  it('are offered from both sides, with the same step', () => {
    const parts = [part('Uno', 'uno'), shield()]
    const [fromShield] = offers('Relays', parts)
    expect(fromShield).toMatchObject({
      question: 'Connect Relays to Uno?',
      detail: 'It plugs onto the headers, no wires needed.',
      otherId: 'Uno',
    })
    expect(fromShield!.step).toEqual({
      name: 'mount_part',
      input: { id: 'Relays', hostId: 'Uno', header: 'arduino_r3' },
    })
    expect(offers('Uno', parts)[0]).toMatchObject({ step: fromShield!.step, otherId: 'Relays' })
  })

  it('are not offered when they sit already, do not fit, or the header is taken', () => {
    const mount = { hostId: 'Uno', header: 'arduino_r3' }
    expect(offers('Relays', [part('Uno', 'uno'), { ...shield(), mount }])).toEqual([])
    expect(offers('Relays', [part('Pi', 'pi5'), shield()])).toEqual([])
    const top = part('Top', 'shield_sensor_v5', 0, { mount })
    expect(offers('Relays', [part('Uno', 'uno'), top, shield()])).toEqual([])
  })

  it('stack on a shield with sockets that sits on a board, not on a loose one', () => {
    const motor = part('Motor', 'shield_motor_l293d', 0)
    expect(offers('Relays', [motor, shield()])).toEqual([])
    const on = { ...motor, mount: { hostId: 'Uno', header: 'arduino_r3' } }
    expect(offers('Relays', [part('Uno', 'uno'), on, shield()]).map((o) => o.otherId)).toEqual([
      'Motor',
    ])
  })

  it('come nearest first', () => {
    const parts = [part('Far', 'uno', 0.6), part('Close', 'uno', 0.2), shield()]
    expect(offers('Relays', parts).map((o) => o.otherId)).toEqual(['Close', 'Far'])
  })
})

describe('plugs that fit a socket', () => {
  it('a 28BYJ-48 plugs into a ULN2003 board with five wires', () => {
    const parts = [part('Driver', 'driver_uln2003_mini'), part('Motor', 'stepper_28byj48', 0.1)]
    const [offer] = offers('Motor', parts)
    expect(offer).toMatchObject({
      question: 'Connect Motor to Driver?',
      detail: 'Its plug goes in with 5 wires.',
    })
    const { name, input } = offer!.step as {
      name: string
      input: { steps: { name: string; input: Wire }[] }
    }
    expect(name).toBe('batch')
    expect(input.steps.map((s) => [s.name, s.input.from.pinId, s.input.to.pinId])).toEqual([
      ['add_wire', 'A', 'OUTA'],
      ['add_wire', 'B', 'OUTB'],
      ['add_wire', 'C', 'OUTC'],
      ['add_wire', 'D', 'OUTD'],
      ['add_wire', 'COM', 'COM'],
    ])
    expect(new Set(input.steps.map((s) => s.input.id)).size).toBe(5)
  })

  it('takes the first free socket and names it', () => {
    const parts = [part('Shield', 'shield_cnc_v3'), part('Motor', 'stepper_nema17', 0.1)]
    expect(offers('Motor', parts)[0]!.question).toBe('Connect Motor to axis X of Shield?')
    const taken = [wire('Shield.X_A1', 'Other.A1')]
    expect(offers('Motor', parts, taken)[0]!.question).toBe('Connect Motor to axis Y of Shield?')
  })

  it('is not offered for a motor with a wire, or another kind of plug', () => {
    const parts = [part('Driver', 'driver_a4988'), part('Motor', 'stepper_nema17', 0.1)]
    expect(offers('Motor', parts, [wire('Motor.A1', 'Uno.D2')])).toEqual([])
    expect(offers('Small', [parts[0]!, part('Small', 'stepper_28byj48')])).toEqual([])
  })

  it('knows the servos and the servo board', () => {
    for (const id of ['servo_sg90', 'servo_mg996r', 'servo_360']) {
      const parts = [part('Board', 'driver_pca9685'), part('Servo', id, 0.1)]
      expect(offers('Board', parts)[0]!.question).toBe('Connect Servo to channel 0 of Board?')
    }
  })
})

it('asks by itself only for parts that are close', () => {
  const near = (x: number) => {
    const parts = [part('Uno', 'uno'), part('Relays', 'shield_relay_4ch', x)]
    return isNear(offers('Relays', parts)[0]!)
  }
  expect(near(0.09)).toBe(true)
  expect(near(0.4)).toBe(false)
})

describe('pieces of a robot arm', () => {
  it('are offered one after the other, on a gearbox that still lies on the table', () => {
    const gear = part('Gear', 'gearbox_nema17_4to1')
    const [offer] = offers('Motor', [gear, part('Motor', 'stepper_nema17', 0.1)])
    expect(offer).toMatchObject({
      question: 'Connect Motor to Gear?',
      detail: 'It is screwed on and moves along.',
      step: { name: 'mount_part', input: { id: 'Motor', hostId: 'Gear', header: 'nema17' } },
    })
    expect(isNear(offer!)).toBe(true)
    const wanted = (id: string, a: string, b: string) =>
      offers(id, [part('A', a), part('B', b, 0.05)]).map((o) => o.question)
    expect(wanted('B', 'arm_base', 'gearbox_nema17_4to1')).toEqual(['Connect B to A?'])
    expect(wanted('B', 'gearbox_nema17_4to1', 'arm_fore_120')).toEqual(['Connect B to A?'])
    expect(wanted('A', 'arm_magnet_holder', 'arm_fore_120')).toEqual(['Connect A to B?'])
    expect(wanted('B', 'arm_magnet_holder', 'electromagnet')).toEqual(['Connect B to A?'])
    expect(wanted('B', 'arm_base', 'arm_fore_120')).toEqual([])
    expect(wanted('B', 'arm_magnet_holder', 'steel_disc')).toEqual([])
  })
  it('wire a closed arm at its base, all three joints at once, and never a joint inside it', () => {
    const base = part('Arm', 'arm_closed_base')
    const mount = { hostId: 'Arm', header: 'arm_joint' }
    const joint = part('Joint', 'arm_joint_nema17', 0, { mount })
    const parts = [base, joint, part('Shield', 'shield_cnc_v3', 0.1)]
    expect(offers('Joint', parts)).toEqual([])
    const [offer] = offers('Arm', parts)
    expect(offer).toMatchObject({
      question: 'Connect Arm to Shield?',
      detail: 'Its 3 plugs go in with 12 wires.',
    })
    const input = offer!.step.input as { steps: { input: Wire }[] }
    const ends = input.steps.map(({ input: w }) => `${w.from.pinId} ${w.to.pinId}`)
    expect(ends[0]).toBe('J1_A1 X_A1')
    expect(ends[4]).toBe('J2_A1 Y_A1')
    expect(ends[11]).toBe('J3_B2 Z_B2')
    // One plug is in already: the others take the sockets that are left.
    const [rest] = offers('Arm', parts, [wire('Arm.J1_A1', 'Shield.X_A1')])
    expect(rest!.detail).toBe('Its 2 plugs go in with 8 wires.')
    // A joint that lies on the table is a motor like any other.
    expect(offers('Joint', [part('Joint', 'arm_joint_nema17'), parts[2]!])[0]!.question).toBe(
      'Connect Joint to axis X of Shield?',
    )
  })
})
