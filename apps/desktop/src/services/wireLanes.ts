/**
 * Finds tidy ways for wires in the arranged Breadboard view: only up, down, left and right, in
 * lanes half a hole apart, around parts, with few corners and crossings and never two wires on top
 * of each other when there is another way. Lengths in millimetres.
 */
import type { Vec2Mm } from './breadboard2dLayout'

export const LANE_MM = 1.27

export interface RouteBox {
  x0: number
  x1: number
  y0: number
  y1: number
}

export interface RouteEnd {
  readonly at: Vec2Mm
  /** How far straight up (-) or down (+) the edge of the part is; 0 for a hole. */
  readonly exit: number
}

export interface RouteRequest {
  readonly id: string
  readonly from: RouteEnd
  readonly to: RouteEnd
}

const MARGIN = 12
const TURN = 5
const CROSS = 5
const ON_WIRE = 60
/** Away from the breadboards there is room: wires keep a free lane between them. */
const BESIDE_WIRE = 4
const BESIDE_WIRE_ON_BOARD = 1.2
const HOLE = 1.5
const ON_BOARD = 0.4
const ON_PART = 9
const STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const

export function routeWires(options: {
  box: RouteBox
  /** No wire may cross these. */
  closed: readonly RouteBox[]
  /** Breadboards: wires may run here, but leave soon. */
  open: readonly RouteBox[]
  /** Parts on a breadboard, better not covered by a wire. */
  covered: readonly RouteBox[]
  holes: readonly Vec2Mm[]
  requests: readonly RouteRequest[]
}): Map<string, Vec2Mm[]> {
  const ox = Math.floor(options.box.x0 / LANE_MM) - MARGIN
  const oy = Math.floor(options.box.y0 / LANE_MM) - MARGIN
  const w = Math.ceil(options.box.x1 / LANE_MM) + MARGIN - ox + 1
  const h = Math.ceil(options.box.y1 / LANE_MM) + MARGIN - oy + 1
  const size = w * h
  const col = (x: number) => Math.min(w - 1, Math.max(0, Math.round(x / LANE_MM) - ox))
  const row = (y: number) => Math.min(h - 1, Math.max(0, Math.round(y / LANE_MM) - oy))

  const blocked = new Uint8Array(size)
  const cost = new Float64Array(size)
  const paint = (b: RouteBox, grow: number, f: (cell: number) => void) => {
    const c0 = Math.max(0, Math.ceil((b.x0 - grow) / LANE_MM) - ox)
    const c1 = Math.min(w - 1, Math.floor((b.x1 + grow) / LANE_MM) - ox)
    const r0 = Math.max(0, Math.ceil((b.y0 - grow) / LANE_MM) - oy)
    const r1 = Math.min(h - 1, Math.floor((b.y1 + grow) / LANE_MM) - oy)
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) f(r * w + c)
  }
  for (const b of options.open) paint(b, 0, (i) => (cost[i]! += ON_BOARD))
  for (const b of options.covered) paint(b, 0, (i) => (cost[i]! += ON_PART))
  for (const p of options.holes) cost[row(p.y) * w + col(p.x)]! += HOLE
  // One free lane around every part.
  for (const b of options.closed) paint(b, 1.5, (i) => (blocked[i] = 1))

  // How many wires already run through a cell: [across, up and down].
  const across = new Uint8Array(size)
  const upright = new Uint8Array(size)
  const mark = (path: readonly number[], by: 1 | -1) => {
    for (let i = 0; i < path.length; i++) {
      const cell = path[i]!
      const near = [path[i - 1], path[i + 1]]
      if (near.some((n) => n !== undefined && Math.abs(n - cell) === 1)) across[cell]! += by
      if (near.some((n) => n !== undefined && Math.abs(n - cell) === w)) upright[cell]! += by
    }
  }

  /** First free cell straight out of the part, or the hole itself. */
  const port = (end: RouteEnd): number => {
    const c = col(end.at.x)
    if (end.exit === 0) return row(end.at.y) * w + c
    const dir = end.exit < 0 ? -1 : 1
    let r = row(end.at.y + end.exit)
    while (r > 0 && r < h - 1 && blocked[r * w + c]) r += dir
    return r * w + c
  }

  const best = new Float64Array(size * 4)
  const from = new Int32Array(size * 4)
  const seen = new Int32Array(size * 4)
  let run = 0

  const search = (start: number, goal: number, startUp: boolean, goalUp: boolean): number[] => {
    // A wire that has nothing to do with a breadboard goes around it.
    const terrain = startUp && goalUp ? 4 : 1
    run++
    const gc = goal % w
    const gr = (goal - gc) / w
    const heap = new Heap()
    for (let d = 0; d < 4; d++) {
      // A wire leaves a part straight on; out of a hole any way is as good.
      const s = start * 4 + d
      best[s] = startUp && d % 2 === 0 ? TURN : 0
      from[s] = -1
      seen[s] = run
      heap.push(best[s]!, s, best[s]!)
    }
    while (heap.size > 0) {
      const state = heap.pop()
      const cell = state >> 2
      const dir = state & 3
      const g = best[state]!
      if (cell === goal) {
        const path: number[] = []
        for (let s = state; s !== -1; s = from[s]!) path.push(s >> 2)
        return path.reverse()
      }
      if (heap.popped > g + 1e-9) continue
      const c = cell % w
      const r = (cell - c) / w
      for (let d = 0; d < 4; d++) {
        if ((d + 2) % 4 === dir && from[state] !== -1) continue
        const nc = c + STEPS[d]![0]
        const nr = r + STEPS[d]![1]
        if (nc < 0 || nr < 0 || nc >= w || nr >= h) continue
        const next = nr * w + nc
        if (blocked[next] && next !== goal) continue
        const level = d % 2 === 0
        const same = level ? across : upright
        const other = level ? upright : across
        const step = level ? w : 1
        let price = 1 + (next === goal ? 0 : cost[next]! * terrain)
        if (d !== dir) price += TURN
        if (same[next]! > 0) price += ON_WIRE
        else if (other[next]! > 0) price += CROSS
        const beside = cost[next]! > 0 ? BESIDE_WIRE_ON_BOARD : BESIDE_WIRE
        if ((same[next - step] ?? 0) > 0) price += beside
        if ((same[next + step] ?? 0) > 0) price += beside
        if (next === goal && goalUp && level) price += TURN
        const s = next * 4 + d
        const total = g + price
        if (seen[s] === run && best[s]! <= total) continue
        seen[s] = run
        best[s] = total
        from[s] = state
        heap.push(total + Math.abs(nc - gc) + Math.abs(nr - gr), s, total)
      }
    }
    return []
  }

  const ends = options.requests.map((q) => ({
    q,
    start: port(q.from),
    goal: port(q.to),
    length: Math.abs(q.from.at.x - q.to.at.x) + Math.abs(q.from.at.y - q.to.at.y),
  }))
  // Short wires first; then each once more, now that all the others are there.
  const order = ends.map((_, i) => i).sort((a, b) => ends[a]!.length - ends[b]!.length || a - b)
  const paths = new Map<number, number[]>()
  for (let round = 0; round < 3; round++) {
    for (const i of order) {
      const e = ends[i]!
      const old = paths.get(i)
      if (old) mark(old, -1)
      const path = search(e.start, e.goal, e.q.from.exit !== 0, e.q.to.exit !== 0)
      paths.set(i, path)
      mark(path, 1)
    }
  }

  const out = new Map<string, Vec2Mm[]>()
  ends.forEach((e, i) => {
    const cells = paths.get(i)!.map((cell) => ({
      x: ((cell % w) + ox) * LANE_MM,
      y: (Math.floor(cell / w) + oy) * LANE_MM,
    }))
    out.set(e.q.id, joinEnds(cells, e.q.from, e.q.to))
  })
  return out
}

/** Corner points from pin to pin. Pins that are a little off the lanes are met exactly. */
function joinEnds(cells: Vec2Mm[], from: RouteEnd, to: RouteEnd): Vec2Mm[] {
  type Point = { x: number; y: number }
  const pts = [from.at, ...cells, to.at].map((p): Point => ({ x: p.x, y: p.y }))
  const near = (a: number, b: number) => Math.abs(a - b) < LANE_MM * 0.75
  /** Moves the first straight run onto the pin. */
  const align = (list: Point[]) => {
    const pin = list[0]!
    const second = list[1]
    const third = list[2]
    if (!second || !third) return
    const level = near(second.y, pin.y) && Math.abs(third.x - second.x) > 0.1
    const axis = level ? 'y' : 'x'
    const lane = second[axis]
    if (!near(lane, pin[axis])) return
    for (let i = 1; i < list.length - 1 && Math.abs(list[i]![axis] - lane) < 0.01; i++) {
      list[i]![axis] = pin[axis]
    }
  }
  align(pts)
  pts.reverse()
  align(pts)
  pts.reverse()

  const out: Vec2Mm[] = [pts[0]!]
  for (const p of pts.slice(1)) {
    const last = out[out.length - 1]!
    if (Math.abs(p.x - last.x) < 0.005 && Math.abs(p.y - last.y) < 0.005) continue
    // A last bit that is off the lane gets a small step instead of a slant.
    if (Math.abs(p.x - last.x) >= 0.005 && Math.abs(p.y - last.y) >= 0.005) {
      out.push(
        Math.abs(p.x - last.x) > Math.abs(p.y - last.y)
          ? { x: last.x, y: p.y }
          : { x: p.x, y: last.y },
      )
    }
    out.push(p)
  }
  return out.filter((p, i) => {
    const a = out[i - 1]
    const b = out[i + 1]
    if (!a || !b) return true
    const flat = Math.abs(a.y - p.y) < 0.005 && Math.abs(b.y - p.y) < 0.005
    const steep = Math.abs(a.x - p.x) < 0.005 && Math.abs(b.x - p.x) < 0.005
    return !flat && !steep
  })
}

const CORNER_MM = 1.9
const HOP_MM = 1.1

/**
 * SVG paths for wires made of level and upright runs: rounded corners, and where two cross, the
 * level one makes a small jump over the other.
 */
export function lanePaths(wires: readonly (readonly Vec2Mm[])[]): string[] {
  const level = (a: Vec2Mm, b: Vec2Mm) => Math.abs(b.y - a.y) < Math.abs(b.x - a.x)
  const uprights = wires.flatMap((pts, wire) =>
    pts.slice(1).flatMap((b, i) => {
      const a = pts[i]!
      return level(a, b)
        ? []
        : [{ wire, x: (a.x + b.x) / 2, y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }]
    }),
  )
  const n = (v: number) => Math.round(v * 100) / 100
  return wires.map((pts, wire) => {
    const first = pts[0]
    if (!first) return ''
    // Where this wire jumps, per run, as distances from the start of the run.
    const runs = pts.slice(1).map((b, i) => {
      const a = pts[i]!
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      const hops = level(a, b)
        ? uprights
            .filter((u) => u.wire !== wire && a.y > u.y0 + 0.1 && a.y < u.y1 - 0.1)
            .map((u) => (u.x - a.x) * Math.sign(b.x - a.x))
            .filter((at) => at >= HOP_MM && at <= length - HOP_MM)
            .sort((p, q) => p - q)
            .filter((at, k, all) => k === 0 || at - all[k - 1]! > 0.5)
        : []
      return { a, b, length, hops }
    })
    let d = `M ${n(first.x)} ${n(first.y)}`
    runs.forEach((run, i) => {
      const ux = (run.b.x - run.a.x) / (run.length || 1)
      const uy = (run.b.y - run.a.y) / (run.length || 1)
      for (const at of run.hops) {
        const y = n(run.a.y)
        d += ` L ${n(run.a.x + ux * (at - HOP_MM))} ${y}`
        d += ` A ${HOP_MM} ${HOP_MM} 0 0 ${ux > 0 ? 1 : 0} ${n(run.a.x + ux * (at + HOP_MM))} ${y}`
      }
      const next = runs[i + 1]
      if (!next) {
        d += ` L ${n(run.b.x)} ${n(run.b.y)}`
        return
      }
      const roomHere = run.hops.length > 0 ? run.length - run.hops.at(-1)! - HOP_MM : run.length / 2
      const roomNext = next.hops.length > 0 ? next.hops[0]! - HOP_MM : next.length / 2
      const r = Math.max(0, Math.min(CORNER_MM, roomHere, roomNext))
      const vx = (next.b.x - next.a.x) / (next.length || 1)
      const vy = (next.b.y - next.a.y) / (next.length || 1)
      d += ` L ${n(run.b.x - ux * r)} ${n(run.b.y - uy * r)}`
      d += ` Q ${n(run.b.x)} ${n(run.b.y)} ${n(run.b.x + vx * r)} ${n(run.b.y + vy * r)}`
    })
    return d
  })
}

/** Smallest key first. An entry whose cost is no longer the best for its state is out of date. */
class Heap {
  private keys: number[] = []
  private states: number[] = []
  private costs: number[] = []
  /** The cost the last popped entry was pushed with. */
  popped = 0
  get size(): number {
    return this.keys.length
  }
  push(key: number, state: number, cost: number): void {
    let i = this.keys.length
    this.keys.push(key)
    this.states.push(state)
    this.costs.push(cost)
    while (i > 0) {
      const up = (i - 1) >> 1
      if (this.keys[up]! <= this.keys[i]!) break
      this.swap(i, up)
      i = up
    }
  }
  pop(): number {
    const top = this.states[0]!
    this.popped = this.costs[0]!
    const key = this.keys.pop()!
    const state = this.states.pop()!
    const cost = this.costs.pop()!
    if (this.keys.length > 0) {
      this.keys[0] = key
      this.states[0] = state
      this.costs[0] = cost
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < this.keys.length && this.keys[l]! < this.keys[m]!) m = l
        if (r < this.keys.length && this.keys[r]! < this.keys[m]!) m = r
        if (m === i) break
        this.swap(i, m)
        i = m
      }
    }
    return top
  }
  private swap(a: number, b: number): void {
    for (const list of [this.keys, this.states, this.costs]) {
      const v = list[a]!
      list[a] = list[b]!
      list[b] = v
    }
  }
}
