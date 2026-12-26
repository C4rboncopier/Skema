import {
  type BufferAttribute,
  type Group,
  InstancedMesh,
  type LineSegments,
  Matrix4,
  type Mesh,
  Quaternion,
  Vector3,
} from 'three'
import type { Vec3 } from './camera'

/** One cable in a mesh: rings of `sides` + 1 points from the first end (`from`) to the second (`to`). */
export interface CableSpan {
  readonly wireId: string
  readonly firstVertex: number
  readonly rings: number
  readonly sides: number
  /** A short piece on one end; the whole of it goes with that end. */
  readonly end?: 0 | 1
}

/** How a part has moved since its wires were laid out: turned, then shifted. */
export interface PartMotion {
  readonly turn: Quaternion
  readonly shift: Vector3
}

interface Placement {
  readonly position: readonly [number, number, number]
  readonly rotation: readonly [number, number, number, number]
}

export function partMotion(rest: Placement, now: Placement): PartMotion {
  const turn = new Quaternion(...now.rotation).multiply(new Quaternion(...rest.rotation).invert())
  const shift = new Vector3(...now.position).sub(
    new Vector3(...rest.position).applyQuaternion(turn),
  )
  return { turn, shift }
}

const STILL: PartMotion = { turn: new Quaternion(), shift: new Vector3() }
const ONE = new Vector3(1, 1, 1)
type Ends = readonly [PartMotion | undefined, PartMotion | undefined]

const attribute = (mesh: Mesh | LineSegments, name: string) =>
  mesh.geometry.getAttribute(name) as BufferAttribute
/** The points as they were laid out; kept on the mesh the first time it moves. */
function restOf(mesh: Mesh | LineSegments, name: string): Float32Array {
  const kept = (mesh.userData.rest ??= {}) as Record<string, Float32Array>
  return (kept[name] ??= (attribute(mesh, name).array as Float32Array).slice())
}

function moveCable(mesh: Mesh, span: CableSpan, [a = STILL, b = STILL]: Ends): void {
  const [restPoints, restNormals] = [restOf(mesh, 'position'), restOf(mesh, 'normal')]
  const [points, normals] = [attribute(mesh, 'position'), attribute(mesh, 'normal')]
  const [center, atA, atB, v] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  const turn = new Quaternion()
  const perRing = span.sides + 1
  for (let ring = 0; ring < span.rings; ring++) {
    const t = span.end ?? ring / (span.rings - 1)
    // Near an end the cable goes with that end; in between the two movements blend.
    const share = t * t * (3 - 2 * t)
    turn.slerpQuaternions(a.turn, b.turn, share)
    const first = span.firstVertex + ring * perRing
    center.set(0, 0, 0)
    for (let i = 0; i < span.sides; i++) center.add(v.fromArray(restPoints, (first + i) * 3))
    center.divideScalar(span.sides)
    atA.copy(center).applyQuaternion(a.turn).add(a.shift)
    atB.copy(center).applyQuaternion(b.turn).add(b.shift)
    atA.lerp(atB, share)
    for (let i = first; i < first + perRing; i++) {
      v.fromArray(restPoints, i * 3)
        .sub(center)
        .applyQuaternion(turn)
        .add(atA)
      points.setXYZ(i, v.x, v.y, v.z)
      v.fromArray(restNormals, i * 3).applyQuaternion(turn)
      normals.setXYZ(i, v.x, v.y, v.z)
    }
  }
}

/**
 * Bends the wires of a batch (`createWireBatch`) along with the parts at their ends, without laying
 * them out again: that would take longer than a picture may. No motion puts a wire back.
 */
export function moveWireBatch(batch: Group, motionOf: (wireId: string) => Ends): void {
  const ends = batch.userData.wireEnds as ReadonlyMap<string, readonly [Vec3, Vec3]>
  const bent = (batch.userData.bent ??= new Set<string>()) as Set<string>
  const motions = new Map<string, Ends>()
  for (const id of ends.keys()) {
    const motion = motionOf(id)
    if (motion[0] || motion[1]) motions.set(id, motion)
    else if (bent.has(id)) motions.set(id, [undefined, undefined])
  }
  if (motions.size === 0) return
  bent.clear()
  for (const [id, [a, b]] of motions) if (a || b) bent.add(id)

  const at = new Vector3()
  /** The movement of the end that this place belongs to. */
  const motionAt = (wireId: string, place: Vector3): PartMotion => {
    const [start, end] = ends.get(wireId)!
    const nearStart =
      place.distanceToSquared(at.set(...start)) <= place.distanceToSquared(at.set(...end))
    return motions.get(wireId)![nearStart ? 0 : 1] ?? STILL
  }

  const [matrix, place, v] = [new Matrix4(), new Vector3(), new Vector3()]
  batch.traverse((object) => {
    const mesh = object as Mesh
    const spans = mesh.userData.cables as readonly CableSpan[] | undefined
    const instances = mesh.userData.instanceWireIds as readonly string[] | undefined
    const boxes = mesh.userData.edgeWireIds as readonly string[] | undefined
    if (spans) {
      for (const span of spans) {
        const motion = motions.get(span.wireId)
        if (motion) moveCable(mesh, span, motion)
      }
      attribute(mesh, 'position').needsUpdate = true
      attribute(mesh, 'normal').needsUpdate = true
    } else if (instances && mesh instanceof InstancedMesh) {
      const rest = (mesh.userData.restMatrices ??=
        mesh.instanceMatrix.array.slice()) as Float32Array
      instances.forEach((id, i) => {
        if (!motions.has(id)) return
        const own = new Matrix4().fromArray(rest, i * 16)
        const { turn, shift } = motionAt(id, place.setFromMatrixPosition(own))
        mesh.setMatrixAt(i, matrix.compose(shift, turn, ONE).multiply(own))
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.boundingSphere = null
      return
    } else if (boxes) {
      const rest = restOf(mesh, 'position')
      const points = attribute(mesh, 'position')
      const each = points.count / boxes.length
      boxes.forEach((id, box) => {
        if (!motions.has(id)) return
        const { turn, shift } = motionAt(id, place.fromArray(rest, box * each * 3))
        for (let i = box * each; i < (box + 1) * each; i++) {
          v.fromArray(rest, i * 3)
            .applyQuaternion(turn)
            .add(shift)
          points.setXYZ(i, v.x, v.y, v.z)
        }
      })
      points.needsUpdate = true
    } else return
    mesh.geometry.boundingSphere = null
    mesh.geometry.boundingBox = null
  })
}
