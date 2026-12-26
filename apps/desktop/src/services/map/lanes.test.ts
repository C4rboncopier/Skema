import { describe, expect, it } from 'vitest'
import { lanePath, levelOf, ticksBetween } from './lanes'

const at = (...points: [number, number | null][]) =>
  points.map(([t, value]) => ({ t: BigInt(t), value }))

describe('levelOf', () => {
  it('turns a reading into a height between 0 and 1', () => {
    expect(levelOf({ label: 'HIGH', tone: 'high' })).toBe(1)
    expect(levelOf({ label: 'LOW', tone: 'low' })).toBe(0)
    expect(levelOf({ label: 'LOW', tone: 'floating' })).toBe(0)
    expect(levelOf({ label: 'FLOAT', tone: 'floating' })).toBeNull()
    expect(levelOf({ label: 'PWM 40 %', tone: 'pwm' })).toBe(0.4)
    expect(levelOf({ label: '2.50 V', tone: 'analog' })).toBe(0.5)
    expect(levelOf({ label: 'ADC 2048', tone: 'analog' })).toBe(0.5)
    expect(levelOf(null)).toBeNull()
  })
})

describe('lanePath', () => {
  it('draws steps, starting with the value before the window', () => {
    expect(lanePath(at([0, 0], [50, 1], [75, 0]), 25n, 125n, 100, 10)).toBe('M0 10H25V0H50V10H100')
  })

  it('stops at the end of the recording', () => {
    expect(lanePath(at([0, 1]), 0n, 100n, 100, 10, 60n)).toBe('M0 0H60')
  })

  it('leaves a gap where nothing is known', () => {
    expect(lanePath(at([20, 1], [40, null], [60, 0]), 0n, 100n, 100, 10)).toBe('M20 0H40M60 10H100')
  })

  it('stays small when thousands of changes share the window', () => {
    const many = Array.from({ length: 20_000 }, (_, i) => [i, i % 2] as [number, number])
    const path = lanePath(at(...many), 0n, 20_000n, 200, 10)
    expect(path.length).toBeLessThan(200 * 24)
  })
})

describe('ticksBetween', () => {
  it('picks round steps', () => {
    expect(ticksBetween(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10])
    expect(ticksBetween(29, 61, 4)).toEqual([30, 40, 50, 60])
  })
})
