import { describe, expect, it } from 'vitest'
import { gearAngles, motorStops, movedParts, MovingParts } from './mechanics'
import { mountedTransform, type MountablePart } from './mounting'
import type { PartManifest, PartMountSpec, PartSeat } from './types'

const part = (id: string, mount?: Partial<PartMountSpec>, seats?: PartSeat[], gear?: number) =>
  [
    id,
    {
      ...{ id, name: id, category: 'mechanics', fidelity: 'behavioural', pins: [] },
      ...(mount ? { mount: { header: '', headerPins: [], ...mount } } : {}),
      ...{ seats, gear },
    } as PartManifest,
  ] as const

/** Turns +Y to the front (+Z). */
const FRONT: [number, number, number, number] = [Math.SQRT1_2, 0, 0, Math.SQRT1_2]
const catalog = new Map([
  part('stand', undefined, [{ header: 'gear_face', origin: [0, 0.2, 0], rotation: FRONT }]),
  part(
    'gearbox',
    { header: 'gear_face', at: [0, 0.06, 0] },
    [
      { header: 'nema17', origin: [0, 0, 0] },
      { header: 'hub', origin: [0, 0.08, 0], turns: true },
    ],
    4,
  ),
  part('motor', { header: 'nema17', at: [0, 0.04, 0] }),
  // The arm lies along -Z on the table, which is up once it is on the front of the stand.
  part('arm', { header: 'hub', stops: [-30, 100] }, [
    { header: 'tool', origin: [0, 0, -0.1], rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], hangs: true },
  ]),
  part('holder', { header: 'tool', at: [0, 0.03, 0] }, [
    { header: 'magnet', origin: [0, 0, 0], rotation: [1, 0, 0, 0] },
  ]),
  part('electromagnet', { header: 'magnet' }),
  part('steel_disc'),
])

function build(): MountablePart[] {
  const parts: MountablePart[] = []
  const add = (id: string, hostId?: string) => {
    const spec = catalog.get(id)!.mount
    const host = parts.find((p) => p.id === hostId)
    const seat = host && catalog.get(host.partId)!.seats!.find((s) => s.header === spec!.header)
    const still = { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: 1 } as const
    parts.push({
      ...{ id, partId: id, name: id },
      transform: host ? mountedTransform(host, seat!, spec!.at) : still,
      ...(host ? { mount: { hostId: host.id, header: spec!.header } } : {}),
    })
  }
  add('stand')
  add('gearbox', 'stand')
  add('motor', 'gearbox')
  add('arm', 'gearbox')
  add('holder', 'arm')
  add('electromagnet', 'holder')
  return parts
}

const near = (a: readonly number[], b: readonly number[]) =>
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6))

describe('pieces on a motor', () => {
  it('sit on their seats: the face of the gearbox on the stand, the arm up, the holder hanging', () => {
    const at = new Map(build().map((p) => [p.id, p.transform]))
    near(at.get('gearbox')!.position, [0, 0.2, -0.06])
    near(at.get('motor')!.position, [0, 0.2, -0.1])
    near(at.get('arm')!.position, [0, 0.2, 0.02])
    near(at.get('holder')!.position, [0, 0.27, 0.02])
    near(at.get('holder')!.rotation, [0, 0, 0, 1])
  })

  it('leave everything alone while the motor stands still', () => {
    const parts = build()
    expect(movedParts(parts, catalog, gearAngles(parts, catalog, () => 0)).size).toBe(0)
  })

  it('turn a quarter of the motor, clockwise as seen from the front, and take along what is on them', () => {
    const parts = build()
    const angles = gearAngles(parts, catalog, (id) => (id === 'motor' ? 360 : 0))
    expect(angles.get('gearbox')).toBe(90)
    const moved = movedParts(parts, catalog, angles)
    expect([...moved.keys()].sort()).toEqual(['arm', 'electromagnet', 'holder'])
    // The arm now points to the right, and the holder still hangs straight down from its end.
    near(moved.get('holder')!.position, [0.1, 0.17, 0.02])
    near(moved.get('holder')!.rotation, [0, 0, 0, 1])
  })

  it('gives the stops of a piece as angles of its motor', () => {
    expect(motorStops(build(), catalog).get('motor')).toEqual([-120, 400])
  })
})

describe('steel on a magnet', () => {
  /** The magnet's face hangs at 25.5 cm over the table; the disc is 5 mm high. */
  const disc = (y: number, id = 'steel_disc'): MountablePart => ({
    ...{ id, partId: 'steel_disc', name: id },
    transform: { position: [0.005, y, 0.02], rotation: [0, 0, 0, 1], scale: 1 },
  })
  const run = (field: MovingParts, seconds: number, on: boolean, angleDeg = 0) => {
    for (let i = 0; i < Math.round(seconds * 100); i++) {
      field.step(0.01, (id) =>
        id === 'motor' ? { angleDeg } : id === 'electromagnet' ? { on } : undefined,
      )
    }
  }

  it('is left alone by a magnet that is off or too far away', () => {
    const near = new MovingParts([...build(), disc(0.249)], catalog)
    run(near, 0.1, false)
    expect(near.poses().steel_disc).toBeUndefined()
    const far = new MovingParts([...build(), disc(0.24)], catalog)
    run(far, 0.1, true)
    expect(far.poses().steel_disc).toBeUndefined()
  })

  it('goes to the magnet, travels with it and lies on the table after the magnet lets go', () => {
    const field = new MovingParts([...build(), disc(0.249)], catalog)
    run(field, 0.05, true)
    near(field.poses().steel_disc!.position, [0.005, 0.25, 0.02])
    run(field, 0.05, true, 360)
    near(field.poses().steel_disc!.position, [0.105, 0.15, 0.02])
    run(field, 0.1, false, 360)
    const falling = field.poses().steel_disc!.position[1]
    expect(falling).toBeLessThan(0.15)
    expect(falling).toBeGreaterThan(0.09)
    run(field, 0.3, false, 360)
    near(field.poses().steel_disc!.position, [0.105, 0, 0.02])
  })

  it('comes down on another disc or on whatever is below', () => {
    const stacked = new MovingParts([...build(), disc(0.249), disc(0, 'low')], catalog)
    run(stacked, 0.05, true)
    run(stacked, 0.5, false)
    near(stacked.poses().steel_disc!.position, [0.005, 0.005, 0.02])
    const shelf = new MovingParts([...build(), disc(0.249)], catalog, () => 0.1)
    run(shelf, 0.05, true)
    run(shelf, 0.5, false)
    near(shelf.poses().steel_disc!.position, [0.005, 0.1, 0.02])
  })
})
