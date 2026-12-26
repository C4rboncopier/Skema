import type { PartInstance, PinRef, Wire } from '@skema/project-format'
import { getEffectiveManifestCatalog } from '@/services/partsCatalog'
import { signalOfPins, SIGNAL_WIRE_HEX, type Catalog } from './signals'
import { signalNets } from './systemMap'

/**
 * A new wire takes the colour of the signal it joins, as the live map draws it: also when it ends
 * on a breadboard or behind a resistor.
 */
export function pickAutoWireColor(options: {
  from: PinRef
  to?: PinRef
  parts: PartInstance[]
  wires: readonly Wire[]
  catalog?: Catalog
}): string {
  const catalog = options.catalog ?? getEffectiveManifestCatalog()
  const ends = options.to ? [options.from, options.to] : [options.from]
  const wires = options.to
    ? [...options.wires, { id: '', from: options.from, to: options.to, color: '', bends: [] }]
    : [...options.wires]
  const parts = new Map(options.parts.map((p) => [p.id, p]))
  const net = signalNets({ parts: options.parts, wires }, catalog, parts).find((n) =>
    n.pins.some(
      (p) => p.partInstanceId === options.from.partInstanceId && p.pinId === options.from.pinId,
    ),
  )
  return SIGNAL_WIRE_HEX[signalOfPins([...ends, ...(net?.pins ?? [])], parts, catalog)]
}
