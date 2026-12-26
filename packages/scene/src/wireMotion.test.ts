import { type InstancedMesh, Matrix4, type Mesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { createWireBatch, type WireBatchItem } from './wireGeometry'
import { type CableSpan, moveWireBatch, partMotion } from './wireMotion'

const wire = (id: string, z: number, extra: Partial<WireBatchItem> = {}): WireBatchItem => ({
  ...{ id, start: [0, 0.01, z], end: [0.2, 0.05, z], bends3d: [] },
  ...{ color: '#ff0000', style: 'curved', endA: 'female', endB: 'female' },
  ...extra,
})
const batchOf = (...wires: WireBatchItem[]) =>
  createWireBatch({ wires, outlinedIds: new Set(['a']) })

const cableOf = (batch: ReturnType<typeof batchOf>) =>
  batch.children.find((c) => c.userData.wireRanges) as Mesh
/** Middle and thickness of one ring of a cable. */
function ring(mesh: Mesh, wireId: string, at: 'first' | 'middle' | 'last') {
  const span = (mesh.userData.cables as CableSpan[]).find((s) => s.wireId === wireId)!
  const index = { first: 0, middle: Math.floor(span.rings / 2), last: span.rings - 1 }[at]
  const position = mesh.geometry.getAttribute('position')
  const points = Array.from({ length: span.sides }, (_, i) =>
    new Vector3().fromBufferAttribute(position, span.firstVertex + index * (span.sides + 1) + i),
  )
  const center = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(span.sides)
  return { center, radius: points[0]!.distanceTo(center) }
}
const housings = (batch: ReturnType<typeof batchOf>) =>
  batch.children.find((c) => c.userData.instanceWireIds) as InstancedMesh
const placeOf = (mesh: InstancedMesh, i: number) => {
  const m = new Matrix4()
  mesh.getMatrixAt(i, m)
  return new Vector3().setFromMatrixPosition(m)
}

/** The part at the second end: a quarter turn about Y around (0.3, 0, 0), and 0.1 m up. */
const rest = { position: [0.3, 0, 0], rotation: [0, 0, 0, 1] } as const
const now = { position: [0.3, 0.1, 0], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] } as const
const motion = partMotion(rest, now)
const moved = (p: Vector3) => p.clone().applyQuaternion(motion.turn).add(motion.shift)

describe('moveWireBatch', () => {
  it('keeps both ends on their pins and the cable as thick as it was', () => {
    const batch = batchOf(wire('a', 0), wire('b', 0.1))
    const cable = cableOf(batch)
    const before = (['first', 'middle', 'last'] as const).map((at) => ring(cable, 'a', at))
    const other = ring(cable, 'b', 'last')
    const [startHousing, endHousing] = [placeOf(housings(batch), 0), placeOf(housings(batch), 1)]

    moveWireBatch(batch, (id) => [undefined, id === 'a' ? motion : undefined])
    expect(ring(cable, 'a', 'first').center.distanceTo(before[0]!.center)).toBeLessThan(1e-6)
    expect(ring(cable, 'a', 'last').center.distanceTo(moved(before[2]!.center))).toBeLessThan(1e-6)
    expect(ring(cable, 'a', 'middle').radius).toBeCloseTo(before[1]!.radius, 6)
    expect(ring(cable, 'b', 'last').center.distanceTo(other.center)).toBe(0)
    expect(placeOf(housings(batch), 0).distanceTo(startHousing)).toBeLessThan(1e-6)
    expect(placeOf(housings(batch), 1).distanceTo(moved(endHousing))).toBeLessThan(1e-6)
  })

  it('always starts from the shape at rest, and goes back to it', () => {
    const batch = batchOf(wire('a', 0))
    const position = cableOf(batch).geometry.getAttribute('position')
    const start = position.array.slice()
    moveWireBatch(batch, () => [motion, motion])
    moveWireBatch(batch, () => [undefined, motion])
    moveWireBatch(batch, () => [undefined, undefined])
    position.array.forEach((v, i) => expect(v).toBeCloseTo(start[i]!, 6))
  })

  it('moves every piece that belongs to a wire: outlines, edges, sleeves and clips', () => {
    const batch = batchOf(
      wire('a', 0, { jointB: { kind: 'lead', dir: [1, 0, 0] }, endA: 'clip' }),
      wire('b', 0.1),
    )
    // Everything goes 1 m to the side, so nothing may stay behind.
    const aside = partMotion(rest, { position: [0.3, 0, 1], rotation: rest.rotation })
    moveWireBatch(batch, () => [aside, aside])
    const seen: number[] = []
    batch.traverse((object) => {
      const mesh = object as Mesh & InstancedMesh
      if (mesh.userData.instanceWireIds) {
        for (let i = 0; i < mesh.count; i++) seen.push(placeOf(mesh, i).z)
      } else if (mesh.geometry) {
        const p = mesh.geometry.getAttribute('position')
        for (let i = 0; i < p.count; i++) seen.push(p.getZ(i))
      }
    })
    expect(seen.length).toBeGreaterThan(100)
    expect(Math.min(...seen)).toBeGreaterThan(0.9)
  })
})
