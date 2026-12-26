import type { PartInstance } from '@skema/project-format'
import type { PartManifest } from '@skema/parts'
import type { ResolvedNet } from '@skema/sim-core'

const SUPPLIES = ['boards', 'power', 'shields']

/**
 * The board each part is wired to, over the fewest parts in between. Supply and ground wires do not
 * count: they join everything. Parts as near to a second board, or to none, are left out.
 */
export function nearestBoards(
  boardIds: readonly string[],
  parts: readonly PartInstance[],
  nets: readonly Pick<ResolvedNet, 'pins'>[],
  catalog: ReadonlyMap<string, PartManifest>,
): Map<string, string> {
  const manifests = new Map(parts.map((p) => [p.id, catalog.get(p.partId)]))
  const isSupply = ({ partInstanceId, pinId }: ResolvedNet['pins'][number]) => {
    const manifest = manifests.get(partInstanceId)
    if (!manifest || !SUPPLIES.includes(manifest.category)) return false
    const type = manifest.pins.find((p) => p.id === pinId)?.type
    return type === 'power' || type === 'gnd'
  }
  const groups = nets
    .filter((net) => !net.pins.some(isSupply))
    .map((net) => new Set(net.pins.map((p) => p.partInstanceId)))

  /** Every part reached so far, with its board; null when two boards got there together. */
  const found = new Map<string, string | null>(boardIds.map((id) => [id, id]))
  let edge = new Map(found)
  while (edge.size > 0) {
    const next = new Map<string, string | null>()
    for (const group of groups) {
      for (const id of group) {
        const board = edge.get(id)
        if (board === undefined) continue
        for (const other of group) {
          if (found.has(other)) continue
          const rival = next.get(other)
          next.set(other, rival === undefined || rival === board ? board : null)
        }
      }
    }
    for (const [id, board] of next) found.set(id, board)
    edge = next
  }
  return new Map(
    [...found].flatMap(([id, board]) => (board === null ? [] : [[id, board] as const])),
  )
}
