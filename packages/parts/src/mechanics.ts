/**
 * Pieces that are screwed onto motors and onto each other: where they are while the motors turn.
 * Pure and deterministic. The simulation works these places out; the 3D view only draws them.
 */
import { rigidMotion, type TransformLike } from './carrying'
import {
  findMountOffer,
  isRigidMount,
  mountedTransform,
  type MountablePart,
  type QuatTuple,
  type Vec3Tuple,
} from './mounting'
import type { PartManifest } from './types'

type Catalog = ReadonlyMap<string, PartManifest>
export type PlacedTransform = ReturnType<typeof mountedTransform>

/** The header that puts a motor on a gearbox. */
const MOTOR_HEADER = 'nema17'

/** The motor that turns the output of a gearbox: the one screwed onto it, or the one inside it. */
const motorOf = (parts: readonly MountablePart[], gearbox: MountablePart, catalog: Catalog) =>
  catalog.get(gearbox.partId)?.seats?.some((s) => s.header === MOTOR_HEADER)
    ? parts.find((p) => p.mount?.hostId === gearbox.id && p.mount.header === MOTOR_HEADER)
    : gearbox

/** Degrees that the output of each gearbox has turned, from the angles of the motors. */
export function gearAngles(
  parts: readonly MountablePart[],
  catalog: Catalog,
  motorDeg: (motorId: string) => number,
): Map<string, number> {
  const angles = new Map<string, number>()
  for (const part of parts) {
    const gear = catalog.get(part.partId)?.gear
    const motor = gear ? motorOf(parts, part, catalog) : undefined
    if (gear && motor) angles.set(part.id, motorDeg(motor.id) / gear)
  }
  return angles
}

/** How far each motor can turn before the piece it moves is at its stops, in degrees of the motor. */
export function motorStops(
  parts: readonly MountablePart[],
  catalog: Catalog,
): Map<string, readonly [number, number]> {
  const found = new Map<string, readonly [number, number]>()
  for (const piece of parts) {
    const stops = catalog.get(piece.partId)?.mount?.stops
    const host = piece.mount && parts.find((p) => p.id === piece.mount!.hostId)
    const gear = host && catalog.get(host.partId)?.gear
    const motor = gear ? motorOf(parts, host, catalog) : undefined
    if (stops && gear && motor) found.set(motor.id, [stops[0] * gear, stops[1] * gear])
  }
  return found
}

/** The parts, with the stops of the piece it moves written on each motor (`bipolarStepperBehaviour`). */
export function partsWithStops<
  T extends MountablePart & { readonly properties: Record<string, unknown> },
>(parts: readonly T[], catalog: Catalog): readonly T[] {
  const stops = motorStops(parts, catalog)
  if (stops.size === 0) return parts
  return parts.map((p) => {
    const [stop_min_deg, stop_max_deg] = stops.get(p.id) ?? []
    if (stop_min_deg === undefined) return p
    return { ...p, properties: { ...p.properties, stop_min_deg, stop_max_deg } }
  })
}

/** Where every part is that has moved with a gearbox; parts that stay in their place are left out. */
export function movedParts(
  parts: readonly MountablePart[],
  catalog: Catalog,
  angles: ReadonlyMap<string, number>,
): Map<string, PlacedTransform> {
  const moved = new Map<string, PlacedTransform>()
  const byId = new Map(parts.map((p) => [p.id, p]))
  const done = new Set<string>()
  const place = (part: MountablePart): void => {
    if (done.has(part.id)) return
    done.add(part.id)
    const host = part.mount && isRigidMount(part) ? byId.get(part.mount.hostId) : undefined
    if (!host) return
    place(host)
    const offer = findMountOffer(host.partId, part.mount!.header, catalog)
    const turn = offer?.turns ? (angles.get(host.id) ?? 0) : 0
    const at = moved.get(host.id)
    if (!offer || (turn === 0 && !at)) return
    const spec = catalog.get(part.partId)?.mount
    moved.set(part.id, mountedTransform({ transform: at ?? host.transform }, offer, spec?.at, turn))
  }
  for (const part of parts) place(part)
  return moved
}

/** Steel things that a magnet lifts: a flat disc with its origin in the middle of its underside. */
const STEEL: Readonly<Record<string, { radiusM: number; heightM: number }>> = {
  steel_disc: { radiusM: 0.02, heightM: 0.005 },
}
/** The height of the face of a magnet on the part, and which way it looks along its own Y. */
const MAGNETS: Readonly<Record<string, { faceM: number; looks: 1 | -1 }>> = {
  electromagnet: { faceM: 0.015, looks: 1 },
  arm_tool_magnet: { faceM: 0, looks: -1 },
}
/** A disc jumps to a magnet over a gap this wide. */
const CATCH_GAP_M = 0.003
/** A magnet that is a little too low still has the disc: nothing in the scene stops it. */
const CATCH_DEPTH_M = 0.005
const GRAVITY = 9.81

const at = (t: TransformLike, p: Vec3Tuple): Vec3Tuple =>
  mountedTransform({ transform: t }, { origin: p }).position

interface Steel {
  readonly part: MountablePart
  readonly radiusM: number
  readonly heightM: number
  now: TransformLike
  /** The magnet that has it, and where it was then: both move on together from there. */
  held: { magnetId: string; magnet: TransformLike; own: TransformLike } | null
  /** Speed of a fall in metres per second; null while it lies or hangs. */
  fallMS: number | null
}

export type PartReading = Readonly<Record<string, unknown>> | undefined
export interface PartPose {
  readonly position: Vec3Tuple
  readonly rotation: QuatTuple
}

/** The parts of a running project that change their place: pieces on motors and steel on magnets. */
export class MovingParts {
  readonly #parts: readonly MountablePart[]
  readonly #magnets: readonly { part: MountablePart; faceM: number; looks: 1 | -1 }[]
  readonly #steel: readonly Steel[]
  readonly #turning: boolean
  #moved = new Map<string, PlacedTransform>()
  #angles: ReadonlyMap<string, number> = new Map()

  constructor(
    parts: readonly MountablePart[],
    private readonly catalog: Catalog,
    /** Height of whatever is below a point; the table is at 0. */
    private readonly surfaceBelow: (point: Vec3Tuple) => number = () => 0,
  ) {
    const hosts = new Set(parts.flatMap((p) => (p.mount ? [p.mount.hostId] : [])))
    this.#parts = parts.filter((p) => p.mount || hosts.has(p.id))
    this.#magnets = parts.flatMap((part) => {
      const magnet = MAGNETS[part.partId]
      return magnet ? [{ part, ...magnet }] : []
    })
    this.#steel = parts.flatMap((part) => {
      const steel = STEEL[part.partId]
      return steel ? [{ part, ...steel, now: part.transform, held: null, fallMS: null }] : []
    })
    this.#turning = gearAngles(this.#parts, catalog, () => 0).size > 0
  }

  /** False when nothing in the project can move. */
  get active(): boolean {
    return this.#turning || (this.#magnets.length > 0 && this.#steel.length > 0)
  }

  step(dtS: number, readingOf: (partId: string) => PartReading): void {
    if (this.#turning) {
      this.#angles = gearAngles(this.#parts, this.catalog, (id) => {
        const deg = readingOf(id)?.angleDeg
        return typeof deg === 'number' ? deg : 0
      })
      this.#moved = movedParts(this.#parts, this.catalog, this.#angles)
    }
    for (const steel of this.#steel) this.#moveSteel(steel, dtS, readingOf)
  }

  #placeOf(part: MountablePart): TransformLike {
    return this.#moved.get(part.id) ?? part.transform
  }

  #moveSteel(steel: Steel, dtS: number, readingOf: (partId: string) => PartReading): void {
    if (steel.held) {
      const { magnetId, magnet, own } = steel.held
      const now = this.#placeOf(this.#magnets.find((m) => m.part.id === magnetId)!.part)
      steel.now = rigidMotion(magnet, now).transform(own)
      if (readingOf(magnetId)?.on === true) return
      steel.held = null
      steel.fallMS = 0
    }
    for (const { part, faceM, looks } of this.#magnets) {
      if (readingOf(part.id)?.on !== true) continue
      const magnet = this.#placeOf(part)
      const face = at(magnet, [0, faceM, 0])
      const above = at(magnet, [0, faceM - looks, 0])
      // Only a magnet that looks down picks things up.
      if (above[1] - face[1] < 0.97) continue
      const [x, y, z] = steel.now.position
      const gap = face[1] - (y + steel.heightM)
      if (gap > CATCH_GAP_M || gap < -CATCH_DEPTH_M) continue
      if (Math.hypot(face[0] - x, face[2] - z) > steel.radiusM) continue
      const own = { ...steel.now, position: [x, y + gap, z] as const }
      steel.held = { magnetId: part.id, magnet, own }
      steel.now = own
      steel.fallMS = null
      return
    }
    if (steel.fallMS === null) return
    steel.fallMS += GRAVITY * dtS
    const [x, y, z] = steel.now.position
    const others = this.#steel
      .filter((o) => o !== steel && !o.held)
      .filter((o) => Math.hypot(o.now.position[0] - x, o.now.position[2] - z) < o.radiusM)
      .map((o) => o.now.position[1] + o.heightM)
      .filter((top) => top <= y + 1e-4)
    const floor = Math.max(0, this.surfaceBelow([x, y + 1e-4, z]), ...others)
    const next = Math.max(floor, y - steel.fallMS * dtS)
    if (next === floor) steel.fallMS = null
    steel.now = { ...steel.now, position: [x, next, z] }
  }

  /** How far the output of each gearbox has turned, in degrees. */
  get angles(): ReadonlyMap<string, number> {
    return this.#angles
  }

  /** Where everything is that is not in its own place now. */
  poses(): Record<string, PartPose> {
    const out: Record<string, PartPose> = {}
    const add = (id: string, { position, rotation }: TransformLike) => {
      out[id] = { position: [...position], rotation: [...rotation] }
    }
    for (const [id, t] of this.#moved) add(id, t)
    for (const { part, now } of this.#steel) if (now !== part.transform) add(part.id, now)
    return out
  }
}
