import type { PartManifest, PartPin } from '@skema/parts'
import type { PartInstance, PinRef } from '@skema/project-format'

/** What a connection carries. It decides its colour everywhere (DESIGN.md, "Signal colours"). */
export type Signal = 'power' | 'ground' | 'output' | 'input' | 'bus' | 'network'

export type Catalog = ReadonlyMap<string, PartManifest>
export type PartsById = ReadonlyMap<string, PartInstance>

const GROUND_ID = /^(GND|GND_?\w+|ICSP_GND|VSS|.*_neg_\d+)$/i
const POWER_ID = /^(5V|3V3|3\.3V|VCC|VIN|VDD|VS|VM|RAW|5V_\d+|3V3_\d+|ICSP_5V|.*_pos_\d+)$/i
/** A signal the board sends to a part that otherwise sends to the board. */
const INTO_PART = /^(TRIG|RST|SCK|SCL|CLK|DIN|IN\d*|EN\w?)$/i

export function pinOf(ref: PinRef, parts: PartsById, catalog: Catalog): PartPin | undefined {
  const partId = parts.get(ref.partInstanceId)?.partId
  return partId ? catalog.get(partId)?.pins.find((p) => p.id === ref.pinId) : undefined
}

function category(ref: PinRef, parts: PartsById, catalog: Catalog): string {
  return catalog.get(parts.get(ref.partInstanceId)?.partId ?? '')?.category ?? ''
}

/** Boards whose pins decide what a net is; shields only pass the board's pins on. */
const isBoard = (c: string) => c === 'boards'

/** The signal on a set of pins that are joined together. */
export function signalOfPins(pins: readonly PinRef[], parts: PartsById, catalog: Catalog): Signal {
  let power = false
  let boardPin = false
  const boards = new Set<string>()
  let fromPart = false
  let intoPart = false
  let bus = false
  for (const ref of pins) {
    const pin = pinOf(ref, parts, catalog)
    const cat = category(ref, parts, catalog)
    if (pin?.type === 'gnd' || pin?.direction === 'ground' || GROUND_ID.test(ref.pinId)) {
      return 'ground'
    }
    const load = cat === 'actuators' && pin?.type === 'power' && !POWER_ID.test(ref.pinId)
    if ((pin?.type === 'power' && !load) || POWER_ID.test(ref.pinId)) {
      power = true
      continue
    }
    if (isBoard(cat)) {
      boardPin = true
      boards.add(ref.partInstanceId)
      continue
    }
    if (cat === 'shields' || cat === 'prototyping') continue
    if (pin && ['i2c', 'spi', 'uart'].includes(pin.type)) bus = true
    else if (cat === 'sensors' || cat === 'input') {
      if (pin?.direction === 'input' || INTO_PART.test(ref.pinId)) intoPart = true
      else fromPart = true
    }
  }
  if (power && !boardPin) return 'power'
  if (bus || boards.size > 1) return 'bus'
  return fromPart && !intoPart ? 'input' : 'output'
}

/**
 * The colour a new wire gets: the light-theme line colour of its signal. Ground is black, as on a
 * real jumper wire.
 */
export const SIGNAL_WIRE_HEX: Readonly<Record<Signal, string>> = {
  power: '#de2f35',
  ground: '#18181b',
  output: '#e08a00',
  input: '#00a3a0',
  bus: '#7c3aed',
  network: '#1767e0',
}

export const SIGNAL_NAME: Readonly<Record<Signal, string>> = {
  power: 'Power',
  ground: 'Ground',
  output: 'Output',
  input: 'Input',
  bus: 'Bus',
  network: 'Network',
}
