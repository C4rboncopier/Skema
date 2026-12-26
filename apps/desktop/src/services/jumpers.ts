import {
  wireStyleSchema,
  type PinRef,
  type ProjectDocument,
  type WireBendCorner,
  type WireEndType,
  type WireStyle,
} from '@skema/project-format'
import type { Vec3 } from '@skema/scene'
import { z } from 'zod'
import type { Vec2Mm } from './breadboard2dLayout'
import { pickAutoWireColor } from './map/wireColor'

/** The kinds of jumper to pick from while wiring, as they lie in a drawer. */
export interface JumperKind {
  readonly id: string
  readonly label: string
  readonly hint: string
  readonly style: WireStyle
  /** Left out: each end becomes what the pin it goes to needs. */
  readonly ends?: readonly [WireEndType, WireEndType]
}

export const JUMPER_KINDS: readonly JumperKind[] = [
  {
    id: 'auto',
    label: 'Jumper',
    hint: 'Flexible. Each end becomes the pin or socket it needs',
    style: 'curved',
  },
  {
    id: 'male-male',
    label: 'Pin to pin',
    hint: 'Flexible, male to male. For breadboards and Uno headers',
    style: 'curved',
    ends: ['male', 'male'],
  },
  {
    id: 'male-female',
    label: 'Pin to socket',
    hint: 'Flexible, male to female. From a breadboard to a module',
    style: 'curved',
    ends: ['male', 'female'],
  },
  {
    id: 'female-female',
    label: 'Socket to socket',
    hint: 'Flexible, female to female. From one module to another',
    style: 'curved',
    ends: ['female', 'female'],
  },
  {
    id: 'clips',
    label: 'Clips',
    hint: 'Flexible, with a crocodile clip on both ends',
    style: 'curved',
    ends: ['clip', 'clip'],
  },
  {
    id: 'flat',
    label: 'Flat',
    hint: 'Solid wire that lies on the board and turns square corners',
    style: 'bent',
  },
  {
    id: 'straight',
    label: 'Straight',
    hint: 'Solid wire, straight from pin to pin',
    style: 'straight',
  },
]

/** What the next wire will be: a kind of jumper, and a colour or `null` for the usual one. */
export interface NextWire {
  readonly kind: string
  readonly color: string | null
}

export const DEFAULT_NEXT_WIRE: NextWire = { kind: 'auto', color: null }
const STORAGE_KEY = 'skema.nextWire.v1'
const nextWireSchema = z.object({
  kind: z.enum(JUMPER_KINDS.map((k) => k.id) as [string, ...string[]]),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable(),
})

export function loadNextWire(): NextWire {
  try {
    return nextWireSchema.parse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return DEFAULT_NEXT_WIRE
  }
}

export function saveNextWire(next: NextWire): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Storage full or blocked: the choice lasts until the app closes.
  }
}

export const jumperKind = (id: string): JumperKind =>
  JUMPER_KINDS.find((k) => k.id === id) ?? JUMPER_KINDS[0]!

/** The kind an existing wire is, to go on with it. */
export function jumperKindOf(wire: {
  style?: WireStyle
  endA?: WireEndType
  endB?: WireEndType
}): JumperKind {
  const style = wireStyleSchema.catch('curved').parse(wire.style)
  if (style !== 'curved') return JUMPER_KINDS.find((k) => k.style === style)!
  const ends = [wire.endA, wire.endB].sort().join()
  return JUMPER_KINDS.find((k) => k.ends && [...k.ends].sort().join() === ends) ?? JUMPER_KINDS[0]!
}

const tenths = (metres: number) => Math.round(metres * 10_000) / 10

/** The input of `add_wire` for a wire drawn with the chosen jumper. */
export function newWire(
  project: Pick<ProjectDocument, 'parts' | 'wires'>,
  draft: { readonly from: PinRef; readonly bends3d: readonly Vec3[] },
  to: PinRef,
  next: NextWire,
) {
  const kind = jumperKind(next.kind)
  return {
    id: crypto.randomUUID(),
    from: draft.from,
    to,
    color: next.color ?? pickAutoWireColor({ from: draft.from, to, ...project }),
    style: kind.style,
    ...(kind.ends && { endA: kind.ends[0], endB: kind.ends[1] }),
    bends: draft.bends3d.map(([x, , z]): [number, number] => [tenths(x), tenths(z)]),
    bends3d: [...draft.bends3d],
  }
}

/** The points a wire passes in the Breadboard view, so its style shows there as well. */
export function styledBends(
  start: Vec2Mm,
  end: Vec2Mm,
  bends: readonly (readonly [number, number])[],
  style: WireStyle = 'curved',
  corner: WireBendCorner = 'auto',
): readonly (readonly [number, number])[] {
  if (style === 'curved') return bends
  // A point halfway keeps a wire without bends from being drawn as an arc.
  if (style === 'straight') {
    return bends.length > 0 ? bends : [[(start.x + end.x) / 2, (start.y + end.y) / 2]]
  }
  const out: (readonly [number, number])[] = []
  let [x, y] = [start.x, start.y]
  for (const [i, next] of [...bends, [end.x, end.y] as const].entries()) {
    if (Math.abs(next[0] - x) > 0.1 && Math.abs(next[1] - y) > 0.1) {
      out.push(corner === 'z' ? [x, next[1]] : [next[0], y])
    }
    if (i < bends.length) out.push(next)
    ;[x, y] = next
  }
  return out.length > 0 ? out : [[(start.x + end.x) / 2, (start.y + end.y) / 2]]
}
