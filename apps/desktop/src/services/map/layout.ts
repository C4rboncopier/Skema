import type { MapLine, MapStation, SystemMap } from './systemMap'

export interface Point {
  readonly x: number
  readonly y: number
}

export interface PlacedStation extends MapStation {
  readonly x: number
  /** Centre of the station. */
  readonly y: number
  readonly height: number
  /** Where its name goes: beside an end station, above and below any other. */
  readonly text: 'left' | 'right' | 'stack'
}

export interface PlacedLine extends MapLine {
  readonly points: readonly Point[]
  readonly path: string
  readonly labelAt: Point & { readonly anchor: 'start' | 'middle' | 'end' }
  /** Hidden where lines leave a station too close together. */
  readonly labelShown: boolean
}

export interface MapLayout {
  readonly width: number
  readonly height: number
  readonly stations: readonly PlacedStation[]
  readonly lines: readonly PlacedLine[]
}

export const STATION_WIDTH = 20
const LINE_GAP = 11
const ROW = 50
/** Room for a name above and a value below. */
const TALL_ROW = 82
const COLUMN = 156
const SIDE_TEXT = 158
const CHANNEL = 9

const LETTER = 7.2
/** Room beside a name for the vertical part of a line. */
const NAME_GAP = 10
/** A board also shows what it said last, below it. */
const BOARD_NOTE = 46
/** Any other part its value, such as "1 of 2 on". */
const VALUE_NOTE = 30

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text

/** The name as the map writes it. */
export const stationName = (s: MapStation) =>
  cut(s.folded > 0 ? `${s.name} and ${s.folded} parts` : s.name, 22)

const halfText = (s: MapStation) =>
  Math.max((stationName(s).length * LETTER) / 2, s.kind === 'board' ? BOARD_NOTE : VALUE_NOTE)

/** Where a station's name is. */
export function stationTextBox(s: PlacedStation) {
  const width = stationName(s).length * LETTER
  if (s.text === 'stack') {
    const base = s.y - s.height / 2 - 10
    return { left: s.x - width / 2, right: s.x + width / 2, top: base - 11, bottom: base + 3 }
  }
  const [left, right] =
    s.text === 'left' ? [s.x - 20 - width, s.x - 20] : [s.x + 20, s.x + 20 + width]
  return { left, right, top: s.y - 16, bottom: s.y + 8 }
}

/** The buttons in the top right corner of the map. */
const BUTTONS = { width: 172, height: 44 }

/** Fits the map in its box, beside the buttons where it would reach under them. */
export function fitMap(
  map: { width: number; height: number },
  box: { width: number; height: number },
  smallest: number,
) {
  const within = (width: number) => {
    const wanted = Math.min(width / map.width, box.height / map.height, 1.12)
    const scale = Math.max(smallest, wanted)
    return {
      scale,
      x: Math.max(0, (width - map.width * scale) / 2),
      y: Math.max(0, (box.height - map.height * scale) / 2),
    }
  }
  const view = within(box.width)
  const underButtons =
    view.y < BUTTONS.height && view.x + map.width * view.scale > box.width - BUTTONS.width
  if (!underButtons) return view
  const beside = within(Math.max(1, box.width - BUTTONS.width))
  const fits = beside.x + map.width * beside.scale <= box.width - BUTTONS.width
  // Too wide for that at a readable size: below them instead.
  return fits ? beside : { ...beside, y: Math.max(beside.y, BUTTONS.height / 2) }
}

type Draft = { -readonly [K in keyof PlacedStation]: PlacedStation[K] }

const stationHeight = (lines: number) => STATION_WIDTH + Math.max(0, lines - 1) * LINE_GAP

/** Places stations in columns, one band per board, and draws every line with 45 degree bends. */
export function layoutSystemMap(map: SystemMap): MapLayout {
  const boards = map.stations.filter((s) => s.kind === 'board')
  const isNet = (s: MapStation) => ['router', 'broker', 'service', 'dashboard'].includes(s.kind)
  const net = map.stations.filter(isNet)
  const boardIds = new Set(boards.map((b) => b.id))
  const byId = new Map(map.stations.map((s) => [s.id, s]))

  // How far right a part sits: 1 = wired to its board, 2 = driven by such a part, and so on.
  const others = map.stations.filter((s) => s.kind !== 'board' && !isNet(s))
  const isLeft = (s: MapStation) => s.kind === 'input' || s.kind === 'power'
  const leftIds = new Set(others.filter(isLeft).map((s) => s.id))
  const neighbours = new Map<string, string[]>()
  for (const l of map.lines) {
    neighbours.set(l.from, [...(neighbours.get(l.from) ?? []), l.to])
    neighbours.set(l.to, [...(neighbours.get(l.to) ?? []), l.from])
  }
  const near = (s: MapStation) => neighbours.get(s.id) ?? []
  const depth = new Map<string, number>()
  const rightSide = others.filter((s) => !isLeft(s))
  const spread = (seeds: readonly MapStation[]) => {
    let now = seeds.filter((s) => !depth.has(s.id))
    for (let d = 1; now.length > 0; d++) {
      for (const s of now) depth.set(s.id, d)
      const next = new Set(now.flatMap(near))
      now = rightSide.filter((s) => next.has(s.id) && !depth.has(s.id))
    }
  }
  spread(rightSide.filter((s) => near(s).some((id) => boardIds.has(id))))
  // Without a board the row starts at the inputs.
  spread(rightSide.filter((s) => near(s).some((id) => leftIds.has(id))))
  for (const s of rightSide) spread([s])

  // The network runs along the top, right of whatever carries it.
  const netIds = new Set(net.map((s) => s.id))
  const base = Math.max(
    boards.length > 0 ? 0 : -1,
    ...rightSide.filter((s) => near(s).some((id) => netIds.has(id))).map((s) => depth.get(s.id)!),
  )
  const NET_Y = 44
  const netColumn: Record<string, number> = { router: 1, broker: 2, service: 2, dashboard: 3 }

  const columnOf = (s: MapStation): number =>
    isLeft(s)
      ? -1
      : s.kind === 'board'
        ? 0
        : isNet(s)
          ? base + netColumn[s.kind]!
          : depth.get(s.id)!
  /** As tall as the lines on its busier side. */
  const heightOf = (s: MapStation) => {
    const own = columnOf(s)
    const before = near(s).filter((id) => {
      const other = byId.get(id)
      return other !== undefined && columnOf(other) < own
    }).length
    return stationHeight(Math.max(before, near(s).length - before))
  }
  const textOf = (s: MapStation): Draft['text'] =>
    isLeft(s)
      ? 'left'
      : s.kind === 'board' ||
          isNet(s) ||
          // Lines to a column further right pass it: they keep off a name above it, not beside it.
          rightSide.some((o) => o.boardId === s.boardId && depth.get(o.id)! > depth.get(s.id)!) ||
          near(s).some((id) => netIds.has(id))
        ? 'stack'
        : 'right'

  // A column is as wide as its names, the lines leaving it, a label and the next names need.
  const rightward = map.stations.filter((s) => !isLeft(s))
  const widest = (column: number, extra: (s: MapStation) => number) =>
    Math.max(
      0,
      ...rightward
        .filter((s) => columnOf(s) === column && textOf(s) === 'stack')
        .map((s) => halfText(s) + extra(s)),
    )
  const leaving = (s: MapStation) => NAME_GAP + Math.min(near(s).length, 8) * CHANNEL
  const LABEL_ROOM = 62
  const columnX = [
    others.some(isLeft) ? SIDE_TEXT + Math.max(COLUMN, widest(0, leaving) + LABEL_ROOM) : 74,
  ]
  const columns = Math.max(0, ...rightward.map(columnOf))
  for (let i = 1; i <= columns; i++) {
    const wide = widest(i - 1, leaving) + LABEL_ROOM + widest(i, () => 0)
    columnX[i] = columnX[i - 1]! + Math.max(COLUMN, wide)
  }

  const placed = new Map<string, Draft>()
  const put = (s: MapStation, x: number, y: number, height: number, text: Draft['text']) =>
    placed.set(s.id, { ...s, x, y, height, text })

  const netRows = new Map<number, number>()
  for (const s of net) {
    const column = columnOf(s)
    const row = netRows.get(column) ?? 0
    netRows.set(column, row + 1)
    put(s, columnX[column]!, NET_Y + row * TALL_ROW, STATION_WIDTH, 'stack')
  }
  const netHeight = net.length > 0 ? NET_Y + (Math.max(...netRows.values()) - 1) * TALL_ROW + 46 : 0

  let top = 22
  for (const board of [...boards, null]) {
    const mine = others.filter((s) => s.boardId === (board?.id ?? null))
    if (!board && mine.length === 0) continue
    const left = mine.filter(isLeft)

    const column = (list: readonly MapStation[], from: number) => {
      let y = from
      // A part behind another one sits on the same line where there is room.
      const wanted = (s: MapStation) =>
        Math.min(
          ...near(s)
            .filter((id) => (depth.get(id) ?? Infinity) < (depth.get(s.id) ?? 0))
            .map((id) => placed.get(id)?.y ?? Infinity),
        )
      const sorted = [...list].sort((a, b) => {
        const [p, q] = [wanted(a), wanted(b)]
        return p === q ? 0 : p - q
      })
      for (const s of sorted) {
        const height = heightOf(s)
        const text = textOf(s)
        const row = (text === 'stack' ? TALL_ROW : ROW) + height - STATION_WIDTH
        const at = Math.max(y + row / 2, Number.isFinite(wanted(s)) ? wanted(s) : 0)
        put(s, isLeft(s) ? SIDE_TEXT : columnX[columnOf(s)]!, at, height, text)
        y = at + row / 2
      }
      return y
    }
    const bottoms = [column(left, top)]
    for (let d = 1; d <= columns; d++) {
      const list = mine.filter((s) => depth.get(s.id) === d)
      if (list.length > 0) bottoms.push(column(list, Math.max(top, netHeight)))
    }
    // A part that drives others stands level with them, or its lines run over those of its neighbours.
    for (let d = columns - 1; d >= 1; d--) {
      let floor = Infinity
      const upwards = mine.filter((s) => depth.get(s.id) === d).map((s) => placed.get(s.id)!)
      for (const s of upwards.sort((a, b) => b.y - a.y)) {
        const half = ((s.text === 'stack' ? TALL_ROW : ROW) + s.height - STATION_WIDTH) / 2
        const driven = near(s).filter((id) => depth.get(id) === d + 1)
        const ys = driven.flatMap((id) => placed.get(id)?.y ?? [])
        const level = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : s.y
        s.y = Math.max(s.y, Math.min(floor - half, level))
        floor = s.y - half
        bottoms.push(s.y + half)
      }
    }
    let bottom = Math.max(...bottoms)
    if (board) {
      // Level with what it is wired to, so a single line runs straight.
      const height = heightOf(board)
      const ends = near(board).flatMap((id) => (boardIds.has(id) ? [] : (placed.get(id) ?? [])))
      const middle = ends.length
        ? (Math.min(...ends.map((s) => s.y)) + Math.max(...ends.map((s) => s.y))) / 2
        : top + ROW / 2
      const y = Math.max(top + height / 2 + 12, middle)
      bottom = Math.max(bottom, y + height / 2 + 28)
      put(board, columnX[0]!, y, height, 'stack')
    }
    top = bottom + 14
  }

  const stations = [...placed.values()]
  const lines = routeLines(map.lines, placed)
  const rightEdge = Math.max(
    0,
    ...stations.map((s) => s.x + (s.text === 'right' ? SIDE_TEXT : 74)),
    ...lines.flatMap((l) => l.points.map((p) => p.x + 20)),
  )
  const height = Math.max(
    netHeight,
    ...stations.map((s) => s.y + s.height / 2 + (s.text === 'stack' ? 34 : 16)),
  )
  return { width: rightEdge, height, stations, lines }
}

function routeLines(lines: readonly MapLine[], placed: ReadonlyMap<string, Draft>): PlacedLine[] {
  // Each station side has its lines in the order of where they go, so they do not cross at the station.
  interface End {
    line: MapLine
    other: Draft
  }
  const sides = new Map<string, End[]>()
  const sideOf = (s: Draft, other: Draft) => (other.x < s.x ? 'l' : 'r')
  for (const line of lines) {
    const from = placed.get(line.from)
    const to = placed.get(line.to)
    if (!from || !to) continue
    for (const [s, other] of [
      [from, to],
      [to, from],
    ] as const) {
      const key = `${s.id}|${sideOf(s, other)}`
      const list = sides.get(key) ?? []
      list.push({ line, other })
      sides.set(key, list)
    }
  }
  const port = new Map<string, { y: number; index: number; count: number }>()
  for (const [key, ends] of sides) {
    const s = placed.get(key.slice(0, -2))!
    ends.sort((a, b) => a.other.y - b.other.y || a.other.x - b.other.x)
    ends.forEach((end, index) => {
      port.set(`${s.id}|${end.line.id}`, {
        y: s.y + (index - (ends.length - 1) / 2) * LINE_GAP,
        index,
        count: ends.length,
      })
    })
  }

  // Lines turn beside the names of their column, never through them.
  const clear = new Map<number, number>()
  for (const s of placed.values()) {
    const room = s.text === 'stack' ? halfText(s) + NAME_GAP : 26
    clear.set(s.x, Math.max(clear.get(s.x) ?? 26, room))
  }

  const out: PlacedLine[] = []
  for (const line of lines) {
    const from = placed.get(line.from)
    const to = placed.get(line.to)
    if (!from || !to) continue
    const p1 = port.get(`${from.id}|${line.id}`)!
    const p2 = port.get(`${to.id}|${line.id}`)!
    // The busier end holds the vertical parts of its lines, side by side and in order.
    const hubIsFrom = p1.count >= p2.count
    const hub = hubIsFrom ? from : to
    const other = hubIsFrom ? to : from
    const hubPort = hubIsFrom ? p1 : p2
    const otherPort = hubIsFrom ? p2 : p1
    const right = other.x >= hub.x ? 1 : -1
    const goesUp = otherPort.y < hubPort.y
    const lane = goesUp ? hubPort.index : hubPort.count - 1 - hubPort.index
    const channel = hub.x + right * (clear.get(hub.x)! + Math.min(lane, 7) * CHANNEL)

    const hubPoint = { x: hub.x, y: hubPort.y }
    const farPoint = { x: other.x, y: otherPort.y }
    const points = bend(hubPoint, farPoint, channel, right)
    const last = points[points.length - 2] ?? hubPoint
    if (hubIsFrom) points.reverse()
    points.reverse()

    const sameColumn = Math.abs(other.x - hub.x) < 1
    const single = otherPort.count === 1
    const below = !single && otherPort.index === otherPort.count - 1
    const name = other.text === 'stack' ? right * halfText(other) : right * (STATION_WIDTH / 2)
    const straightX = (last.x + farPoint.x - name) / 2
    out.push({
      ...line,
      points,
      path: points.map((p, i) => `${i ? 'L' : 'M'}${round(p.x)} ${round(p.y)}`).join(' '),
      labelAt: sameColumn
        ? { x: channel + 9, y: (hubPort.y + otherPort.y) / 2 + 4, anchor: 'start' }
        : { x: straightX, y: farPoint.y + (below ? 17 : -8), anchor: 'middle' },
      labelShown: sameColumn || single || otherPort.index === 0 || below,
    })
  }
  return out
}

const round = (v: number) => Math.round(v * 100) / 100

/** Horizontal, 45 degree, vertical, 45 degree, horizontal; from the hub to the far end. */
function bend(a: Point, b: Point, channel: number, right: number): Point[] {
  const dy = b.y - a.y
  if (Math.abs(dy) < 0.5) return [a, { x: b.x, y: a.y }]
  // Two stations in one column: out to the side and back.
  const sameColumn = Math.abs(b.x - a.x) < 1
  const cut = Math.min(8, Math.abs(dy) / 2)
  const down = Math.sign(dy)
  const back = sameColumn ? -right : right
  return [
    a,
    { x: channel - right * cut, y: a.y },
    { x: channel, y: a.y + down * cut },
    { x: channel, y: b.y - down * cut },
    { x: channel + back * cut, y: b.y },
    b,
  ]
}
