import type { PartInstance, ProjectDocument, Transform } from '@skema/project-format'
import {
  collectTakenHoles,
  isSnapHostPartId,
  seatPart,
  yawRadFromQuat,
  type PartTransformSummary,
} from '@skema/scene'
import type { TransformChange } from '@/services/selectionLayout'

const summary = (id: string, partId: string, t: Transform): PartTransformSummary => ({
  id,
  partId,
  position: t.position,
  rotation: t.rotation,
})

const isUpright = ({ rotation: [x, , z] }: Transform) => Math.abs(x) < 1e-4 && Math.abs(z) < 1e-4

/**
 * Moves that end over a breadboard or a board's sockets are nudged into the nearest free holes,
 * so typing a position, aligning or copying never leaves legs between two holes. Everything else
 * comes back unchanged. `newPartId` is the library part when the ids are not in the project yet.
 */
export function seatChanges(
  project: Pick<ProjectDocument, 'parts' | 'wires'>,
  changes: readonly TransformChange[],
  newPartId?: string | ((id: string) => string | undefined),
): TransformChange[] {
  const placed = new Map(
    project.parts.map((p: PartInstance) => [p.id, summary(p.id, p.partId, p.transform)]),
  )
  const partIdOf = (id: string) =>
    placed.get(id)?.partId ?? (typeof newPartId === 'function' ? newPartId(id) : newPartId)
  for (const { id, transform } of changes) {
    const partId = partIdOf(id)
    if (partId) placed.set(id, summary(id, partId, transform))
  }
  return changes.map((change) => {
    const part = placed.get(change.id)
    if (!part || isSnapHostPartId(part.partId) || !isUpright(change.transform)) return change
    const parts = [...placed.values()]
    const seat = seatPart({
      partId: part.partId,
      worldPosition: [...change.transform.position],
      yawRad: yawRadFromQuat(change.transform.rotation),
      breadboards: parts.filter((p) => isSnapHostPartId(p.partId)),
      blockedHoles: collectTakenHoles({
        parts,
        wires: project.wires,
        excludePartIds: new Set([change.id]),
      }),
    })
    if (!seat) return change
    const transform: Transform = {
      ...change.transform,
      position: seat.position,
      rotation: [0, Math.sin(seat.yawRad / 2), 0, Math.cos(seat.yawRad / 2)],
    }
    placed.set(change.id, summary(change.id, part.partId, transform))
    return { id: change.id, transform }
  })
}
