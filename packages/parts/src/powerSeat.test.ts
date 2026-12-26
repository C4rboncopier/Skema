import { describe, expect, it } from 'vitest'
import { computeBreadboardContacts, seatPart, type QuatTuple } from './breadboard'

const flat: QuatTuple = [0, 0, 0, 1]

describe('the breadboard power supply', () => {
  for (const partId of ['breadboard_400', 'breadboard_830']) {
    const board = { id: 'bb', partId, position: [0, 0, 0] as [number, number, number], rotation: flat }
    it(`goes into both pairs of rails of ${partId}`, () => {
      for (const side of [-1, 1]) {
        // Let go near the end of the board, a little crooked and off, hanging over the edge.
        const x = side * (partId === 'breadboard_830' ? 0.09 : 0.049)
        const yaw = side < 0 ? Math.PI + 0.1 : 0.1
        const seat = seatPart({
          partId: 'psu_mb102',
          worldPosition: [x, 0.009, 0.001],
          yawRad: yaw,
          breadboards: [board],
          magnetRadiusM: 0.02,
        })
        expect(seat).not.toBeNull()
        const half = seat!.yawRad / 2
        const contacts = computeBreadboardContacts([
          board,
          {
            id: 'psu',
            partId: 'psu_mb102',
            position: seat!.position,
            rotation: [0, Math.sin(half), 0, Math.cos(half)],
          },
        ])
        const rail = (pin: string) =>
          contacts.find((c) => c.from.pinId === pin)?.to.pinId.replace(/\d+$/, '')
        expect(contacts.map((c) => c.from.pinId).sort()).toEqual([
          'GND_A',
          'GND_B',
          'VOUT_A',
          'VOUT_B',
        ])
        expect(rail('VOUT_A')).toMatch(/pos|\+/)
        expect(rail('VOUT_B')).toMatch(/pos|\+/)
        expect(rail('GND_A')).toMatch(/neg|-/)
        expect(rail('GND_B')).toMatch(/neg|-/)
      }
    })
  }

  it('leaves its DC socket out of the holes', () => {
    const contacts = computeBreadboardContacts([
      { id: 'bb', partId: 'breadboard_830', position: [0, 0, 0], rotation: flat },
      { id: 'psu', partId: 'psu_mb102', position: [0, 0.0085, 0], rotation: flat },
    ])
    expect(contacts.some((c) => c.from.pinId === 'DC_IN')).toBe(false)
  })
})
