import type { PartManifest, PartPin } from '@skema/parts/types'
import type { PartInstance } from '@skema/project-format'
import { isDiodeManifest, type NetSolverResult, type ResolvedNet } from './netSolver'

/**
 * Which parts get more than they can take, and how long they last. Pure: the session adds up the
 * time and decides when a part is gone; the checks use the same answer before Run.
 */

/** More than a part can take, at one of its pins. One per part: the worst. */
export interface Overload {
  readonly partInstanceId: string
  readonly pinId: string
  readonly kind: 'voltage' | 'reversed' | 'current' | 'power' | 'short'
  /** What it gets and the most it takes, in volts, milliamps or watts. */
  readonly value: number
  readonly limit: number
  /** Simulated time until it burns out. */
  readonly secondsToFail: number
}

/** A pin of an Arduino, ESP or logic chip gives a few tens of milliamps at most. */
const PIN_CURRENT_LIMIT_MA = 40
/** An LED takes a good deal more than its rated current before it dies. */
const LED_BURN_FACTOR = 2.5
/** The small resistors in the library are 1/4 W; they stand some more for a while. */
const RESISTOR_BURN_W = 0.75
/** This much backwards pops an electrolytic capacitor. */
const REVERSED_V = 1.5

function failTime(ratio: number): number {
  return Math.min(5, Math.max(1.4, 5 / ratio ** 2))
}

/** The highest voltage a pin takes before the part burns, or `null` when it has no such limit. */
export function supplyLimit(manifest: PartManifest, pin: PartPin): number | null {
  if (pin.type === 'gnd') return null
  const source = manifest.category === 'power' && pin.direction !== 'input'
  if (source) return null
  if (pin.input_max_v !== undefined && pin.type === 'power') return pin.input_max_v
  if (pin.type === 'power') {
    const range = manifest.properties?.vcc_range ?? manifest.properties?.vin_range
    if (Array.isArray(range) && typeof range[1] === 'number') {
      return range[1] < 10 ? range[1] + 1 : range[1] * 1.12
    }
    const vinMax = manifest.properties?.vin_max
    if (typeof vinMax === 'number') return vinMax * 1.12
    if (typeof pin.voltage !== 'number' || pin.voltage <= 0) return null
    return pin.voltage < 5 ? pin.voltage * 1.2 : pin.voltage * 1.4
  }
  const rated = pin.input_max_v ?? pin.voltage
  return typeof rated === 'number' && rated > 0 ? rated * 1.1 + 0.3 : null
}

/** Volts on a net; where two supplies fight, the higher one is what the parts get. */
function netVolts(solved: NetSolverResult, net: ResolvedNet | undefined): number | null {
  if (!net) return null
  if (net.voltage !== null) return net.voltage
  if (net.drivers.length > 0 && net.drivers.every((d) => d.kind !== 'gnd')) {
    return Math.max(...net.drivers.map((d) => d.voltage))
  }
  return solved.analogNetVoltages.get(net.id) ?? null
}

function worst(a: Overload | null, b: Overload): Overload {
  return a === null || b.secondsToFail < a.secondsToFail ? b : a
}

export function findOverloads(
  input: {
    readonly parts: readonly PartInstance[]
    readonly catalog: ReadonlyMap<string, PartManifest>
    readonly burntParts?: ReadonlySet<string>
  },
  solved: NetSolverResult,
): Overload[] {
  const found: Overload[] = []
  const ledById = new Map(solved.leds.map((led) => [led.partInstanceId, led]))
  for (const part of input.parts) {
    if (input.burntParts?.has(part.id)) continue
    const manifest = input.catalog.get(part.partId)
    if (!manifest || manifest.category === 'prototyping') continue
    let result: Overload | null = null
    const add = (
      pinId: string,
      kind: Overload['kind'],
      value: number,
      limit: number,
      seconds = failTime(value / limit),
    ): void => {
      result = worst(result, {
        partInstanceId: part.id,
        pinId,
        kind,
        value,
        limit,
        secondsToFail: seconds,
      })
    }

    const volts = new Map<string, number>()
    for (const pin of manifest.pins) {
      const v = netVolts(solved, solved.getPinNet(part.id, pin.id))
      if (v !== null) volts.set(pin.id, v)
    }

    const led = ledById.get(part.id)
    if (led && led.currentMa > 0) {
      const rated = Number(
        part.properties.max_current_ma ?? manifest.properties?.max_current_ma ?? 20,
      )
      const throughPin = [led.anodeSourceNetId, led.cathodeNetId].some((id) =>
        solved.netById.get(id ?? '')?.drivers.some((d) => d.kind !== 'vcc' && d.kind !== 'gnd'),
      )
      const current = throughPin ? Math.min(led.currentMa, PIN_CURRENT_LIMIT_MA) : led.currentMa
      if (current > rated * LED_BURN_FACTOR) add('anode', 'current', current, rated)
    }

    if (part.partId === 'resistor') {
      const a = volts.get('1')
      const b = volts.get('2')
      const ohm = Number(part.properties.resistance ?? manifest.properties?.resistance ?? 1000)
      if (a !== undefined && b !== undefined && ohm > 0) {
        const watts = (a - b) ** 2 / ohm
        if (watts > RESISTOR_BURN_W)
          add('1', 'power', watts, 0.25, failTime(watts / RESISTOR_BURN_W))
      }
    }

    if (isDiodeManifest(manifest)) {
      const a = volts.get('anode')
      const k = volts.get('cathode')
      const dropV = Number(manifest.properties?.forward_voltage)
      const zenerV = Number(manifest.properties?.zener_voltage ?? 0)
      if (a !== undefined && k !== undefined) {
        // More than its own drop is only there when supplies hold both ends.
        if (a - k > dropV + 0.3) add('anode', 'current', Infinity, 1)
        else if (zenerV > 0 && k - a > zenerV + 0.5) add('cathode', 'current', Infinity, 1)
      }
    }

    const capMax = manifest.properties?.voltage_max
    if (typeof capMax === 'number' && manifest.pins.length === 2) {
      const [a, b] = manifest.pins.map((p) => volts.get(p.id))
      if (a !== undefined && b !== undefined) {
        const pinId = manifest.pins[0]!.id
        if (Math.abs(a - b) > capMax * 1.2) add(pinId, 'voltage', Math.abs(a - b), capMax)
        else if (manifest.properties?.polarized === true && b - a > REVERSED_V) {
          add(pinId, 'reversed', b - a, REVERSED_V, 1.5)
        }
      }
    }

    // A part only takes current when it also has a way back: its ground, or its other leg.
    const grounds = manifest.pins.filter((p) => p.type === 'gnd').map((p) => volts.get(p.id))
    const known = grounds.filter((v) => v !== undefined)
    const base =
      grounds.length > 0
        ? known.length > 0
          ? Math.min(...known)
          : null
        : volts.size > 1
          ? Math.min(...volts.values())
          : null
    if (base !== null) {
      for (const pin of manifest.pins) {
        const v = volts.get(pin.id)
        const limit = v === undefined ? null : supplyLimit(manifest, pin)
        if (v === undefined || limit === null) continue
        if (v - base > limit) add(pin.id, 'voltage', v - base, limit)
      }
    }
    if (result) found.push(result)
  }
  return found
}

/** A fuse stands a little too much for a long time and a short circuit for no time at all. */
export function fuseOverload(
  partInstanceId: string,
  amps: number,
  ratedA: number,
): Overload | null {
  const ratio = amps / ratedA
  if (ratio < 1.5) return null
  return {
    partInstanceId,
    pinId: '1',
    kind: Number.isFinite(amps) ? 'current' : 'short',
    value: amps * 1000,
    limit: ratedA * 1000,
    secondsToFail: Math.min(5, Math.max(0.02, 5 / ratio ** 2)),
  }
}

/** What happened, in the words the app uses: `it gets 20 V, and 7 V is its limit`. */
export function overloadWords(o: Overload): string {
  const amount = (n: number, unit: string) => `${+n.toFixed(n < 10 ? 1 : 0)} ${unit}`
  if (o.kind === 'reversed') return `${o.pinId} is connected backwards`
  if (o.kind === 'short') return 'there is a short circuit behind it'
  if (o.kind === 'current') {
    return Number.isFinite(o.value)
      ? `${amount(o.value, 'mA')} flows through it, and it is made for ${amount(o.limit, 'mA')}`
      : 'it sits straight on a supply, with no resistor'
  }
  if (o.kind === 'power') {
    return `it has to turn ${amount(o.value, 'W')} into heat, and it is made for ${+o.limit.toFixed(2)} W`
  }
  return `${amount(o.value, 'V')} on ${o.pinId}, and ${amount(o.limit, 'V')} is the most it takes`
}
