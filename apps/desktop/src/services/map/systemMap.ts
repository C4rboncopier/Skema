import type { PinRef, ProjectDocument } from '@skema/project-format'
import { makePinKey } from '@skema/sim-core'
import { isWifiBoard, WIFI_ROUTER_PART_ID } from '@/services/networkFormat'
import { getEffectiveManifestCatalog } from '@/services/partsCatalog'
import { solveProjectNets } from '@/services/wireService'
import { signalOfPins, type Catalog, type PartsById, type Signal } from './signals'

export type StationKind =
  'input' | 'board' | 'driver' | 'output' | 'power' | 'router' | 'broker' | 'service' | 'dashboard'

export interface MapStation {
  /** Part id, or `broker`, `dashboard` or a service's host name. */
  readonly id: string
  readonly name: string
  readonly kind: StationKind
  readonly partId: string | null
  /** The board this part belongs to: the first one it is wired to. */
  readonly boardId: string | null
  /** Parts folded into this board. */
  readonly folded: number
}

export interface MapLine {
  readonly id: string
  readonly from: string
  readonly to: string
  readonly signal: Signal
  readonly label: string
  /** Pins whose level is the level of this line, the board's first. */
  readonly pins: readonly PinRef[]
  readonly wireIds: readonly string[]
}

export interface SystemMap {
  readonly stations: readonly MapStation[]
  readonly lines: readonly MapLine[]
}

export interface SystemMapOptions {
  readonly catalog?: Catalog
  /** Also draw power and ground. */
  readonly power?: boolean
  /** Boards drawn as one station together with their parts. */
  readonly folded?: ReadonlySet<string>
  /** Hosts other than the broker that something talked to. */
  readonly services?: readonly string[]
  /** The router each board is connected to, while running. */
  readonly routerOf?: Readonly<Record<string, string | null>>
}

export const BROKER_ID = 'broker'
export const DASHBOARD_ID = 'dashboard'
export const MOCK_SERVER_HOST = 'api.skema.local'

/** Parts a signal passes straight through. */
const PASS_THROUGH = /^(resistor|cap_|diode_|zener_)/
/** Drawn nowhere: no electrical life of their own. */
const LOOSE = new Set(['rfid_card', 'rfid_tag'])
const DRIVERS = /^(mosfet|npn|pnp|tip)/

function kindOf(partId: string, catalog: Catalog): StationKind | 'pass' | 'hidden' {
  const manifest = catalog.get(partId)
  if (partId === WIFI_ROUTER_PART_ID) return 'router'
  if (LOOSE.has(partId)) return 'hidden'
  if (PASS_THROUGH.test(partId)) return 'pass'
  switch (manifest?.category) {
    case 'boards':
      return 'board'
    case 'sensors':
    case 'input':
      return 'input'
    case 'drivers':
    case 'ics':
      return 'driver'
    case 'power':
      return 'power'
    case 'prototyping':
    case 'mechanics':
      return 'hidden'
    case 'shields':
      // Shields that only bring the board's pins out are part of the board.
      return manifest.fidelity === 'logic-level' ? 'hidden' : 'driver'
    default:
      return DRIVERS.test(partId) ? 'driver' : 'output'
  }
}

/** `TRIG` reads as a word, `SDA` as an abbreviation. */
function pinWord(id: string): string {
  return /^(TRIG|ECHO|DATA|OUT|WIPER)$/i.test(id)
    ? id[0]!.toUpperCase() + id.slice(1).toLowerCase()
    : id
}
const SERIAL_PIN = /^(TX|RX|U0T|U0R|TX\d|RX\d|D[01])$/i
const PLAIN_PIN = /^(\d+|positive|negative|anode|cathode|common|[abc]|com)$/i

interface Net {
  readonly pins: PinRef[]
  readonly wireIds: string[]
}

/** The project's nets with resistors and diodes bridged, except into power and ground. */
export function signalNets(
  project: Pick<ProjectDocument, 'parts' | 'wires'>,
  catalog: Catalog,
  parts: PartsById,
) {
  const solved = solveProjectNets(project, catalog)
  const nets = new Map<string, Net & { signal: Signal }>()
  for (const net of solved.nets) {
    nets.set(net.id, {
      pins: [...net.pins],
      wireIds: [],
      signal: signalOfPins(net.pins, parts, catalog),
    })
  }
  for (const wire of project.wires) {
    const id = solved.pinToNetId.get(makePinKey(wire.from.partInstanceId, wire.from.pinId))
    if (id) nets.get(id)?.wireIds.push(wire.id)
  }
  const parent = new Map<string, string>()
  const root = (id: string): string => {
    const up = parent.get(id)
    return up === undefined ? id : root(up)
  }
  const isRail = (id: string) => ['power', 'ground'].includes(nets.get(id)!.signal)
  for (const part of parts.values()) {
    if (kindOf(part.partId, catalog) !== 'pass') continue
    const [a, b] = (catalog.get(part.partId)?.pins ?? []).map((p) =>
      solved.pinToNetId.get(makePinKey(part.id, p.id)),
    )
    if (!a || !b || !nets.has(a) || !nets.has(b) || isRail(a) || isRail(b)) continue
    const [ra, rb] = [root(a), root(b)]
    if (ra !== rb) parent.set(rb, ra)
  }
  const merged = new Map<string, Net & { rail: Signal | null }>()
  for (const [id, net] of nets) {
    const key = root(id)
    const into = merged.get(key) ?? { pins: [], wireIds: [], rail: null }
    merged.set(key, {
      pins: [...into.pins, ...net.pins],
      wireIds: [...into.wireIds, ...net.wireIds],
      rail: isRail(id) ? net.signal : into.rail,
    })
  }
  // In the order the wires were made, so the map does not reshuffle on every edit.
  const position = new Map(project.wires.map((w, i) => [w.id, i]))
  const first = (net: Net) =>
    net.wireIds.reduce((low, id) => Math.min(low, position.get(id) ?? Infinity), Infinity)
  return [...merged.values()].sort((a, b) => {
    const [x, y] = [first(a), first(b)]
    return x === y ? 0 : x - y
  })
}

/** The whole system as stations and lines (DESIGN.md, "The live map"). */
export function buildSystemMap(
  project: Pick<ProjectDocument, 'parts' | 'wires' | 'dashboard'>,
  options: SystemMapOptions = {},
): SystemMap {
  const catalog = options.catalog ?? getEffectiveManifestCatalog()
  const parts = new Map(project.parts.map((p) => [p.id, p]))
  const kinds = new Map(project.parts.map((p) => [p.id, kindOf(p.partId, catalog)]))
  const isStation = (id: string) => {
    const kind = kinds.get(id)
    return kind !== undefined && kind !== 'pass' && kind !== 'hidden'
  }

  interface Draft {
    from: string
    to: string
    signal: Signal
    pins: PinRef[]
    /** The pin at the part's end, and at the board's end. */
    partPin: PinRef
    boardPin: PinRef
    wireIds: string[]
  }
  const drafts: Draft[] = []
  const stacked = new Map<string, Draft>()

  for (const net of signalNets(project, catalog, parts)) {
    if (net.rail && !options.power) continue
    // One pin per station on this net, the board's first.
    const first = new Map<string, PinRef>()
    for (const pin of net.pins) {
      if (isStation(pin.partInstanceId) && !first.has(pin.partInstanceId)) {
        first.set(pin.partInstanceId, pin)
      }
    }
    if (first.size < 2) continue
    const order: StationKind[] = net.rail
      ? ['power', 'board', 'driver', 'input', 'output']
      : ['board', 'driver', 'input', 'output', 'power']
    const members = [...first.values()].sort(
      (a, b) =>
        order.indexOf(kinds.get(a.partInstanceId) as StationKind) -
        order.indexOf(kinds.get(b.partInstanceId) as StationKind),
    )
    const [hub, ...rest] = members as [PinRef, ...PinRef[]]
    for (const other of rest) {
      const hubId = hub.partInstanceId
      const otherId = other.partInstanceId
      const isShield = catalog.get(parts.get(otherId)!.partId)?.category === 'shields'
      if (isShield && kinds.get(hubId) === 'board') {
        // A shield sits on the board with dozens of pins: one line.
        if (net.rail) continue
        const key = `${hubId}|${otherId}`
        const seen = stacked.get(key)
        if (seen) seen.pins.push(hub)
        else {
          const draft: Draft = {
            from: hubId,
            to: otherId,
            signal: 'bus',
            pins: [hub],
            partPin: other,
            boardPin: hub,
            wireIds: [],
          }
          stacked.set(key, draft)
          drafts.push(draft)
        }
        continue
      }
      const signal = net.rail ?? signalOfPins([hub, other], parts, catalog)
      const inward = kinds.get(otherId) === 'input' && !net.rail
      drafts.push({
        from: inward ? otherId : hubId,
        to: inward ? hubId : otherId,
        signal,
        pins: [hub, other],
        partPin: other,
        boardPin: hub,
        wireIds: net.wireIds,
      })
    }
  }

  // Which board a part belongs to.
  const boardOf = new Map<string, string>()
  // A camera on its ribbon cable has no wires.
  const cables = project.parts.flatMap((p) => {
    const host = p.mount?.ribbon ? p.mount.hostId : undefined
    return host && kinds.get(host) === 'board' ? [{ id: p.id, host }] : []
  })
  for (const { id, host } of cables) boardOf.set(id, host)
  for (let pass = 0; pass < 3; pass++) {
    for (const d of drafts) {
      for (const [a, b] of [
        [d.from, d.to],
        [d.to, d.from],
      ] as const) {
        if (kinds.get(b) === 'board' || boardOf.has(b)) continue
        const board = kinds.get(a) === 'board' ? a : boardOf.get(a)
        if (board) boardOf.set(b, board)
      }
    }
  }

  // Group wires between the same two stations.
  const lines: MapLine[] = []
  const groups = new Map<string, Draft[]>()
  for (const d of drafts) {
    const key = `${d.from}|${d.to}|${d.signal}`
    const list = groups.get(key)
    if (list) list.push(d)
    else groups.set(key, [d])
  }
  const lineCount = new Map<string, number>()
  for (const d of drafts) {
    const key = [d.from, d.to].sort().join('|')
    lineCount.set(key, (lineCount.get(key) ?? 0) + 1)
  }
  for (const [key, list] of groups) {
    const { from, to, signal } = list[0]!
    const add = (id: string, label: string, of: Draft[]) =>
      lines.push({
        id,
        from,
        to,
        signal,
        label,
        pins: of.flatMap((d) => d.pins),
        wireIds: [...new Set(of.flatMap((d) => d.wireIds))],
      })
    const isRail = signal === 'power' || signal === 'ground'
    if (stacked.has(`${from}|${to}`) && signal === 'bus') add(key, 'Plugged in', list)
    else if (signal === 'bus') add(key, busName(list), list)
    else if (isRail) add(key, signal === 'power' ? railName(list[0]!) : 'GND', list)
    else if (list.length > 3) add(key, `${list.length} wires`, list)
    else {
      list.forEach((d, i) => {
        const custom = parts.get(d.boardPin.partInstanceId)?.pinLabels[d.boardPin.pinId]
        // Between two parts the pin with a name says more than "positive" or "1".
        const plain = PLAIN_PIN.test(d.boardPin.pinId) && !PLAIN_PIN.test(d.partPin.pinId)
        const board = custom ?? (plain ? d.partPin.pinId : d.boardPin.pinId)
        const several = (lineCount.get([from, to].sort().join('|')) ?? 0) > 1
        const partPin = d.partPin.pinId
        const named = several && !PLAIN_PIN.test(partPin) && partPin !== board
        add(`${key}|${i}`, named ? `${pinWord(partPin)} ${board}` : board, [d])
      })
    }
  }

  for (const { id, host } of cables) {
    lines.push({
      id: `cable|${id}`,
      from: id,
      to: host,
      signal: 'bus',
      label: 'Camera cable',
      pins: [],
      wireIds: [],
    })
  }

  // Remotes talk to every receiver through the air.
  const remotes = project.parts.filter((p) => p.partId === 'ir_remote_21')
  for (const remote of remotes) {
    for (const eye of project.parts.filter((p) => p.partId === 'ir_receiver_vs1838b')) {
      const board = boardOf.get(eye.id)
      if (board) boardOf.set(remote.id, board)
    }
  }

  // Network.
  const extra: MapStation[] = []
  const virtual = (id: string, name: string, kind: StationKind) =>
    extra.push({ id, name, kind, partId: null, boardId: null, folded: 0 })
  const link = (from: string, to: string, label: string) =>
    lines.push({
      id: `net|${from}|${to}`,
      from,
      to,
      signal: 'network',
      label,
      pins: [],
      wireIds: [],
    })
  const routers = project.parts.filter((p) => p.partId === WIFI_ROUTER_PART_ID)
  const online = project.parts.filter((p) => isWifiBoard(p.partId))
  if (routers.length > 0 && online.length > 0) {
    for (const p of online) {
      const known = options.routerOf?.[p.id]
      const router = routers.find((r) => r.id === known) ?? routers[0]!
      link(p.id, router.id, p.partId === 'shield_ethernet' ? 'Ethernet' : 'Wi-Fi')
    }
    virtual(BROKER_ID, 'Broker', 'broker')
    for (const r of routers) link(r.id, BROKER_ID, 'MQTT')
    for (const host of options.services ?? []) {
      virtual(host, host === MOCK_SERVER_HOST ? 'Mock server' : host, 'service')
      link(routers[0]!.id, host, 'HTTP')
    }
    if ((project.dashboard?.widgets.length ?? 0) > 0) {
      virtual(DASHBOARD_ID, 'Dashboard', 'dashboard')
      link(BROKER_ID, DASHBOARD_ID, 'MQTT')
    }
  }

  // Stations. A battery only matters when power is shown.
  const folded = options.folded ?? new Set<string>()
  const foldedInto = (id: string) => {
    const board = boardOf.get(id)
    return board && folded.has(board) ? board : null
  }
  const stations: MapStation[] = project.parts
    .filter((p) => isStation(p.id) && !foldedInto(p.id))
    .filter((p) => options.power || kinds.get(p.id) !== 'power')
    .map((p) => ({
      id: p.id,
      name: p.name,
      kind: kinds.get(p.id) as StationKind,
      partId: p.partId,
      boardId: boardOf.get(p.id) ?? null,
      folded: folded.has(p.id) ? [...boardOf.values()].filter((b) => b === p.id).length : 0,
    }))
  stations.push(...extra)

  const ids = new Set(stations.map((s) => s.id))
  const shown: MapLine[] = []
  for (const line of lines) {
    const from = foldedInto(line.from) ?? line.from
    const to = foldedInto(line.to) ?? line.to
    if (from !== to && ids.has(from) && ids.has(to)) shown.push({ ...line, from, to })
  }
  return { stations, lines: shown }
}

function railName(d: { boardPin: PinRef }): string {
  return d.boardPin.pinId.replace(/_\d+$/, '').replace(/^positive$/, '+')
}

function busName(list: readonly { partPin: PinRef; boardPin: PinRef }[]): string {
  const ids = list.flatMap((d) => [d.partPin.pinId, d.boardPin.pinId])
  if (ids.some((id) => /^(MOSI|MISO|SCK)$/i.test(id))) return 'SPI'
  if (ids.some((id) => SERIAL_PIN.test(id))) return 'Serial'
  if (ids.some((id) => /^(SDA|SCL)$/i.test(id))) return 'I2C'
  return list.length === 1 ? list[0]!.boardPin.pinId : `${list.length} wires`
}

/** The lines a message from one station to another travels, in order. */
export function networkRoute(
  map: SystemMap,
  from: string,
  to: string,
): { lineId: string; reverse: boolean }[] {
  const came = new Map<string, { at: string; lineId: string; reverse: boolean } | null>([
    [from, null],
  ])
  const queue = [from]
  while (queue.length > 0 && !came.has(to)) {
    const at = queue.shift()!
    for (const line of map.lines) {
      if (line.signal !== 'network') continue
      const next = line.from === at ? line.to : line.to === at ? line.from : null
      if (next === null || came.has(next)) continue
      came.set(next, { at, lineId: line.id, reverse: line.to === at })
      queue.push(next)
    }
  }
  const steps: { lineId: string; reverse: boolean }[] = []
  for (let step = came.get(to); step; step = came.get(step.at)) {
    steps.unshift({ lineId: step.lineId, reverse: step.reverse })
  }
  return steps
}
