/** How the visitor walks through the room: through the door, around the table and the sofa. Metres. */
export interface Spot {
  readonly x: number
  readonly z: number
}

const DOOR_Z = 0.55
const WALL_X = -2.5
const TABLE = { x: 0.4, z: 0.35, r: 0.62 }
const SPEED = 1.35

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const isOut = (p: Spot) => p.x < WALL_X - 0.15

/** The nearest place where somebody can stand. */
export function standing(p: Spot): Spot {
  if (p.x < WALL_X)
    return { x: clamp(p.x, -3.1, -2.8), z: clamp(p.z, DOOR_Z - 0.45, DOOR_Z + 0.45) }
  let x = clamp(p.x, -2.2, 2.2)
  let z = clamp(p.z, -1.45, 1.5)
  // The sofa under the window, and the plant in the corner.
  if (x > 0.1 && z < -0.45) z = -0.45
  if (x < -1.65 && z < -0.9) z = -0.9
  const [dx, dz] = [x - TABLE.x, z - TABLE.z]
  const away = Math.hypot(dx, dz)
  if (away < TABLE.r) {
    const turn = away < 0.01 ? Math.PI / 2 : Math.atan2(dz, dx)
    x = TABLE.x + Math.cos(turn) * TABLE.r
    z = TABLE.z + Math.sin(turn) * TABLE.r
  }
  return { x, z }
}

/** Whether a straight walk would go through the table. */
function meetsTable(a: Spot, b: Spot): boolean {
  const [vx, vz] = [b.x - a.x, b.z - a.z]
  const length = vx * vx + vz * vz
  if (length < 1e-6) return false
  const t = clamp(((TABLE.x - a.x) * vx + (TABLE.z - a.z) * vz) / length, 0, 1)
  return Math.hypot(a.x + vx * t - TABLE.x, a.z + vz * t - TABLE.z) < TABLE.r - 0.03
}

/** The corners of the walk from here to there. */
export function wayTo(from: Spot, to: Spot): Spot[] {
  const end = standing(to)
  const way: Spot[] = []
  if (isOut(from) !== isOut(end)) {
    const door: Spot[] = [
      { x: -2.85, z: DOOR_Z },
      { x: -2.05, z: DOOR_Z },
    ]
    way.push(...(isOut(from) ? door : door.reverse()))
  }
  const start = way.at(-1) ?? from
  if (!isOut(end) && !isOut(start) && meetsTable(start, end)) {
    // Around the side of the table that is nearer to the goal.
    const front = start.z + end.z > 2 * TABLE.z
    const z = TABLE.z + (front ? 0.78 : -0.72)
    way.push({ x: TABLE.x + (start.x < TABLE.x ? -0.3 : 0.3), z })
    way.push({ x: TABLE.x + (start.x < TABLE.x ? 0.3 : -0.3), z })
  }
  way.push(end)
  return way
}

/** Takes the corners off `way` as they are reached. Returns the metres walked. */
export function stepTowards(
  person: { x: number; z: number; face: number },
  way: Spot[],
  seconds: number,
): number {
  let left = SPEED * seconds
  let walked = 0
  while (way.length > 0 && left > 0) {
    const goal = way[0]!
    const [dx, dz] = [goal.x - person.x, goal.z - person.z]
    const far = Math.hypot(dx, dz)
    if (far < 0.005) {
      way.shift()
      continue
    }
    const part = Math.min(left, far)
    person.x += (dx / far) * part
    person.z += (dz / far) * part
    const turn = Math.atan2(dx, dz) - person.face
    person.face += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-seconds * 11))
    walked += part
    left -= part
  }
  return walked
}
