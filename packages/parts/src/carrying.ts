/**
 * What goes along when a part is moved: boards mounted on it, parts whose legs are in its holes
 * and parts standing on a breadboard, and whatever those carry in turn. Pure and deterministic:
 * used by the Project API (the saved move) and the 3D scene (the same parts follow while you drag).
 */
import {
  computeBreadboardContacts,
  getBreadboardGrid,
  isBreadboardPartId,
  rotateXZ,
  yawRadFromQuat,
  type LocalPinOffset,
  type PartTransformSummary,
  type QuatTuple,
  type Vec3Tuple,
} from './breadboard'

/** A board that is fixed on its host (not one that is only joined by a ribbon cable). */
export interface RigidMountLink {
  readonly id: string
  readonly hostId: string
}

/** How far above or below the top of a breadboard a part may be and still stand on it. */
const STANDING_TOLERANCE_M = 0.0035

/** The one board each part goes with: the one that holds most of its legs, or the one it stands on. */
function hostOfParts(
  parts: readonly PartTransformSummary[],
  mounts: readonly RigidMountLink[],
  localPinsByPartId?: ReadonlyMap<string, readonly LocalPinOffset[]>,
): Map<string, string> {
  const hostOf = new Map<string, string>()

  const legs = new Map<string, Map<string, number>>()
  for (const { from, to } of computeBreadboardContacts(parts, localPinsByPartId)) {
    const perHost = legs.get(from.partInstanceId) ?? new Map<string, number>()
    perHost.set(to.partInstanceId, (perHost.get(to.partInstanceId) ?? 0) + 1)
    legs.set(from.partInstanceId, perHost)
  }
  for (const [id, perHost] of legs) {
    const [host] = [...perHost].reduce((best, next) => (next[1] > best[1] ? next : best))
    hostOf.set(id, host)
  }

  for (const board of parts) {
    const grid = isBreadboardPartId(board.partId) ? getBreadboardGrid(board.partId) : undefined
    if (!grid) continue
    const yaw = yawRadFromQuat(board.rotation)
    for (const part of parts) {
      if (part.id === board.id || hostOf.has(part.id)) continue
      const above = part.position[1] - (board.position[1] + grid.holeTopY)
      if (Math.abs(above) > STANDING_TOLERANCE_M) continue
      const [x, z] = rotateXZ(
        part.position[0] - board.position[0],
        part.position[2] - board.position[2],
        -yaw,
      )
      if (Math.abs(x) <= grid.halfWidth && Math.abs(z) <= grid.halfDepth) {
        hostOf.set(part.id, board.id)
      }
    }
  }

  for (const mount of mounts) hostOf.set(mount.id, mount.hostId)
  return hostOf
}

/**
 * Every part that moves along with one of `rootIds`, with the root that carries it. The roots
 * themselves are left out.
 */
export function carriedParts(options: {
  parts: readonly PartTransformSummary[]
  mounts: readonly RigidMountLink[]
  rootIds: readonly string[]
  localPinsByPartId?: ReadonlyMap<string, readonly LocalPinOffset[]>
}): Map<string, string> {
  const hostOf = hostOfParts(options.parts, options.mounts, options.localPinsByPartId)
  const roots = new Set(options.rootIds)
  const carried = new Map<string, string>()
  for (const part of options.parts) {
    if (roots.has(part.id)) continue
    const seen = new Set([part.id])
    let host = hostOf.get(part.id)
    while (host !== undefined && !roots.has(host) && !seen.has(host)) {
      seen.add(host)
      host = hostOf.get(host)
    }
    if (host !== undefined && roots.has(host)) carried.set(part.id, host)
  }
  return carried
}

export interface TransformLike {
  readonly position: readonly [number, number, number]
  readonly rotation: readonly [number, number, number, number]
  readonly scale: number
}

function round(v: number): number {
  return Math.abs(v) < 1e-9 ? 0 : Math.round(v * 1e9) / 1e9
}

function quatMul(a: TransformLike['rotation'], b: TransformLike['rotation']): QuatTuple {
  const [ax, ay, az, aw] = a
  const [bx, by, bz, bw] = b
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]
}

function rotateByQuat(v: Vec3Tuple, q: TransformLike['rotation']): Vec3Tuple {
  const [x, y, z, w] = q
  const [vx, vy, vz] = v
  const tx = 2 * (y * vz - z * vy)
  const ty = 2 * (z * vx - x * vz)
  const tz = 2 * (x * vy - y * vx)
  return [
    vx + w * tx + (y * tz - z * ty),
    vy + w * ty + (z * tx - x * tz),
    vz + w * tz + (x * ty - y * tx),
  ]
}

export interface RigidMotion {
  point(p: readonly [number, number, number]): Vec3Tuple
  transform(t: TransformLike): { position: Vec3Tuple; rotation: QuatTuple; scale: number }
}

/** The turn, shift and uniform scale that takes `from` to `to`, for things that go along. */
export function rigidMotion(from: TransformLike, to: TransformLike): RigidMotion {
  const [fx, fy, fz, fw] = from.rotation
  const delta = quatMul(to.rotation, [-fx, -fy, -fz, fw])
  const ratio = to.scale / from.scale
  const point: RigidMotion['point'] = (p) => {
    const [x, y, z] = rotateByQuat(
      [p[0] - from.position[0], p[1] - from.position[1], p[2] - from.position[2]],
      delta,
    )
    return [
      round(to.position[0] + x * ratio),
      round(to.position[1] + y * ratio),
      round(to.position[2] + z * ratio),
    ]
  }
  return {
    point,
    transform: (t) => {
      const q = quatMul(delta, t.rotation)
      const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1
      return {
        position: point(t.position),
        rotation: [round(q[0] / n), round(q[1] / n), round(q[2] / n), round(q[3] / n)],
        scale: t.scale * ratio,
      }
    },
  }
}

/**
 * Bends of a wire after a move: they go along when both its ends moved, and stretch between the
 * ends when only one did.
 */
export function moveBends(
  bends: readonly (readonly [number, number, number])[],
  moved: { readonly from: boolean; readonly to: boolean },
  motion: RigidMotion,
): Vec3Tuple[] {
  return bends.map((bend, i) => {
    const along = (i + 1) / (bends.length + 1)
    const share = (moved.from ? 1 - along : 0) + (moved.to ? along : 0)
    const target = motion.point(bend)
    return [0, 1, 2].map((a) => round(bend[a]! + (target[a]! - bend[a]!) * share)) as Vec3Tuple
  })
}
