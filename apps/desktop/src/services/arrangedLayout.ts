/**
 * The arranged Breadboard view: every part upright, breadboards in the middle with what is plugged
 * into them, the rest in rows above and below, and wires in tidy lanes. It only reads the project;
 * nothing moves in 3D. Pure and deterministic, all lengths in millimetres.
 */
import { partCatalog, type PartManifest } from '@skema/parts'
import { carriedParts } from '@skema/parts/carrying'
import { isScrewed } from '@skema/parts/mounting'
import type { PartInstance, PinRef, Wire } from '@skema/project-format'
import { rotateXZ, yawRadFromQuat, yawToQuaternion } from '@skema/scene'
import { buildPart2DLayouts, type Part2DLayout, type Vec2Mm } from './breadboard2dLayout'
import { drawnSize, pinText } from './partSymbols'
import { LANE_MM, routeWires, type RouteBox, type RouteRequest } from './wireLanes'

export interface ArrangedView {
  /** In the order of the parts. */
  readonly layouts: readonly Part2DLayout[]
  /** Corner points of each wire, from pin to pin. */
  readonly wires: ReadonlyMap<string, readonly Vec2Mm[]>
  /** Corner points of the ribbon cable of each part that has one. */
  readonly ribbons: ReadonlyMap<string, readonly Vec2Mm[]>
  /** The part each part goes with (itself when it stands alone). */
  readonly roots: ReadonlyMap<string, string>
}

type WireEnds = Pick<Wire, 'id' | 'from' | 'to'>
type Side = 'above' | 'below'

/** Something that is placed as one piece: a part alone, or a board with everything on it. */
interface Piece {
  readonly id: string
  readonly breadboard: boolean
  /** Layouts with the root at 0, 0 and upright. */
  layouts: Part2DLayout[]
  x0: number
  x1: number
  y0: number
  y1: number
  x: number
  y: number
}

interface Edge {
  readonly wire: WireEnds
  readonly a: string
  readonly b: string
}

/** Stands for the plug of a ribbon cable, which is not a pin of the part. */
const RIBBON = 'ribbon cable'

const GAP_MM = 8 * LANE_MM
/** Free height next to a row of parts: a little, and two lanes for every wire. */
const channelFor = (wires: number) => snapUp(Math.min(90, 10 + wires * 2 * LANE_MM))
const CARD_HEIGHT_MM = 15.24
const CARD_MAX_PINS = 8
const BOARD_HEIGHT_MM = 35.56
/** Rough width of one letter for a font size of 1 mm. */
const LETTER = 0.58

const snap = (v: number) => Math.round(v / LANE_MM) * LANE_MM
const snapUp = (v: number, step = 2 * LANE_MM) => Math.ceil(v / step - 1e-6) * step
const round2 = (v: number) => Math.round(v * 100) / 100

/** Which part each part goes with. */
function findRoots(
  parts: readonly PartInstance[],
  catalog: ReadonlyMap<string, PartManifest>,
): Map<string, string> {
  const summaries = parts.map((p) => ({
    id: p.id,
    partId: p.partId,
    position: p.transform.position,
    rotation: p.transform.rotation,
  }))
  const ids = new Set(parts.map((p) => p.id))
  const mounts = parts.flatMap((p) =>
    p.mount &&
    !p.mount.ribbon &&
    // A motor on a gearbox is wired like any other: it stands on its own.
    !isScrewed(catalog.get(p.partId)?.mount) &&
    ids.has(p.mount.hostId)
      ? [{ id: p.id, hostId: p.mount.hostId }]
      : [],
  )
  const roots = new Map(parts.map((p) => [p.id, p.id]))
  const boards = parts.filter((p) => p.partId.startsWith('breadboard_')).map((p) => p.id)
  const onBoards = carriedParts({ parts: summaries, mounts, rootIds: boards })
  for (const [id, root] of onBoards) roots.set(id, root)
  const mounted = new Set(mounts.map((m) => m.id))
  const hosts = mounts.map((m) => m.hostId).filter((id) => !onBoards.has(id) && !mounted.has(id))
  const free = summaries.filter((p) => !onBoards.has(p.id))
  for (const [id, root] of carriedParts({ parts: free, mounts, rootIds: hosts })) {
    roots.set(id, root)
  }
  return roots
}

function withPins(
  layout: Part2DLayout,
  size: { widthMm: number; heightMm: number },
  place: (index: number) => readonly [number, number],
  style?: Part2DLayout['style'],
): Part2DLayout {
  return {
    ...layout,
    ...size,
    ...(style ? { style } : {}),
    pins: layout.pins.map((pin, i) => {
      const [lx, ly] = place(i)
      return { ...pin, lx: round2(lx), ly: round2(ly), wx: round2(lx), wy: round2(ly) }
    }),
  }
}

/** One row of pins on the side that faces the middle, with room for the labels and the name. */
function cardLayout(layout: Part2DLayout, facing: Side): Part2DLayout {
  const longest = Math.max(0, ...layout.pins.map((p) => pinText(p).length))
  const pitch = Math.max(5.08, snapUp(longest * 2 * LETTER + 1.4))
  const n = layout.pins.length
  const widthMm = snapUp(Math.max(n * pitch, layout.part.name.length * 3 * LETTER + 5, 22.86))
  const y = CARD_HEIGHT_MM / 2 - 2 * LANE_MM
  return withPins(
    layout,
    { widthMm, heightMm: CARD_HEIGHT_MM },
    (i) => [(i - (n - 1) / 2) * pitch, facing === 'above' ? -y : y],
    'card',
  )
}

/** A loose board: its two rows, wide enough apart for the pin labels and the name in between. */
function boardLayout(layout: Part2DLayout): Part2DLayout {
  if (layout.partId === 'uno') return layout
  const top = layout.pins.filter((p) => p.ly < 0)
  const bottom = layout.pins.filter((p) => p.ly >= 0)
  const count = Math.max(top.length, bottom.length)
  const spread = (row: readonly { lx: number }[]) =>
    Math.max(0, ...row.map((p) => p.lx)) - Math.min(0, ...row.map((p) => p.lx))
  // Pins squeezed onto a short edge, or in a column at one end, get their normal distance back.
  const crowded = (row: readonly { lx: number }[]) => {
    const xs = row.map((p) => p.lx).sort((a, b) => a - b)
    return xs.some((x, i) => i > 0 && x - xs[i - 1]! < 2.3)
  }
  const squeezed =
    Math.max(spread(top), spread(bottom)) < (count - 1) * 2.54 - 0.2 ||
    crowded(top) ||
    crowded(bottom)
  const y = BOARD_HEIGHT_MM / 2 - 2 * LANE_MM
  const reach = squeezed ? 0 : 2 * Math.max(...layout.pins.map((p) => Math.abs(p.lx)))
  const span = Math.max((count - 1) * 2.54, reach)
  return withPins(
    layout,
    {
      widthMm: snapUp(Math.max(span + 7.62, layout.part.name.length * 3.4 * LETTER + 6)),
      heightMm: BOARD_HEIGHT_MM,
    },
    (i) => {
      const pin = layout.pins[i]!
      const row = pin.ly < 0 ? top : bottom
      const x = squeezed ? (row.indexOf(pin) - (row.length - 1) / 2) * 2.54 : pin.lx
      return [x, pin.ly < 0 ? -y : y]
    },
  )
}

/** A small part that lies on its own: its legs come out from under it, so wires meet them outside. */
function looseLayout(l: Part2DLayout, manifest: PartManifest | undefined): Part2DLayout {
  const loose: Part2DLayout = { ...l, style: 'captioned' }
  if (l.pins.length < 2 || l.pins.some((p) => Math.abs(p.ly) > 0.1)) return loose
  const pair = l.pins.length === 2
  if (pair && l.pins.every((p) => Math.abs(p.lx) > l.widthMm / 2 - 0.7)) return loose
  const spread = withPins(loose, l, (i) =>
    pair
      ? [Math.sign(l.pins[i]!.lx) * snapUp(l.widthMm / 2 + 1), 0]
      : [l.pins[i]!.lx, -snapUp(l.heightMm / 2 + 1)],
  )
  return { ...spread, ...drawnSize(spread, manifest) }
}

function measure(piece: Piece): void {
  piece.x0 = piece.y0 = Number.POSITIVE_INFINITY
  piece.x1 = piece.y1 = Number.NEGATIVE_INFINITY
  for (const l of piece.layouts) {
    const b = boxOf(l)
    piece.x0 = Math.min(piece.x0, b.x0)
    piece.x1 = Math.max(piece.x1, b.x1)
    piece.y0 = Math.min(piece.y0, b.y0)
    piece.y1 = Math.max(piece.y1, b.y1)
    // Its USB socket sticks out.
    if (l.partId === 'uno') piece.x0 = Math.min(piece.x0, l.cx - l.widthMm / 2 - 2.5)
    if (l.strip) {
      piece.x0 = Math.min(piece.x0, l.cx - l.strip.widthMm / 2)
      piece.x1 = Math.max(piece.x1, l.cx + l.strip.widthMm / 2)
      piece.y1 = Math.max(piece.y1, l.cy + l.strip.y + l.strip.heightMm)
    }
    if (l.style === 'captioned') {
      const half = (l.part.name.length * 2.6 * LETTER) / 2
      piece.x0 = Math.min(piece.x0, l.cx - half)
      piece.x1 = Math.max(piece.x1, l.cx + half)
      piece.y1 += 5
    }
  }
}

function boxOf(l: Part2DLayout): RouteBox {
  const rad = (l.yawDeg * Math.PI) / 180
  const c = Math.abs(Math.cos(rad)) / 2
  const s = Math.abs(Math.sin(rad)) / 2
  const w = c * l.widthMm + s * l.heightMm
  const h = s * l.widthMm + c * l.heightMm
  return { x0: l.cx - w, x1: l.cx + w, y0: l.cy - h, y1: l.cy + h }
}

function makePiece(
  root: PartInstance,
  members: readonly PartInstance[],
  wires: readonly WireEnds[],
  catalog: ReadonlyMap<string, PartManifest>,
): Piece {
  const yaw = yawRadFromQuat(root.transform.rotation)
  const [ox, , oz] = root.transform.position
  const upright = members.map((p): PartInstance => {
    const [x, z] = rotateXZ(p.transform.position[0] - ox, p.transform.position[2] - oz, -yaw)
    const turn = p === root ? 0 : yawRadFromQuat(p.transform.rotation) - yaw
    const { mount, ...rest } = p
    return {
      ...rest,
      // A board on a ribbon cable stands on its own.
      ...(mount && !mount.ribbon ? { mount } : {}),
      transform: {
        ...p.transform,
        position: [x, p.transform.position[1], z],
        rotation: yawToQuaternion(turn),
      },
    }
  })
  const breadboard = root.partId.startsWith('breadboard_')
  let layouts = buildPart2DLayouts(upright, catalog)
  if (!breadboard && layouts.length === 1) {
    const l = layouts[0]!
    if (drawnSize(l, catalog.get(l.partId))) layouts = [looseLayout(l, catalog.get(l.partId))]
    else if (l.pins.length > CARD_MAX_PINS) layouts = [boardLayout(l)]
    else layouts = [cardLayout(l, 'below')]
  } else if (!breadboard) {
    layouts = withStrips(layouts.map(withRoomForPins), wires)
  }
  const piece: Piece = { id: root.id, breadboard, layouts, x0: 0, x1: 0, y0: 0, y1: 0, x: 0, y: 0 }
  measure(piece)
  return piece
}

/** A board with others mounted on it is at least as wide as its header rows. */
function withRoomForPins(l: Part2DLayout): Part2DLayout {
  const reach = Math.max(0, ...l.pins.map((p) => Math.abs(p.lx)))
  return reach + 2 > l.widthMm / 2 ? { ...l, widthMm: snapUp(2 * reach + 5) } : l
}

/**
 * The pins a mounted board adds (terminals, servo headers) get a strip of their own below, far
 * enough away for the wires that come out of the row above it.
 */
function withStrips(layouts: readonly Part2DLayout[], wires: readonly WireEnds[]): Part2DLayout[] {
  const ends = wires.flatMap((w) => [w.from, w.to])
  const wiresOf = (l: Part2DLayout, take: (pin: Part2DLayout['pins'][number]) => boolean) => {
    const ids = new Set(l.pins.filter(take).map((p) => p.pinId))
    return ends.filter((e) => e.partInstanceId === l.part.id && ids.has(e.pinId)).length
  }
  let edge = Math.max(...layouts.map((l) => boxOf(l).y1))
  let leaving = layouts.reduce(
    (n, l) => n + wiresOf(l, (p) => (!l.mountedOn || p.onHost === true) && p.wy > 0),
    0,
  )
  return layouts.map((l) => {
    const own = l.pins.filter((p) => !p.onHost)
    if (!l.mountedOn || own.length === 0) return l
    const pitch =
      own.length <= CARD_MAX_PINS ? 7.62 : own.length * 5.08 <= l.widthMm + 20 ? 5.08 : 2.54
    const longest = Math.max(...own.map((p) => pinText(p).length))
    const heightMm = own.length <= CARD_MAX_PINS ? 7.62 : Math.max(12.7, snapUp(longest + 5))
    const top = snapUp(edge + (leaving > 0 ? 5.08 + 2 * LANE_MM * leaving : 2 * LANE_MM), LANE_MM)
    edge = top + heightMm
    leaving = wiresOf(l, (p) => !p.onHost)
    return {
      ...l,
      strip: {
        y: round2(top - l.cy),
        widthMm: Math.max(l.widthMm, own.length * pitch + 2.54),
        heightMm,
      },
      pins: l.pins.map((pin) => {
        const i = own.indexOf(pin)
        if (i < 0) return pin
        const wx = round2(l.cx + (i - (own.length - 1) / 2) * pitch)
        const wy = round2(edge - LANE_MM * 1.5)
        return { ...pin, wx, wy, lx: round2(wx - l.cx), ly: round2(wy - l.cy) }
      }),
    }
  })
}

/** The solid pieces of something that is not a breadboard: the board, and each strip below it. */
function solidBoxes(piece: Piece): RouteBox[] {
  const strips = piece.layouts.flatMap((l): RouteBox[] =>
    l.strip
      ? [
          {
            x0: l.cx - l.strip.widthMm / 2,
            x1: l.cx + l.strip.widthMm / 2,
            y0: l.cy + l.strip.y,
            y1: l.cy + l.strip.y + l.strip.heightMm,
          },
        ]
      : [],
  )
  if (strips.length === 0) return [piece]
  return [{ ...piece, y1: Math.max(...piece.layouts.map((l) => boxOf(l).y1)) }, ...strips]
}

function pinOf(piece: Piece, ref: PinRef): { x: number; y: number } {
  const layout = piece.layouts.find((l) => l.part.id === ref.partInstanceId)!
  const pin = layout.pins.find((p) => p.pinId === ref.pinId)
  return pin ? { x: pin.wx, y: pin.wy } : { x: layout.cx, y: layout.cy }
}

/** Puts things as close as possible to where they want to be, in order and without overlaps. */
function spreadOut(items: readonly { want: number; width: number }[], gap: number): number[] {
  const groups: { sum: number; count: number; start: number; width: number }[] = []
  items.forEach((item, i) => {
    // `start` is where the left edge of the group's first item wants to be.
    groups.push({ sum: item.want - item.width / 2, count: 1, start: i, width: item.width })
    while (groups.length > 1) {
      const last = groups[groups.length - 1]!
      const prev = groups[groups.length - 2]!
      if (prev.sum / prev.count + prev.width + gap <= last.sum / last.count) break
      prev.sum += last.sum - last.count * (prev.width + gap)
      prev.count += last.count
      prev.width += gap + last.width
      groups.pop()
    }
  })
  const out: number[] = []
  for (const g of groups) {
    let x = g.sum / g.count
    for (let i = g.start; i < g.start + g.count; i++) {
      out.push(x + items[i]!.width / 2)
      x += items[i]!.width + gap
    }
  }
  return out
}

interface Block {
  readonly pieces: Piece[]
  readonly wires: Map<string, Vec2Mm[]>
  readonly box: RouteBox
}

/** One group of parts that are wired to each other. */
function arrangeGroup(pieces: Piece[], edges: readonly Edge[]): Block {
  const byId = new Map(pieces.map((p) => [p.id, p]))
  const edgesOf = new Map(pieces.map((p) => [p.id, [] as Edge[]]))
  for (const e of edges) {
    edgesOf.get(e.a)!.push(e)
    if (e.b !== e.a) edgesOf.get(e.b)!.push(e)
  }
  const degree = (p: Piece) => edgesOf.get(p.id)!.length
  const isCard = (p: Piece) => p.layouts.length === 1 && p.layouts[0]!.style === 'card'

  let core = pieces.filter((p) => p.breadboard)
  if (core.length === 0) {
    core = [pieces.reduce((best, p) => (degree(p) > degree(best) ? p : best))]
  }
  const placed = new Map<string, { side: Side | 'core'; ring: number }>()
  const coreWidth = core.reduce((w, p) => w + p.x1 - p.x0, 0) + (core.length - 1) * 2 * GAP_MM
  let left = -coreWidth / 2
  for (const p of core) {
    p.x = snap(left - p.x0)
    p.y = 0
    left += p.x1 - p.x0 + 2 * GAP_MM
    placed.set(p.id, { side: 'core', ring: 0 })
  }

  const widest = Math.max(coreWidth + 40, 190)
  const rings: Record<Side, Piece[][]> = { above: [], below: [] }
  const widthOf = (row: readonly Piece[]) => row.reduce((w, p) => w + p.x1 - p.x0 + GAP_MM, -GAP_MM)
  const put = (p: Piece, side: Side, from: number) => {
    let ring = Math.max(1, from)
    while (rings[side][ring - 1]?.length) {
      if (widthOf([...rings[side][ring - 1]!, p]) <= widest) break
      ring++
    }
    while (rings[side].length < ring) rings[side].push([])
    rings[side][ring - 1]!.push(p)
    placed.set(p.id, { side, ring })
  }

  const waiting = pieces.filter((p) => !placed.has(p.id))
  // Boards first, then whatever has most wires to things that already have their place.
  while (waiting.length > 0) {
    const score = (p: Piece) =>
      (isCard(p) || p.layouts[0]!.style ? 0 : 1000) +
      edgesOf.get(p.id)!.filter((e) => placed.has(e.a === p.id ? e.b : e.a)).length * 10 +
      degree(p)
    const next = waiting.reduce((best, p) => (score(p) > score(best) ? p : best))
    waiting.splice(waiting.indexOf(next), 1)

    let above = 0
    let below = 0
    let ring = 1
    for (const e of edgesOf.get(next.id)!) {
      const mine = e.a === next.id ? e.wire.from : e.wire.to
      const otherId = e.a === next.id ? e.b : e.a
      const at = placed.get(otherId)
      if (!at || otherId === next.id) continue
      const other = byId.get(otherId)!
      const target = pinOf(other, e.a === next.id ? e.wire.to : e.wire.from)
      if (at.side === 'core') {
        // A board shows the core its busiest row; anything else goes to the nearer side.
        const own = isCard(next) ? 0 : pinOf(next, mine).y
        if (own > 3) above++
        else if (own < -3) below++
        if (target.y < 0) above += 0.6
        else below += 0.6
      } else {
        if (at.side === 'above') above += 0.5
        else below += 0.5
        // On the far row of that board: stand behind it.
        const far = at.side === 'above' ? target.y < 0 : target.y > 0
        if (far && !isCard(other)) ring = Math.max(ring, at.ring + 1)
      }
    }
    const load = (side: Side) => widthOf(rings[side].flat()) / 60
    const side: Side = above - load('above') >= below - load('below') ? 'above' : 'below'
    const direct = edgesOf
      .get(next.id)!
      .some((e) => placed.get(e.a === next.id ? e.b : e.a)?.side === 'core')
    put(next, side, direct ? 1 : ring)
    if (isCard(next)) {
      next.layouts = [cardLayout(next.layouts[0]!, side === 'above' ? 'below' : 'above')]
      measure(next)
    }
  }

  // Rows: order and place by where the wires go, then stack the rows outwards.
  const coreTop = Math.min(...core.map((p) => p.y0))
  const coreBottom = Math.max(...core.map((p) => p.y1))
  const wantOf = (p: Piece): number | null => {
    const xs = edgesOf.get(p.id)!.flatMap((e) => {
      const otherId = e.a === p.id ? e.b : e.a
      const at = placed.get(otherId)!
      const mine = placed.get(p.id)!
      if (otherId === p.id || (at.side !== 'core' && !done.has(otherId))) return []
      const other = byId.get(otherId)!
      const own = pinOf(p, e.a === p.id ? e.wire.from : e.wire.to)
      const x = other.x + pinOf(other, e.a === p.id ? e.wire.to : e.wire.from).x - own.x
      return at.side === 'core' || at.side === mine.side ? [x, x] : [x]
    })
    return xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null
  }
  const done = new Set(core.map((p) => p.id))
  for (let round = 0; round < 3; round++) {
    for (const side of ['above', 'below'] as const) {
      for (const row of rings[side]) {
        const items = row
          .map((p, i) => ({ p, i, want: wantOf(p) ?? 0 }))
          .sort((a, b) => a.want - b.want || a.i - b.i)
        const xs = spreadOut(
          items.map(({ p, want }) => ({ want: want + (p.x0 + p.x1) / 2, width: p.x1 - p.x0 })),
          GAP_MM,
        )
        items.forEach(({ p }, i) => {
          p.x = snap(xs[i]! - (p.x0 + p.x1) / 2)
          done.add(p.id)
        })
      }
    }
  }
  for (const side of ['above', 'below'] as const) {
    let edge = side === 'above' ? coreTop : coreBottom
    for (const row of rings[side]) {
      if (row.length === 0) continue
      const count = edges.filter((e) => row.some((p) => p.id === e.a || p.id === e.b)).length
      const channel = channelFor(count)
      let next = edge
      for (const p of row) {
        p.y = snap(side === 'above' ? edge - channel - p.y1 : edge + channel - p.y0)
        next = side === 'above' ? Math.min(next, p.y + p.y0) : Math.max(next, p.y + p.y1)
      }
      edge = next
    }
  }

  const box: RouteBox = {
    x0: Math.min(...pieces.map((p) => p.x + p.x0)),
    x1: Math.max(...pieces.map((p) => p.x + p.x1)),
    y0: Math.min(...pieces.map((p) => p.y + p.y0)),
    y1: Math.max(...pieces.map((p) => p.y + p.y1)),
  }
  const wires = route(pieces, edges, byId, placed, box)
  for (const pts of wires.values()) {
    for (const p of pts) {
      box.x0 = Math.min(box.x0, p.x)
      box.x1 = Math.max(box.x1, p.x)
      box.y0 = Math.min(box.y0, p.y)
      box.y1 = Math.max(box.y1, p.y)
    }
  }
  return { pieces, wires, box }
}

function route(
  pieces: readonly Piece[],
  edges: readonly Edge[],
  byId: ReadonlyMap<string, Piece>,
  placed: ReadonlyMap<string, { side: Side | 'core' }>,
  box: RouteBox,
): Map<string, Vec2Mm[]> {
  if (edges.length === 0) return new Map()
  const move = (p: Piece, b: RouteBox): RouteBox => ({
    x0: b.x0 + p.x,
    x1: b.x1 + p.x,
    y0: b.y0 + p.y,
    y1: b.y1 + p.y,
  })
  const closed: RouteBox[] = []
  const open: RouteBox[] = []
  const covered: RouteBox[] = []
  const holes: Vec2Mm[] = []
  for (const p of pieces) {
    if (!p.breadboard) {
      closed.push(...solidBoxes(p).map((b) => move(p, b)))
      continue
    }
    for (const l of p.layouts) {
      if (l.isBreadboard) {
        open.push(move(p, boxOf(l)))
        for (const h of l.pins) holes.push({ x: h.wx + p.x, y: h.wy + p.y })
      } else covered.push(move(p, boxOf(l)))
    }
  }
  /** Where a wire leaves a pin: straight out of the part, over its nearest edge. */
  const end = (piece: Piece, ref: PinRef) => {
    const pin = pinOf(piece, ref)
    const at = { x: round2(pin.x + piece.x), y: round2(pin.y + piece.y) }
    if (piece.breadboard) return { at, exit: 0 }
    const side = placed.get(piece.id)?.side
    if (ref.pinId === RIBBON) {
      const up = side === 'below'
      return { at: { x: at.x, y: piece.y + (up ? piece.y0 : piece.y1) }, exit: up ? -0.01 : 0.01 }
    }
    const box = solidBoxes(piece).find((b) => pin.y >= b.y0 && pin.y <= b.y1) ?? piece
    const middle = (box.y0 + box.y1) / 2
    const up = Math.abs(pin.y - middle) < 1.5 ? side === 'below' : pin.y < middle
    return { at, exit: up ? piece.y + box.y0 - at.y : piece.y + box.y1 - at.y }
  }
  const requests = edges.map((e): RouteRequest => ({
    id: e.wire.id,
    from: end(byId.get(e.a)!, e.wire.from),
    to: end(byId.get(e.b)!, e.wire.to),
  }))
  return routeWires({ box, closed, open, covered, holes, requests })
}

export function arrangeView(
  parts: readonly PartInstance[],
  wires: readonly WireEnds[],
  catalog: ReadonlyMap<string, PartManifest> = partCatalog,
): ArrangedView {
  const roots = findRoots(parts, catalog)
  const pieces = new Map<string, Piece>()
  for (const p of parts) {
    if (roots.get(p.id) !== p.id) continue
    const members = parts.filter((m) => roots.get(m.id) === p.id)
    pieces.set(p.id, makePiece(p, members, wires, catalog))
  }
  const ribbons = parts.flatMap((p): WireEnds[] =>
    p.mount?.ribbon
      ? [
          {
            id: `${RIBBON}:${p.id}`,
            from: { partInstanceId: p.id, pinId: RIBBON },
            to: { partInstanceId: p.mount.hostId, pinId: RIBBON },
          },
        ]
      : [],
  )
  const edges = [...wires, ...ribbons].flatMap((wire): Edge[] => {
    const a = roots.get(wire.from.partInstanceId)
    const b = roots.get(wire.to.partInstanceId)
    return a !== undefined && b !== undefined ? [{ wire, a, b }] : []
  })

  // Groups of pieces that are wired to each other.
  const group = new Map([...pieces.keys()].map((id) => [id, id]))
  const find = (id: string): string => (group.get(id) === id ? id : find(group.get(id)!))
  for (const e of edges) group.set(find(e.b), find(e.a))
  const byGroup = new Map<string, Piece[]>()
  for (const [id, p] of pieces) byGroup.set(find(id), [...(byGroup.get(find(id)) ?? []), p])

  const blocks = [...byGroup].map(([id, members]) =>
    arrangeGroup(
      members,
      edges.filter((e) => find(e.a) === id),
    ),
  )
  const area = (b: Block) => (b.box.x1 - b.box.x0) * (b.box.y1 - b.box.y0)
  blocks.sort((a, b) => b.pieces.length - a.pieces.length || area(b) - area(a))

  // The groups next to each other, in rows of about the shape of a screen.
  const total = blocks.reduce((sum, b) => sum + area(b) * 1.3, 0)
  const rowWidth = Math.max(Math.sqrt(total * 1.7), ...blocks.map((b) => b.box.x1 - b.box.x0))
  const layouts = new Map<string, Part2DLayout>()
  const routed = new Map<string, readonly Vec2Mm[]>()
  let x = 0
  let y = 0
  let rowHeight = 0
  for (const b of blocks) {
    const width = b.box.x1 - b.box.x0
    if (x > 0 && x + width > rowWidth + 1) {
      x = 0
      y += rowHeight + 3 * GAP_MM
      rowHeight = 0
    }
    const dx = snap(x - b.box.x0)
    const dy = snap(y - b.box.y0)
    for (const p of b.pieces) {
      for (const l of p.layouts) {
        layouts.set(l.part.id, shift(l, p.x + dx, p.y + dy))
      }
    }
    for (const [id, pts] of b.wires) {
      routed.set(
        id,
        pts.map((q) => ({ x: round2(q.x + dx), y: round2(q.y + dy) })),
      )
    }
    x += width + 3 * GAP_MM
    rowHeight = Math.max(rowHeight, b.box.y1 - b.box.y0)
  }
  const real = new Map(parts.map((p) => [p.id, p]))
  return {
    layouts: parts.map((p) => ({ ...layouts.get(p.id)!, part: real.get(p.id)! })),
    wires: new Map([...routed].filter(([id]) => !id.startsWith(RIBBON))),
    ribbons: new Map(
      ribbons.flatMap((r) => {
        const pts = routed.get(r.id)
        return pts ? [[r.from.partInstanceId, pts] as const] : []
      }),
    ),
    roots,
  }
}

function shift(l: Part2DLayout, dx: number, dy: number): Part2DLayout {
  return {
    ...l,
    cx: round2(l.cx + dx),
    cy: round2(l.cy + dy),
    pins: l.pins.map((p) => ({ ...p, wx: round2(p.wx + dx), wy: round2(p.wy + dy) })),
  }
}
