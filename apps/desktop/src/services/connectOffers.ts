import type { PartManifest } from '@skema/parts'
import {
  getMountOffers,
  isScrewed,
  mountedDescendants,
  mountedTransform,
  wiredInside,
} from '@skema/parts/mounting'
import type { PartInstance, Wire } from '@skema/project-format'

type Catalog = ReadonlyMap<string, PartManifest>

/** Two parts of the scene that fit together, and the one step that connects them. */
export interface ConnectOffer {
  /** The same for both parts, whichever of them is asked about. */
  readonly key: string
  readonly otherId: string
  /** "Connect Relay Shield 1 to Uno 1?" */
  readonly question: string
  readonly detail: string
  /** A project command. */
  readonly step: { readonly name: string; readonly input: unknown }
  /** How far the parts are from where they would sit, over the table, in metres. */
  readonly distanceM: number
  readonly nearM: number
}

/** Closer than this, the app asks by itself: a board beside its host, or a motor by its driver. */
const NEAR_BOARD_M = 0.12
const NEAR_CABLE_M = 0.2

type Point = readonly [number, number, number]
const flatDistance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[2] - b[2])

/** Colours of the cables as the real ones have them, by plug and in the order of its pins. */
const CABLE_COLORS: Readonly<Record<string, readonly string[]>> = {
  stepper_5pin: ['#2563eb', '#ec6ea5', '#eab308', '#ea7317', '#dc2626'],
  stepper_4pin: ['#27272a', '#16a34a', '#dc2626', '#2563eb'],
  servo: ['#7a4a2a', '#dc2626', '#ea7317'],
}
const CABLE_COLOR = '#2563eb'

function boardOffer(
  board: PartInstance,
  host: PartInstance,
  parts: readonly PartInstance[],
  catalog: Catalog,
): Omit<ConnectOffer, 'otherId'> | null {
  const spec = catalog.get(board.partId)?.mount
  if (!spec || board.mount || board.id === host.id) return null
  // A stack needs a real board at the bottom.
  if (catalog.get(host.partId)?.mount && !host.mount && !isScrewed(spec)) return null
  const offer = getMountOffers(host.partId, catalog).find((o) => o.header === spec.header)
  if (!offer) return null
  if (parts.some((p) => p.mount?.hostId === host.id && p.mount.header === spec.header)) return null
  if (mountedDescendants(parts, board.id).some((p) => p.id === host.id)) return null
  return {
    key: `${board.id}>${host.id}`,
    question: `Connect ${board.name} to ${host.name}?`,
    detail: spec.ribbon
      ? 'Its ribbon cable joins every pin.'
      : isScrewed(spec)
        ? 'It is screwed on and moves along.'
        : 'It plugs onto the headers, no wires needed.',
    step: { name: 'mount_part', input: { id: board.id, hostId: host.id, header: spec.header } },
    distanceM: flatDistance(
      board.transform.position,
      mountedTransform(host, offer, spec.at).position,
    ),
    nearM: NEAR_BOARD_M,
  }
}

function cableOffer(
  part: PartInstance,
  host: PartInstance,
  parts: readonly PartInstance[],
  wires: readonly Wire[],
  catalog: Catalog,
): Omit<ConnectOffer, 'otherId'> | null {
  const plugs = [catalog.get(part.partId)?.plug ?? []].flat()
  if (plugs.length === 0 || part.id === host.id) return null
  const wired = (partId: string, pins: readonly string[]) =>
    wires.some((w) =>
      [w.from, w.to].some((end) => end.partInstanceId === partId && pins.includes(end.pinId)),
    )
  // A motor in an arm has its cable inside already.
  if (part.mount && wiredInside(parts, catalog).has(part.id)) return null
  const sockets = catalog.get(host.partId)?.sockets ?? []
  const free = sockets.filter((s) => !wired(host.id, s.pins))
  // Each plug goes in the first free socket of its kind.
  const pairs = plugs.flatMap((plug) => {
    const at = wired(part.id, plug.pins) ? -1 : free.findIndex((s) => s.kind === plug.kind)
    return at < 0 ? [] : [{ plug, socket: free.splice(at, 1)[0]! }]
  })
  if (pairs.length === 0) return null
  const [{ plug, socket }] = pairs as [(typeof pairs)[number]]
  const several = sockets.filter((s) => s.kind === plug.kind).length > 1
  const place = pairs.length === 1 && several && socket.label ? `${socket.label} of ` : ''
  const count = pairs.reduce((sum, p) => sum + p.plug.pins.length, 0)
  return {
    key: `${part.id}>${host.id}`,
    question: `Connect ${part.name} to ${place}${host.name}?`,
    detail:
      pairs.length > 1
        ? `Its ${pairs.length} plugs go in with ${count} wires.`
        : `Its plug goes in with ${count} wires.`,
    step: {
      name: 'batch',
      input: {
        steps: pairs.flatMap(({ plug, socket }) =>
          plug.pins.map((pinId, i) => ({
            name: 'add_wire',
            input: {
              id: crypto.randomUUID(),
              from: { partInstanceId: part.id, pinId },
              to: { partInstanceId: host.id, pinId: socket.pins[i]! },
              color: CABLE_COLORS[plug.kind]?.[i] ?? CABLE_COLOR,
              bends: [],
            },
          })),
        ),
      },
    },
    distanceM: flatDistance(part.transform.position, host.transform.position),
    nearM: NEAR_CABLE_M,
  }
}

/** Everything in the project that this part can be connected to in one step, nearest first. */
export function connectOffersFor(
  partId: string,
  project: { readonly parts: readonly PartInstance[]; readonly wires: readonly Wire[] },
  catalog: Catalog,
): ConnectOffer[] {
  const { parts, wires } = project
  const part = parts.find((p) => p.id === partId)
  if (!part) return []
  return parts
    .flatMap((other) => {
      const found =
        boardOffer(part, other, parts, catalog) ??
        boardOffer(other, part, parts, catalog) ??
        cableOffer(part, other, parts, wires, catalog) ??
        cableOffer(other, part, parts, wires, catalog)
      return found ? [{ ...found, otherId: other.id }] : []
    })
    .sort((a, b) => a.distanceM - b.distanceM)
}

export const isNear = (offer: ConnectOffer): boolean => offer.distanceM <= offer.nearM
