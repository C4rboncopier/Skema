import {
  BOARD_SOCKETS,
  PROTO_SHIELD_BREADBOARD_CENTER,
  PROTO_SHIELD_ID,
  SOCKET_HEADER_TOP_Y,
} from './socketHeaders'
import legPins from './legPins.json'

export type Vec3Tuple = [number, number, number]
export type QuatTuple = [number, number, number, number]

export const BREADBOARD_PITCH_M = 0.00254
export const BREADBOARD_HOLE_TOP_Y = 0.0085

export interface BreadboardHole {
  readonly holeId: string
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface BreadboardGridSpec {
  readonly partId: string
  readonly holeTopY: number
  readonly halfWidth: number
  readonly halfDepth: number
  readonly holes: readonly BreadboardHole[]
}

export interface LocalPinOffset {
  readonly pinId: string
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface PlacedBreadboardRef {
  readonly id: string
  readonly partId: string
  readonly position: Vec3Tuple
  readonly rotation: QuatTuple
}

export interface BreadboardSnapMatch {
  readonly breadboardId: string
  readonly snappedPosition: Vec3Tuple
  readonly contacts: readonly { readonly pinId: string; readonly holeId: string }[]
}

export interface BreadboardPinContact {
  readonly from: { readonly partInstanceId: string; readonly pinId: string }
  readonly to: { readonly partInstanceId: string; readonly pinId: string }
}

const ROW_Z: Readonly<Record<string, number>> = {
  a: 0.01397,
  b: 0.01143,
  c: 0.00889,
  d: 0.00635,
  e: 0.00381,
  f: -0.00381,
  g: -0.00635,
  h: -0.00889,
  i: -0.01143,
  j: -0.01397,
}

const ROW_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const

const RAIL_Z: ReadonlyArray<{ readonly id: string; readonly z: number }> = [
  { id: 'bottom_neg', z: 0.02413 },
  { id: 'bottom_pos', z: 0.02159 },
  { id: 'top_pos', z: -0.02159 },
  { id: 'top_neg', z: -0.02413 },
]

function roundM(v: number): number {
  return Math.abs(v) < 1e-8 ? 0 : Math.round(v * 1_000_000) / 1_000_000
}

function buildRailXs(groups: number): number[] {
  // Each group has 5 holes at 2.54 mm pitch; groups are separated by 1 empty pitch (2.54 mm).
  const totalSlots = groups * 5 + (groups - 1)
  const centerSlot = (totalSlots - 1) / 2
  const xs: number[] = []
  for (let g = 0; g < groups; g++) {
    for (let i = 0; i < 5; i++) {
      const slot = g * 6 + i
      xs.push(roundM((slot - centerSlot) * BREADBOARD_PITCH_M))
    }
  }
  return xs
}

function buildBreadboardGrid(
  partId: string,
  columns: number,
  railGroups: number,
  halfWidth: number,
  halfDepth: number,
): BreadboardGridSpec {
  const holes: BreadboardHole[] = []
  const centerCol = (columns - 1) / 2

  for (let col = 1; col <= columns; col++) {
    const x = roundM((col - 1 - centerCol) * BREADBOARD_PITCH_M)
    for (const row of ROW_LETTERS) {
      holes.push({
        holeId: `${row}${col}`,
        x,
        y: BREADBOARD_HOLE_TOP_Y,
        z: ROW_Z[row]!,
      })
    }
  }

  if (railGroups > 0) {
    const railXs = buildRailXs(railGroups)
    for (const rail of RAIL_Z) {
      railXs.forEach((x, idx) => {
        holes.push({
          holeId: `${rail.id}_${idx + 1}`,
          x,
          y: BREADBOARD_HOLE_TOP_Y,
          z: rail.z,
        })
      })
    }
  }

  return {
    partId,
    holeTopY: BREADBOARD_HOLE_TOP_Y,
    halfWidth,
    halfDepth,
    holes,
  }
}

export const BREADBOARD_GRIDS: Readonly<Record<string, BreadboardGridSpec>> = {
  breadboard_170: buildBreadboardGrid('breadboard_170', 17, 0, 0.023, 0.0175),
  breadboard_400: buildBreadboardGrid('breadboard_400', 30, 5, 0.0415, 0.0275),
  breadboard_830: buildBreadboardGrid('breadboard_830', 63, 10, 0.0825, 0.0275),
}

export function isBreadboardPartId(partId: string): boolean {
  return Object.hasOwn(BREADBOARD_GRIDS, partId)
}

export function getBreadboardGrid(partId: string): BreadboardGridSpec | null {
  return BREADBOARD_GRIDS[partId] ?? null
}

function buildSocketGrid(partId: string): BreadboardGridSpec {
  const sockets = BOARD_SOCKETS[partId] ?? []
  const halfWidth = Math.max(...sockets.map((s) => Math.abs(s.x))) + BREADBOARD_PITCH_M
  const halfDepth = Math.max(...sockets.map((s) => Math.abs(s.z))) + BREADBOARD_PITCH_M
  const holes: BreadboardHole[] = sockets.map((s) => ({
    holeId: s.holeId,
    x: s.x,
    y: SOCKET_HEADER_TOP_Y,
    z: s.z,
  }))
  if (partId === PROTO_SHIELD_ID) {
    // The mini breadboard is 8.5 mm tall on the 1.6 mm shield, so its holes are as high as the sockets.
    const [cx, cz] = PROTO_SHIELD_BREADBOARD_CENTER
    for (const h of buildBreadboardGrid('mini', 17, 0, 0, 0).holes) {
      holes.push({ holeId: h.holeId, x: roundM(h.x + cx), y: SOCKET_HEADER_TOP_Y, z: roundM(h.z + cz) })
    }
  }
  return { partId, holeTopY: SOCKET_HEADER_TOP_Y, halfWidth, halfDepth, holes }
}

/**
 * Boards with female headers (7.12, ADR-080): male legs snap into their sockets like into
 * breadboard holes. A socket's hole id is the board pin id (`D13`), so a leg touches that pin.
 */
export const SOCKET_HOST_GRIDS: Readonly<Record<string, BreadboardGridSpec>> = Object.fromEntries(
  Object.keys(BOARD_SOCKETS).map((partId) => [partId, buildSocketGrid(partId)]),
)

/** True for boards whose female header sockets take male legs (Uno, Mega). */
export function isSocketHostPartId(partId: string): boolean {
  return Object.hasOwn(SOCKET_HOST_GRIDS, partId)
}

/** True when pin `pinId` of `partId` is a female header socket. */
export function isSocketPin(partId: string, pinId: string): boolean {
  return SOCKET_HOST_GRIDS[partId]?.holes.some((h) => h.holeId === pinId) ?? false
}

/** Anything a male leg can be pushed into: breadboards and boards with female headers. */
export function isSnapHostPartId(partId: string): boolean {
  return isBreadboardPartId(partId) || isSocketHostPartId(partId)
}

/** Hole grid of a breadboard or of a board's female headers. */
export function getSnapHostGrid(partId: string): BreadboardGridSpec | null {
  return BREADBOARD_GRIDS[partId] ?? SOCKET_HOST_GRIDS[partId] ?? null
}


/**
 * Where the legs of the parts are, read from their 3D models by `tools/pin-rows.mjs`. Used in the
 * circuit, the Breadboard view and tests, and in 3D until a model has loaded.
 */
export const KNOWN_THROUGH_HOLE_PINS: Readonly<Record<string, readonly LocalPinOffset[]>> =
  Object.fromEntries(
    Object.entries(legPins as unknown as Record<string, [string, number, number, number][]>).map(
      ([id, legs]) => [id, legs.map(([pinId, x, y, z]) => ({ pinId, x, y, z }))],
    ),
  )

/** The shortest leg that goes into a hole. Sockets, terminals and pads sit higher. */
const LEG_MIN_M = 0.002

/**
 * The pins of a part that go into a breadboard. Its other pins (a DC socket, screw terminals) stay
 * above the board. Models without real legs but with flat pads underneath count as a whole.
 */
export function legsOf(pins: readonly LocalPinOffset[]): readonly LocalPinOffset[] {
  if (pins.every((p) => p.y <= 0.001)) return pins
  return pins.filter((p) => p.y <= -LEG_MIN_M)
}

/** The legs a part has for a breadboard, or `null` when it does not go into one. */
function plugLegs(
  partId: string,
  localPins?: readonly LocalPinOffset[],
): readonly LocalPinOffset[] | null {
  if (isBreadboardPartId(partId)) return null
  const pins = localPins ?? KNOWN_THROUGH_HOLE_PINS[partId]
  const legs = pins && legsOf(pins)
  return legs && legs.length > 0 ? legs : null
}

/** Rotate a 2D (x, z) vector around the Y axis by `yawRad` (Three.js right-handed Y-up convention). */
export function rotateXZ(x: number, z: number, yawRad: number): [number, number] {
  const c = Math.cos(yawRad)
  const s = Math.sin(yawRad)
  return [x * c + z * s, -x * s + z * c]
}

function quatToYawDeg(q: QuatTuple): number {
  const [x, y, z, w] = q
  const siny = 2 * (w * y + x * z)
  const cosy = 1 - 2 * (y * y + x * x)
  const rad = Math.atan2(siny, cosy)
  const rawDeg = (rad * 180) / Math.PI
  const wrapped = ((rawDeg % 360) + 360) % 360
  const rounded = Math.round(wrapped * 100) / 100
  if (rounded >= 360 || Math.abs(rounded) < 1e-4) return 0
  return rounded
}

export function yawRadFromQuat(q: QuatTuple): number {
  return (quatToYawDeg(q) * Math.PI) / 180
}

/** Convert a breadboard-local hole coordinate to world space. */
export function breadboardHoleToWorld(
  bb: PlacedBreadboardRef,
  hole: Pick<BreadboardHole, 'x' | 'y' | 'z'>,
): Vec3Tuple {
  const bbYaw = yawRadFromQuat(bb.rotation)
  const [rx, rz] = rotateXZ(hole.x, hole.z, bbYaw)
  return [roundM(bb.position[0] + rx), roundM(bb.position[1] + hole.y), roundM(bb.position[2] + rz)]
}

/** Find the nearest breadboard hole to a breadboard-local `(lx, lz)` coordinate within `maxDistM`. */
export function findNearestHoleLocal(
  grid: BreadboardGridSpec,
  lx: number,
  lz: number,
  maxDistM = 0.0012,
): BreadboardHole | null {
  let best: BreadboardHole | null = null
  let bestDistSq = maxDistM * maxDistM
  for (const hole of grid.holes) {
    const dx = hole.x - lx
    const dz = hole.z - lz
    const distSq = dx * dx + dz * dz
    if (distSq <= bestDistSq) {
      bestDistSq = distSq
      best = hole
    }
  }
  return best
}

/** Legs should be at least this deep in the holes when a part is seated (7.12). */
export const PIN_SEAT_DEPTH_M = 0.002

/**
 * How far to lower a part so its pins sit in the holes: parts whose legs hang well below the origin
 * (LEDs, resistors: 6 mm) are already seated; parts with flush or short pins sink a little.
 */
export function pinSeatDropM(pins: readonly LocalPinOffset[]): number {
  if (pins.length === 0) return 0
  const shortestLeg = -Math.max(...pins.map((p) => p.y))
  return Math.max(0, PIN_SEAT_DEPTH_M - Math.max(0, shortestLeg))
}

/**
 * Attempt to snap a through-hole part onto the nearest breadboard beneath `worldPosition`.
 * Returns the snapped world position + matched `(pinId -> holeId)` contacts, or `null` if the
 * part is not over a breadboard or its pins cannot align to valid holes.
 */
export function snapPartToBreadboards(options: {
  partId: string
  worldPosition: Vec3Tuple
  yawRad: number
  breadboards: readonly PlacedBreadboardRef[]
  localPins?: readonly LocalPinOffset[]
  holeAlignToleranceM?: number
  /** Search radius around the cursor in metres; the scene derives it from ~12 screen pixels. */
  magnetRadiusM?: number
  /**
   * Holes that already hold a wire end or another part's leg, as `"<breadboardId>:<holeId>"`
   * (see `takenHoleKey`). A pose that would put a pin into one of them is skipped, so the part
   * snaps to the nearest free spot instead of sharing a hole.
   */
  blockedHoles?: ReadonlySet<string>
}): BreadboardSnapMatch | null {
  const pins = plugLegs(options.partId, options.localPins)
  if (!pins) return null

  const tol = options.holeAlignToleranceM ?? 0.0008
  // A part whose legs are at one end (a power supply) may hang over the edge of the board.
  const margin = 0.006 + Math.max(...pins.map((p) => Math.hypot(p.x, p.z)))

  for (const bb of options.breadboards) {
    const grid = getSnapHostGrid(bb.partId)
    if (!grid) continue

    const bbYaw = yawRadFromQuat(bb.rotation)
    const dxWorld = options.worldPosition[0] - bb.position[0]
    const dzWorld = options.worldPosition[2] - bb.position[2]
    const [localX, localZ] = rotateXZ(dxWorld, dzWorld, -bbYaw)

    if (Math.abs(localX) > grid.halfWidth + margin || Math.abs(localZ) > grid.halfDepth + margin) {
      continue
    }

    const relYaw = options.yawRad - bbYaw
    const rotatedPins = pins.map((pin) => {
      const [rx, rz] = rotateXZ(pin.x, pin.z, relYaw)
      return { pinId: pin.pinId, rx, rz }
    })

    const anchor = rotatedPins[0]!
    const targetAnchorX = localX + anchor.rx
    const targetAnchorZ = localZ + anchor.rz

    // Gather candidate holes for pin[0] ordered by distance to its unsnapped location.
    const candidates: { hole: BreadboardHole; distSq: number }[] = []
    const searchRadiusSq = (options.magnetRadiusM ?? BREADBOARD_PITCH_M * 3) ** 2
    for (const hole of grid.holes) {
      const ddx = hole.x - targetAnchorX
      const ddz = hole.z - targetAnchorZ
      const distSq = ddx * ddx + ddz * ddz
      if (distSq <= searchRadiusSq) {
        candidates.push({ hole, distSq })
      }
    }
    candidates.sort((a, b) => a.distSq - b.distSq)

    for (const candidate of candidates) {
      const partLocalX = candidate.hole.x - anchor.rx
      const partLocalZ = candidate.hole.z - anchor.rz

      const contacts: { pinId: string; holeId: string }[] = []
      const usedHoles = new Set<string>()
      let allMatched = true

      for (const rp of rotatedPins) {
        const px = partLocalX + rp.rx
        const pz = partLocalZ + rp.rz
        const matched = findNearestHoleLocal(grid, px, pz, tol)
        if (
          !matched ||
          usedHoles.has(matched.holeId) ||
          options.blockedHoles?.has(takenHoleKey(bb.id, matched.holeId))
        ) {
          allMatched = false
          break
        }
        usedHoles.add(matched.holeId)
        contacts.push({ pinId: rp.pinId, holeId: matched.holeId })
      }

      if (allMatched) {
        const [wx, wz] = rotateXZ(partLocalX, partLocalZ, bbYaw)
        return {
          breadboardId: bb.id,
          snappedPosition: [
            roundM(bb.position[0] + wx),
            roundM(bb.position[1] + grid.holeTopY - pinSeatDropM(pins)),
            roundM(bb.position[2] + wz),
          ],
          contacts,
        }
      }
    }
  }

  return null
}

/** A part let go this far above or below the top of a board is meant for its holes. */
const SEAT_REACH_Y_M = 0.02

/**
 * Where a part dropped roughly on a board should sit: the nearest free holes at its own angle, or
 * else turned to line up with the board. `null` when it is not over a board or nothing is free.
 */
export function seatPart(
  options: Parameters<typeof snapPartToBreadboards>[0],
): { position: Vec3Tuple; yawRad: number; match: BreadboardSnapMatch } | null {
  for (const board of options.breadboards) {
    const grid = getSnapHostGrid(board.partId)
    if (!grid) continue
    if (Math.abs(options.worldPosition[1] - board.position[1] - grid.holeTopY) > SEAT_REACH_Y_M) {
      continue
    }
    const boardYaw = yawRadFromQuat(board.rotation)
    const quarter = Math.PI / 2
    const squared = boardYaw + Math.round((options.yawRad - boardYaw) / quarter) * quarter
    // An angle that fits well (a resistor laid diagonally) stays; a slightly crooked one is squared.
    const tries = [
      { yawRad: options.yawRad, holeAlignToleranceM: 0.0003 },
      { yawRad: squared },
      { yawRad: options.yawRad },
    ]
    for (const attempt of tries) {
      const match = snapPartToBreadboards({ ...options, ...attempt, breadboards: [board] })
      if (match) return { position: match.snappedPosition, yawRad: attempt.yawRad, match }
    }
  }
  return null
}

export type BreadboardSnapExplanation =
  | { readonly state: 'ok'; readonly match: BreadboardSnapMatch; readonly reason: string }
  | { readonly state: 'warn'; readonly match: BreadboardSnapMatch | null; readonly reason: string }

/** Strip a hole belongs to: rows a–e and f–j of one column are separate strips. */
function stripOfHole(holeId: string): string | null {
  const m = /^([a-j])(\d+)$/.exec(holeId)
  return m ? `${'abcde'.includes(m[1]!) ? 'top' : 'bottom'}${m[2]}` : null
}

/**
 * Like `snapPartToBreadboards`, but says what the user should see (7.12): green when every pin
 * lines up with a hole, amber with the reason when two pins would share a strip or when only some
 * pins line up. `null` when the part is not over a breadboard (or is not a through-hole part).
 */
export function explainBreadboardSnap(
  options: Parameters<typeof snapPartToBreadboards>[0],
): BreadboardSnapExplanation | null {
  const pins = plugLegs(options.partId, options.localPins)
  if (!pins) return null
  const match = snapPartToBreadboards(options)
  if (match) {
    const byStrip = new Map<string, string[]>()
    for (const c of match.contacts) {
      const strip = stripOfHole(c.holeId)
      if (!strip) continue
      byStrip.set(strip, [...(byStrip.get(strip) ?? []), c.pinId])
    }
    for (const [strip, pinIds] of byStrip) {
      if (pinIds.length > 1) {
        return {
          state: 'warn',
          match,
          reason: `Pins ${pinIds.join(' and ')} would share strip ${strip.replace(/^(top|bottom)/, '')} (${strip.startsWith('top') ? 'a–e' : 'f–j'}) and short`,
        }
      }
    }
    const host = options.breadboards.find((b) => b.id === match.breadboardId)
    if (
      host &&
      isSocketHostPartId(host.partId) &&
      !match.contacts.some((c) => /^[a-j]\d+$/.test(c.holeId))
    ) {
      const sockets = match.contacts.map((c) => c.holeId)
      return {
        state: 'ok',
        match,
        reason: `Plugs into header ${sockets.length === 1 ? 'socket' : 'sockets'} ${sockets.join(', ')}`,
      }
    }
    return { state: 'ok', match, reason: `Snaps to ${match.contacts.length} holes` }
  }
  if (options.blockedHoles && options.blockedHoles.size > 0) {
    // Nothing free nearby, but the part would fit if the taken holes were empty: say which.
    const unblocked = snapPartToBreadboards({ ...options, blockedHoles: undefined })
    if (unblocked) {
      const taken = unblocked.contacts
        .filter((c) => options.blockedHoles!.has(takenHoleKey(unblocked.breadboardId, c.holeId)))
        .map((c) => c.holeId)
      if (taken.length > 0) {
        return {
          state: 'warn',
          match: null,
          reason: `${taken.length === 1 ? 'Hole' : 'Holes'} ${taken.join(', ')} already ${taken.length === 1 ? 'has' : 'have'} a wire or a leg: use another hole in this row`,
        }
      }
    }
  }
  for (const bb of options.breadboards) {
    const grid = getSnapHostGrid(bb.partId)
    if (!grid) continue
    const bbYaw = yawRadFromQuat(bb.rotation)
    const [lx, lz] = rotateXZ(
      options.worldPosition[0] - bb.position[0],
      options.worldPosition[2] - bb.position[2],
      -bbYaw,
    )
    if (Math.abs(lx) > grid.halfWidth + 0.006 || Math.abs(lz) > grid.halfDepth + 0.006) continue
    const relYaw = options.yawRad - bbYaw
    const tol = options.holeAlignToleranceM ?? 0.0008
    const rotated = pins.map((p) => ({ pinId: p.pinId, r: rotateXZ(p.x, p.z, relYaw) }))
    const first = rotated[0]!
    const anchor = findNearestHoleLocal(grid, lx + first.r[0], lz + first.r[1], 0.004)
    if (!anchor) continue
    const ox = anchor.x - first.r[0]
    const oz = anchor.z - first.r[1]
    const off = rotated
      .filter((p) => !findNearestHoleLocal(grid, ox + p.r[0], oz + p.r[1], tol))
      .map((p) => p.pinId)
    if (off.length === 0) continue
    return {
      state: 'warn',
      match: null,
      reason: `${off.length === 1 ? 'Pin' : 'Pins'} ${off.join(', ')} not over a hole: move or rotate the part`,
    }
  }
  return null
}

export interface PartTransformSummary {
  readonly id: string
  readonly partId: string
  readonly position: Vec3Tuple
  readonly rotation: QuatTuple
}

/**
 * Compute all implicit electrical contacts between placed through-hole parts and breadboard holes.
 * Pure & deterministic — shared by circuit solving, 3D scene snapping, and pin-occupancy checks.
 */
export function computeBreadboardContacts(
  parts: readonly PartTransformSummary[],
  localPinsByPartId?: ReadonlyMap<string, readonly LocalPinOffset[]>,
): BreadboardPinContact[] {
  const breadboards: PlacedBreadboardRef[] = []
  for (const part of parts) {
    if (isSnapHostPartId(part.partId)) {
      breadboards.push(part)
    }
  }
  if (breadboards.length === 0) return []

  const contacts: BreadboardPinContact[] = []

  for (const part of parts) {
    const pins = plugLegs(part.partId, localPinsByPartId?.get(part.partId))
    if (!pins) continue
    const reach = 0.01 + Math.max(...pins.map((p) => Math.hypot(p.x, p.z)))

    const partYaw = yawRadFromQuat(part.rotation)

    for (const bb of breadboards) {
      if (bb.id === part.id) continue
      const grid = getSnapHostGrid(bb.partId)
      if (!grid) continue

      const verticalDelta = Math.abs(part.position[1] - (bb.position[1] + grid.holeTopY))
      if (verticalDelta > 0.0035) continue

      const bbYaw = yawRadFromQuat(bb.rotation)
      const dxWorld = part.position[0] - bb.position[0]
      const dzWorld = part.position[2] - bb.position[2]
      const [partLocalX, partLocalZ] = rotateXZ(dxWorld, dzWorld, -bbYaw)

      if (
        Math.abs(partLocalX) > grid.halfWidth + reach ||
        Math.abs(partLocalZ) > grid.halfDepth + reach
      ) {
        continue
      }

      const relYaw = partYaw - bbYaw
      for (const pin of pins) {
        const [rx, rz] = rotateXZ(pin.x, pin.z, relYaw)
        const hole = findNearestHoleLocal(grid, partLocalX + rx, partLocalZ + rz, 0.001)
        if (hole) {
          contacts.push({
            from: { partInstanceId: part.id, pinId: pin.pinId },
            to: { partInstanceId: bb.id, pinId: hole.holeId },
          })
        }
      }
    }
  }

  return contacts
}

/** Key of a breadboard hole (or header socket) in a `blockedHoles` set: `"<hostId>:<holeId>"`. */
export function takenHoleKey(hostId: string, holeId: string): string {
  return `${hostId}:${holeId}`
}

/**
 * Holes that something already uses, so another part's leg must not go in (one thing per hole).
 * Counts every wire end that ends in a breadboard hole or header socket, and every leg of a part
 * plugged into the board, except the parts in `excludePartIds` (the ones being moved).
 */
export function collectTakenHoles(options: {
  parts: readonly PartTransformSummary[]
  wires: readonly {
    readonly from: { readonly partInstanceId: string; readonly pinId: string }
    readonly to: { readonly partInstanceId: string; readonly pinId: string }
  }[]
  excludePartIds?: ReadonlySet<string>
  localPinsByPartId?: ReadonlyMap<string, readonly LocalPinOffset[]>
}): Set<string> {
  const taken = new Set<string>()
  const hostIds = new Set(
    options.parts.filter((p) => isSnapHostPartId(p.partId)).map((p) => p.id),
  )
  if (hostIds.size === 0) return taken
  for (const wire of options.wires) {
    for (const end of [wire.from, wire.to]) {
      if (hostIds.has(end.partInstanceId)) taken.add(takenHoleKey(end.partInstanceId, end.pinId))
    }
  }
  const exclude = options.excludePartIds
  const others = exclude ? options.parts.filter((p) => !exclude.has(p.id)) : options.parts
  for (const contact of computeBreadboardContacts(others, options.localPinsByPartId)) {
    taken.add(takenHoleKey(contact.to.partInstanceId, contact.to.pinId))
  }
  return taken
}

/**
 * The legs of `part` (at its current pose) that would land in a hole from `taken`. Empty when
 * every leg is in a free hole or the part is not on a board.
 */
export function findTakenHoleContacts(options: {
  part: PartTransformSummary
  breadboards: readonly PlacedBreadboardRef[]
  taken: ReadonlySet<string>
  localPins?: readonly LocalPinOffset[]
}): BreadboardPinContact[] {
  if (options.taken.size === 0 || isBreadboardPartId(options.part.partId)) return []
  const pinsMap = options.localPins
    ? new Map([[options.part.partId, options.localPins]])
    : undefined
  const hosts = options.breadboards.filter((b) => b.id !== options.part.id)
  return computeBreadboardContacts([...hosts, options.part], pinsMap).filter(
    (c) =>
      c.from.partInstanceId === options.part.id &&
      options.taken.has(takenHoleKey(c.to.partInstanceId, c.to.pinId)),
  )
}
