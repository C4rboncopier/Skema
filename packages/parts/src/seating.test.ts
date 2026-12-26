import { describe, expect, it } from 'vitest'
import { seatPart, type PlacedBreadboardRef } from './breadboard'

const yaw = (deg: number) => (deg * Math.PI) / 180
const board = (deg: number): PlacedBreadboardRef => ({
  id: 'bb',
  partId: 'breadboard_400',
  position: [0, 0, 0],
  rotation: [0, Math.sin(yaw(deg) / 2), 0, Math.cos(yaw(deg) / 2)],
})

describe('seatPart', () => {
  it('puts the legs in the nearest holes when the part was let go between them', () => {
    const seat = seatPart({
      partId: 'led_5mm',
      worldPosition: [0.005, 0.0085, 0.01],
      yawRad: 0,
      breadboards: [board(0)],
    })!
    expect(seat.match.contacts).toHaveLength(2)
    expect(seat.yawRad).toBe(0)
    expect(Math.hypot(seat.position[0] - 0.005, seat.position[2] - 0.01)).toBeLessThan(0.0019)
  })

  it('squares the part up with a turned board', () => {
    const seat = seatPart({
      partId: 'resistor',
      worldPosition: [0.005, 0.0085, 0.01],
      yawRad: yaw(100),
      breadboards: [board(20)],
    })!
    expect(seat.match.contacts).toHaveLength(2)
    expect((seat.yawRad * 180) / Math.PI).toBeCloseTo(110, 3)
  })

  it('leaves a part alone that is lifted off the board or beside it', () => {
    const base = { partId: 'led_5mm', yawRad: 0, breadboards: [board(0)] }
    expect(seatPart({ ...base, worldPosition: [0, 0.06, 0] })).toBeNull()
    expect(seatPart({ ...base, worldPosition: [0.3, 0.0085, 0] })).toBeNull()
  })
})
