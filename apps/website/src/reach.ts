/** The arm's own maths (`robotArmSketch.ts`), for the places the visitor points at. Millimetres and degrees. */
export type Joints = readonly [base: number, shoulder: number, elbow: number]

const SHOULDER_HEIGHT = 158
const UPPER_ARM = 140
const FOREARM = 120
const TOOL = 62
export const DISC = 5
export const REACH = 200
export const HOME: Joints = [0, 0, 0]

const DEG = 180 / Math.PI

/** The joints that put the face of the magnet at a distance from the base and a height above the table. */
export function reach(base: number, height: number, distance = REACH): Joints {
  const up = height + TOOL - SHOULDER_HEIGHT
  const away = Math.hypot(distance, up)
  const corner = Math.acos(
    (UPPER_ARM ** 2 + away ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * Math.max(away, 1)),
  )
  const upper = Math.atan2(up, distance) + corner
  const fore = Math.atan2(UPPER_ARM * Math.sin(upper) - up, distance - UPPER_ARM * Math.cos(upper))
  const shoulder = 90 - upper * DEG
  return [base, shoulder, shoulder - fore * DEG]
}
