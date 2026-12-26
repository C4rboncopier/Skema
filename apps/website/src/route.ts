/** The line that runs down the page: straight down, across with 45° bends, and past every station. */
export interface Point {
  readonly x: number
  readonly y: number
}

export interface Stop extends Point {
  /** Where the line crosses the page on its way to this stop, if the stop is not below the last one. */
  readonly crossAt?: number
}

const BEND = 36

export function route(stops: readonly Stop[]): Point[] {
  const points: Point[] = []
  for (const stop of stops) {
    const last = points.at(-1)
    if (last && Math.abs(stop.x - last.x) >= 1) {
      const across = stop.x - last.x
      const bend = Math.min(BEND, Math.abs(across) / 2)
      const side = Math.sign(across) * bend
      const y = stop.crossAt ?? (last.y + stop.y) / 2
      points.push({ x: last.x, y: y - bend }, { x: last.x + side, y })
      if (Math.abs(across) > 2 * bend) points.push({ x: stop.x - side, y })
      points.push({ x: stop.x, y: y + bend })
    }
    points.push({ x: stop.x, y: stop.y })
  }
  return points
}

const direction = (a: Point, b: Point): Point => {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
}

/** The same way, a little to the side, so that two lines run next to each other through the bends. */
export function beside(points: readonly Point[], by: number): Point[] {
  return points.map((p, i) => {
    const before = i > 0 ? direction(points[i - 1]!, p) : direction(p, points[i + 1]!)
    const after = i < points.length - 1 ? direction(p, points[i + 1]!) : before
    const turn = 1 + before.x * after.x + before.y * after.y
    return {
      x: p.x - (by * (before.y + after.y)) / turn,
      y: p.y + (by * (before.x + after.x)) / turn,
    }
  })
}

export const pathOf = (points: readonly Point[]) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')

/**
 * How far along the way the line is drawn when the reader is at a height of the page. Crossing the page takes
 * some height too, so the end of the line never jumps.
 */
export function progressAt(points: readonly Point[]): (y: number) => number {
  const along: number[] = [0]
  points.slice(1).forEach((p, i) => {
    along.push(along[i]! + Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y))
  })
  const total = along.at(-1)!
  const knots: { y: number; at: number }[] = [{ y: points[0]!.y, at: 0 }]
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1]!, points[i]!]
    if (from.x === to.x) {
      knots.push({ y: to.y, at: along[i]! })
      continue
    }
    // One crossing: up to the point where the line goes straight down again.
    let end = i
    while (end + 1 < points.length && points[end]!.x !== points[end + 1]!.x) end++
    const room = Math.abs(points[end]!.x - from.x) * 0.18
    const start = knots.at(-1)!
    const early = Math.min(room, (start.y - (knots.at(-2)?.y ?? start.y)) * 0.5)
    knots[knots.length - 1] = { y: start.y - early, at: start.at - early }
    const later = points[end + 1]
    const late = later ? Math.min(room, (later.y - points[end]!.y) * 0.5) : 0
    knots.push({ y: points[end]!.y + late, at: along[end]! + late })
    i = end
  }
  return (y) => {
    if (y <= knots[0]!.y) return 0
    for (let i = 1; i < knots.length; i++) {
      const [a, b] = [knots[i - 1]!, knots[i]!]
      if (y <= b.y) return (a.at + ((b.at - a.at) * (y - a.y)) / Math.max(b.y - a.y, 1e-6)) / total
    }
    return 1
  }
}
