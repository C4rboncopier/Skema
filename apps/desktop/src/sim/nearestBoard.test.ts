import { partCatalog } from '@skema/parts'
import type { PartInstance } from '@skema/project-format'
import { describe, expect, it } from 'vitest'
import { nearestBoards } from './nearestBoard'

const part = (id: string, partId: string) => ({ id, partId }) as PartInstance
const net = (...pins: string[]) => ({
  pins: pins.map((pin) => {
    const [partInstanceId, pinId] = pin.split('.') as [string, string]
    return { partInstanceId, pinId }
  }),
})
const parts = [
  part('a', 'uno'),
  part('b', 'uno'),
  part('driver', 'driver_a4988'),
  part('motor', 'stepper_nema17'),
]

describe('nearestBoards', () => {
  it('follows signal wires through other parts, not the supply', () => {
    const nets = [
      net('a.D2', 'driver.STEP'),
      net('driver.1A', 'motor.A1'),
      net('a.5V', 'b.5V', 'driver.VDD'),
      net('a.GND_1', 'b.GND_1', 'driver.GND_1'),
    ]
    const found = nearestBoards(['a', 'b'], parts, nets, partCatalog)
    expect(Object.fromEntries(found)).toEqual({ a: 'a', b: 'b', driver: 'a', motor: 'a' })
  })

  it('takes the nearer of two linked boards, and leaves out what both reach together', () => {
    const nets = [net('a.D1', 'b.D0'), net('b.D2', 'driver.STEP'), net('a.D9', 'b.D9', 'motor.A1')]
    const found = nearestBoards(['a', 'b'], parts, nets, partCatalog)
    expect(found.get('driver')).toBe('b')
    expect(found.has('motor')).toBe(false)
  })
})
