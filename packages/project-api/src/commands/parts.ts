import { z } from 'zod'
import { freeRfidUid, partCatalog, RFID_CARD_PART_IDS } from '@skema/parts'
import {
  findMountOffer,
  mountedDescendants,
  mountedTransform,
  type MountOffer,
  isRigidMount,
  isScrewed,
} from '@skema/parts/mounting'
import { carriedParts, moveBends, rigidMotion } from '@skema/parts/carrying'
import { isSnapHostPartId } from '@skema/parts/breadboard'
import {
  IDENTITY_TRANSFORM,
  deviceSchema,
  partInstanceSchema,
  pruneHoses,
  partMountSchema,
  transformSchema,
  waterHoseSchema,
  wireSchema,
  type PartInstance,
  type PartMount,
  type ProjectDocument,
  type Transform,
} from '@skema/project-format'
import { CommandError, defineCommand } from '../command'

function findPart(project: ProjectDocument, id: string): PartInstance {
  const part = project.parts.find((p) => p.id === id)
  if (!part) throw new CommandError(`No part with id "${id}".`)
  return part
}

/**
 * A new router is named "Skema". The part's own default stays "Skema": projects saved by Skema do
 * not store that name, and their sketches connect to it.
 */
function newPartProperties(partId: string): Record<string, unknown> {
  return partId === 'wifi_router' ? { ssid: 'Skema' } : {}
}

/** Properties of a new RFID card: a UID of its own, so a sketch can tell the cards apart. */
function cardProperties(
  project: ProjectDocument,
  partId: string,
  id: string,
  properties: Record<string, unknown>,
): Record<string, unknown> {
  if (!RFID_CARD_PART_IDS.has(partId)) return properties
  const uidOf = (p: { partId: string; properties: Record<string, unknown> }) =>
    p.properties.uid ?? partCatalog.get(p.partId)?.properties?.uid
  const wanted = uidOf({ partId, properties })
  const taken = project.parts.filter((p) => RFID_CARD_PART_IDS.has(p.partId)).map(uidOf)
  const uid = freeRfidUid(wanted, taken, id)
  return uid === wanted ? properties : { ...properties, uid }
}

function sameTransform(a: Transform, b: Transform): boolean {
  return (
    a.scale === b.scale &&
    a.position.every((v, i) => Math.abs(v - b.position[i]!) < 1e-7) &&
    a.rotation.every((v, i) => Math.abs(v - b.rotation[i]!) < 1e-7)
  )
}

function replacePart(project: ProjectDocument, part: PartInstance): ProjectDocument {
  return { ...project, parts: project.parts.map((p) => (p.id === part.id ? part : p)) }
}

/** Where a board of `partId` goes when it is mounted on `host` at `header` (9.10, ADR-091). */
function planMount(
  project: ProjectDocument,
  child: { id: string; partId: string; name: string; transform: Transform },
  hostId: string,
  headerInput: string | undefined,
): { mount: PartMount; transform: Transform; fits: boolean; offer: MountOffer | undefined } {
  const spec = partCatalog.get(child.partId)?.mount
  if (!spec) {
    throw new CommandError(
      `"${child.name}" (${child.partId}) is not an expansion board, so it cannot be mounted on another part.`,
    )
  }
  if (hostId === child.id) throw new CommandError('A part cannot be mounted on itself.')
  const host = findPart(project, hostId)
  // A board cannot be mounted on something that sits on it (that would make a loop).
  for (const part of mountedDescendants(project.parts, child.id)) {
    if (part.id === hostId) {
      throw new CommandError(
        `"${host.name}" is mounted on "${child.name}", so it cannot be its host.`,
      )
    }
  }
  const header = headerInput ?? spec.header
  const offer = findMountOffer(host.partId, header, partCatalog)
  if (offer) {
    const taken = project.parts.find(
      (p) => p.id !== child.id && p.mount?.hostId === hostId && p.mount.header === header,
    )
    if (taken) {
      throw new CommandError(
        `The ${header} header of "${host.name}" already holds "${taken.name}". Mount on "${taken.name}" to stack (if it has pass-through headers) or unmount it first.`,
      )
    }
  }
  const ribbon = spec.ribbon === true
  // A ribbon-cabled board (the GPIO breakout) is joined electrically but stays where it is.
  const snapped = ribbon
    ? child.transform
    : mountedTransform(host, offer ?? { origin: [0, 0.0101, 0] }, spec.at)
  return {
    mount: ribbon ? { hostId, header, ribbon: true } : { hostId, header },
    transform: snapped,
    fits: offer !== undefined && spec.header === header,
    offer,
  }
}

/** Everything that moves with a part: see `carriedParts`. */
function carriedBy(project: ProjectDocument, id: string): Map<string, string> {
  return carriedParts({
    parts: project.parts.map((p) => ({
      id: p.id,
      partId: p.partId,
      position: p.transform.position,
      rotation: p.transform.rotation,
    })),
    mounts: project.parts.flatMap((p) =>
      p.mount && isRigidMount(p) ? [{ id: p.id, hostId: p.mount.hostId }] : [],
    ),
    rootIds: [id],
  })
}

/**
 * Sets a part's world transform and carries everything mounted on it, plugged into it or standing
 * on it along, with the bends of the wires in between.
 */
export function applyTransform(
  project: ProjectDocument,
  id: string,
  transform: Transform,
): ProjectDocument {
  const part = findPart(project, id)
  if (sameTransform(part.transform, transform)) return project
  const carried = carriedBy(project, id)
  const motion = rigidMotion(part.transform, transform)
  const moved = {
    ...project,
    parts: project.parts.map((p) => {
      if (p.id === id) return { ...p, transform }
      return carried.has(p.id) ? { ...p, transform: motion.transform(p.transform) } : p
    }),
    wires: project.wires.map((wire) => {
      const moved = {
        from: wire.from.partInstanceId === id || carried.has(wire.from.partInstanceId),
        to: wire.to.partInstanceId === id || carried.has(wire.to.partInstanceId),
      }
      if (!moved.from && !moved.to) return wire
      if (wire.bends.length === 0 && !wire.bends3d?.length) return wire
      // 2D bends are millimetres on the table, 3D bends metres.
      const flat = wire.bends.map(([x, z]): [number, number, number] => [x / 1000, 0, z / 1000])
      const next = {
        ...wire,
        bends: moveBends(flat, moved, motion).map(([x, , z]): [number, number] => [
          Math.round(x * 1e6) / 1e3,
          Math.round(z * 1e6) / 1e3,
        ]),
      }
      if (wire.bends3d) next.bends3d = moveBends(wire.bends3d, moved, motion)
      return next
    }),
  }
  return hangLoose(moved, carried)
}

/** What hangs on a loose hinge points down again after the piece it hangs on was moved. */
function hangLoose(project: ProjectDocument, moved: ReadonlyMap<string, string>): ProjectDocument {
  let next = project
  for (const { id, partId, mount } of project.parts) {
    if (!mount || !moved.has(id)) continue
    const host = next.parts.find((p) => p.id === mount.hostId)
    const seat = host && findMountOffer(host.partId, mount.header, partCatalog)
    if (!seat?.hangs) continue
    const place = mountedTransform(host!, seat, partCatalog.get(partId)?.mount?.at)
    next = applyTransform(next, id, place)
  }
  return next
}

function setMount(project: ProjectDocument, id: string, mount: PartMount | null): ProjectDocument {
  return {
    ...project,
    parts: project.parts.map((p) => {
      if (p.id !== id) return p
      const next = { ...p }
      delete next.mount
      return mount ? { ...next, mount } : next
    }),
  }
}

/** Upright on the table, in front of where the piece was. */
function besideOnTable(from: Transform): Transform {
  const [x, , z] = from.position
  return { position: [x, 0, z + 0.12], rotation: [0, 0, 0, 1], scale: from.scale }
}

/** The part at the bottom of everything that is screwed or plugged together with this one. */
function bottomOf(project: ProjectDocument, part: PartInstance): PartInstance {
  let bottom = part
  for (let hops = 0; hops < 32 && bottom.mount && !bottom.mount.ribbon; hops++) {
    const host = project.parts.find((p) => p.id === bottom.mount!.hostId)
    if (!host) break
    bottom = host
  }
  return bottom
}

/**
 * Lifts what is screwed together until nothing is under the table: a motor goes under the gearbox
 * that lay there. The origin of every piece is at its bottom, so the lowest one is the measure.
 */
function liftOntoTable(project: ProjectDocument, id: string): ProjectDocument {
  const bottom = bottomOf(project, findPart(project, id))
  const heights = [bottom, ...mountedDescendants(project.parts, bottom.id)]
    .filter((p) => p.id === bottom.id || isRigidMount(p))
    .map((p) => findPart(project, p.id).transform.position[1])
  const under = Math.min(...heights)
  if (under > -1e-6) return project
  const [x, y, z] = bottom.transform.position
  const position: [number, number, number] = [x, Math.round((y - under) * 1e9) / 1e9, z]
  return applyTransform(project, bottom.id, { ...bottom.transform, position })
}

export const addPart = defineCommand({
  name: 'add_part',
  description:
    'Place a part from the library in the scene. partId is a library id such as "uno" or "led_5mm"; id must be new and unique in the project. An expansion board (a shield such as "shield_lcd_keypad") can be mounted on a host board instead of placed on its own: pass mountOn {hostId, header?}; it snaps onto the host, its pins join the host pins (no wires) and it moves with the host.',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({
    id: z.string().min(1).max(64),
    partId: z.string().min(1),
    name: z.string().min(1).max(100),
    transform: transformSchema.optional(),
    mountOn: z
      .object({
        hostId: z
          .string()
          .min(1)
          .describe(
            'Id of the host part instance (a board, or a shield with pass-through headers).',
          ),
        header: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Which header of the host; default: the one the board is made for (arduino_r3 for Uno shields).',
          ),
      })
      .optional(),
  }),
  execute(project, input) {
    if (project.parts.some((p) => p.id === input.id)) {
      throw new CommandError(`A part with id "${input.id}" already exists.`)
    }
    let part: PartInstance = {
      id: input.id,
      partId: input.partId,
      name: input.name,
      transform: input.transform ?? IDENTITY_TRANSFORM,
      properties: cardProperties(project, input.partId, input.id, newPartProperties(input.partId)),
      pinLabels: {},
    }
    if (input.mountOn) {
      const plan = planMount(project, part, input.mountOn.hostId, input.mountOn.header)
      part = { ...part, transform: plan.transform, mount: plan.mount }
    }
    const added = { ...project, parts: [...project.parts, part] }
    const placed =
      part.mount && isScrewed(partCatalog.get(part.partId)?.mount)
        ? liftOntoTable(added, part.id)
        : added
    const remove = { name: 'remove_part', input: { id: part.id } }
    return {
      project: placed,
      output: { part: findPart(placed, part.id) },
      inverse:
        placed === added
          ? remove
          : { name: 'batch', input: { steps: [restorePlacesCall(added, placed), remove] } },
    }
  },
})

/** Internal: puts back a removed part with its wires and device. Used as the inverse of remove_part. */
export const restorePart = defineCommand({
  name: 'restore_part',
  description: 'Put back a removed part together with its wires and device (used by undo).',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({
    part: partInstanceSchema,
    index: z.number().int().min(0),
    wires: z.array(wireSchema),
    device: deviceSchema.nullable(),
    /** Boards that were mounted on the removed part and are mounted on it again. */
    childMounts: z.array(z.object({ id: z.string().min(1), mount: partMountSchema })).optional(),
    /** All water hoses as they were, when the removed part had one. */
    hoses: z.array(waterHoseSchema).optional(),
  }),
  execute(project, { part, index, wires, device, childMounts, hoses }) {
    if (project.parts.some((p) => p.id === part.id)) {
      throw new CommandError(`A part with id "${part.id}" already exists.`)
    }
    const parts = [...project.parts]
    parts.splice(Math.min(index, parts.length), 0, part)
    const mounts = new Map((childMounts ?? []).map((c) => [c.id, c.mount]))
    return {
      project: {
        ...project,
        parts: parts.map((p) => {
          const mount = mounts.get(p.id)
          return mount ? { ...p, mount } : p
        }),
        wires: [...project.wires, ...wires],
        devices: device ? [...project.devices, device] : project.devices,
        ...(hoses
          ? {
              environment: {
                ...project.environment,
                water: { ...project.environment.water, hoses },
              },
            }
          : {}),
      },
      output: { part },
      inverse: { name: 'remove_part', input: { id: part.id } },
    }
  },
})

export const removePart = defineCommand({
  name: 'remove_part',
  description:
    'Delete a placed part. Its wires and its device (firmware link) are removed too. Boards mounted on it stay where they are, unmounted.',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({ id: z.string().min(1) }),
  execute(project, { id }) {
    const part = findPart(project, id)
    const index = project.parts.indexOf(part)
    const touches = (w: { from: { partInstanceId: string }; to: { partInstanceId: string } }) =>
      w.from.partInstanceId === id || w.to.partInstanceId === id
    const wires = project.wires.filter(touches)
    const device = project.devices.find((d) => d.partInstanceId === id) ?? null
    const childMounts = project.parts
      .filter((p) => p.mount?.hostId === id)
      .map((p) => ({ id: p.id, mount: p.mount! }))
    const { water } = project.environment
    const left = pruneHoses(water, new Set(project.parts.map((p) => p.id).filter((p) => p !== id)))
    return {
      project: {
        ...project,
        parts: project.parts
          .filter((p) => p.id !== id)
          .map((p) => {
            if (p.mount?.hostId !== id) return p
            const next = { ...p }
            delete next.mount
            return next
          }),
        wires: project.wires.filter((w) => !touches(w)),
        devices: project.devices.filter((d) => d.partInstanceId !== id),
        ...(left !== water ? { environment: { ...project.environment, water: left } } : {}),
      },
      output: { removedWires: wires.length },
      inverse: {
        name: 'restore_part',
        input: {
          part,
          index,
          wires,
          device,
          ...(childMounts.length > 0 ? { childMounts } : {}),
          ...(left !== water ? { hoses: water!.hoses } : {}),
        },
      },
    }
  },
})

export const movePart = defineCommand({
  name: 'move_part',
  description:
    'Set the position (metres), rotation (quaternion x,y,z,w) and scale of a part. Everything on it goes along and keeps its place: boards mounted on it (a stack of shields) and, for a breadboard or an Uno, the parts plugged into its holes. A mounted board cannot be moved on its own: move its host, or unmount it first.',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({ id: z.string().min(1), transform: transformSchema }),
  execute(project, { id, transform }) {
    const part = findPart(project, id)
    if (part.mount && !part.mount.ribbon && !sameTransform(part.transform, transform)) {
      const host = project.parts.find((p) => p.id === part.mount!.hostId)
      throw new CommandError(
        `"${part.name}" is mounted on "${host?.name ?? part.mount.hostId}": move the host (the board goes with it), or use unmount_part first.`,
      )
    }
    const moved = applyTransform(project, id, transform)
    // What goes along depends on where things are, so undo puts back exactly what this move changed.
    const alone = !isSnapHostPartId(part.partId) && carriedBy(project, id).size === 0
    const wiresMoved = moved.wires.some((w, i) => w !== project.wires[i])
    return {
      project: moved,
      output: { transform },
      inverse:
        alone && !wiresMoved
          ? { name: 'move_part', input: { id, transform: part.transform } }
          : restorePlacesCall(project, moved),
    }
  },
})

/** The `restore_places` call that takes `after` back to where things were in `before`. */
function restorePlacesCall(before: ProjectDocument, after: ProjectDocument) {
  return {
    name: 'restore_places',
    input: {
      parts: before.parts
        .filter((p, i) => !sameTransform(p.transform, after.parts[i]!.transform))
        .map((p) => ({ id: p.id, transform: p.transform })),
      wires: before.wires
        .filter((w, i) => w !== after.wires[i])
        .map((w) => ({ id: w.id, bends: w.bends, bends3d: w.bends3d ?? null })),
    },
  }
}

/** Internal: puts parts and wire bends back, each on its own. Inverse of a move that carried others. */
export const restorePlaces = defineCommand({
  name: 'restore_places',
  description: 'Put parts and wire bends back where they were (used by undo).',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({
    parts: z.array(z.object({ id: z.string().min(1), transform: transformSchema })),
    wires: z.array(
      z.object({
        id: z.string().min(1),
        bends: wireSchema.shape.bends,
        bends3d: z.array(z.tuple([z.number(), z.number(), z.number()])).nullable(),
      }),
    ),
  }),
  execute(project, { parts, wires }) {
    const places = new Map(parts.map((p) => [p.id, p.transform]))
    const bends = new Map(wires.map((w) => [w.id, w]))
    const next: ProjectDocument = {
      ...project,
      parts: project.parts.map((p) => {
        const transform = places.get(p.id)
        return transform ? { ...p, transform } : p
      }),
      wires: project.wires.map((w) => {
        const saved = bends.get(w.id)
        if (!saved) return w
        const wire = { ...w, bends: saved.bends }
        if (saved.bends3d) wire.bends3d = saved.bends3d
        else delete wire.bends3d
        return wire
      }),
    }
    return { project: next, output: {}, inverse: restorePlacesCall(project, next) }
  },
})

export const renamePart = defineCommand({
  name: 'rename_part',
  description: 'Change the display name of a placed part.',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({ id: z.string().min(1), name: z.string().min(1).max(100) }),
  execute(project, { id, name }) {
    const part = findPart(project, id)
    return {
      project: replacePart(project, { ...part, name }),
      output: { name },
      inverse: { name: 'rename_part', input: { id, name: part.name } },
    }
  },
})

export const setPartProperty = defineCommand({
  name: 'set_part_property',
  description:
    'Override one property of a placed part, such as color or resistance. value null removes the override.',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({ id: z.string().min(1), key: z.string().min(1), value: z.unknown() }),
  execute(project, { id, key, value }) {
    const part = findPart(project, id)
    const had = Object.hasOwn(part.properties, key)
    const properties = { ...part.properties }
    if (value === null || value === undefined) delete properties[key]
    else properties[key] = value
    return {
      project: replacePart(project, { ...part, properties }),
      output: { key, value },
      inverse: {
        name: 'set_part_property',
        input: { id, key, value: had ? part.properties[key] : null },
      },
    }
  },
})

export const setPinLabel = defineCommand({
  name: 'set_pin_label',
  description: 'Give a pin of a placed part a custom label. An empty label removes it.',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({ id: z.string().min(1), pinId: z.string().min(1), label: z.string().max(40) }),
  execute(project, { id, pinId, label }) {
    const part = findPart(project, id)
    const pinLabels = { ...part.pinLabels }
    if (label) pinLabels[pinId] = label
    else delete pinLabels[pinId]
    return {
      project: replacePart(project, { ...part, pinLabels }),
      output: { pinId, label },
      inverse: { name: 'set_pin_label', input: { id, pinId, label: part.pinLabels[pinId] ?? '' } },
    }
  },
})

export const DUPLICATE_OFFSET_M = 0.02

export const duplicatePart = defineCommand({
  name: 'duplicate_part',
  description:
    'Duplicate a placed part with its overridden properties and pin labels, offset 2 cm to the side by default.',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({
    sourceId: z.string().min(1),
    newId: z.string().min(1).max(64),
    name: z.string().min(1).max(100),
    transform: transformSchema.optional(),
  }),
  execute(project, { sourceId, newId, name, transform }) {
    const source = findPart(project, sourceId)
    if (project.parts.some((p) => p.id === newId)) {
      throw new CommandError(`A part with id "${newId}" already exists.`)
    }
    const nextTransform = transform ?? {
      position: [
        Math.round((source.transform.position[0] + DUPLICATE_OFFSET_M) * 1_000_000) / 1_000_000,
        source.transform.position[1],
        source.transform.position[2],
      ] as [number, number, number],
      rotation: [...source.transform.rotation] as [number, number, number, number],
      scale: source.transform.scale,
    }
    const copy: PartInstance = {
      id: newId,
      partId: source.partId,
      name,
      transform: nextTransform,
      properties: cardProperties(
        project,
        source.partId,
        newId,
        JSON.parse(JSON.stringify(source.properties)) as Record<string, unknown>,
      ),
      pinLabels: { ...source.pinLabels },
    }
    return {
      project: { ...project, parts: [...project.parts, copy] },
      output: { part: copy },
      inverse: { name: 'remove_part', input: { id: copy.id } },
    }
  },
})

export const mountPart = defineCommand({
  name: 'mount_part',
  description:
    "Mount an expansion board (a shield, a HAT or a board that sits in a base board) on a host part, or screw a piece of a robot arm onto the next: the gearbox gearbox_nema17_4to1 onto arm_base, arm_turntable or arm_upper_140; a stepper_nema17 and then arm_turntable, arm_upper_140 or arm_fore_120 onto the gearbox; arm_magnet_holder onto arm_fore_120; electromagnet onto the holder. Pieces on a gearbox turn with its motor. The board snaps onto the host's header, each of its header pins joins the host pin with the same id (no wires needed), and it moves with the host. A second board can stack on a board that has pass-through headers. Use this instead of wiring when a shield exists for the job. Two boards that use the same host pin, or a board that does not fit its host, show up as Problems (check_circuit).",
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({
    id: z.string().min(1).describe('The expansion board to mount.'),
    hostId: z
      .string()
      .min(1)
      .describe('The host part instance (a board, or a shield with pass-through headers).'),
    header: z
      .string()
      .min(1)
      .optional()
      .describe('Which header of the host; default: the one the board is made for.'),
  }),
  output: z.object({
    part: partInstanceSchema,
    fits: z
      .boolean()
      .describe(
        'False when the host has no such header: the board is placed but flagged as a Problem.',
      ),
  }),
  execute(project, { id, hostId, header }) {
    const part = findPart(project, id)
    const plan = planMount(project, part, hostId, header)
    const joined = setMount(applyTransform(project, id, plan.transform), id, plan.mount)
    const screwed = isScrewed(partCatalog.get(part.partId)?.mount)
    const moved = screwed ? liftOntoTable(joined, id) : joined
    const back = {
      name: 'restore_mount',
      input: { id, mount: part.mount ?? null, transform: part.transform },
    }
    return {
      project: moved,
      output: { part: findPart(moved, id), fits: plan.fits },
      inverse:
        moved === joined
          ? back
          : { name: 'batch', input: { steps: [restorePlacesCall(joined, moved), back] } },
    }
  },
})

export const unmountPart = defineCommand({
  name: 'unmount_part',
  description:
    "Lift a mounted expansion board off its host. Without a transform it is placed 8 cm beside the host (along the host's X axis); boards stacked on it go with it. Wires to the board stay.",
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({ id: z.string().min(1), transform: transformSchema.optional() }),
  execute(project, { id, transform }) {
    const part = findPart(project, id)
    if (!part.mount) throw new CommandError(`"${part.name}" is not mounted on anything.`)
    const host = project.parts.find((p) => p.id === part.mount!.hostId)
    const beside =
      transform ??
      (host && !part.mount.ribbon
        ? isScrewed(partCatalog.get(part.partId)?.mount)
          ? besideOnTable(part.transform)
          : mountedTransform(host, { origin: [0.08, 0, 0] })
        : part.transform)
    const apart = setMount(applyTransform(project, id, beside), id, null)
    const screwed = isScrewed(partCatalog.get(part.partId)?.mount)
    const moved = screwed && !transform ? liftOntoTable(apart, id) : apart
    return {
      project: moved,
      output: { transform: findPart(moved, id).transform },
      inverse: {
        name: 'restore_mount',
        input: { id, mount: part.mount, transform: part.transform },
      },
    }
  },
})

/** Internal: puts a board back to a mount (or none) and a transform. Inverse of mount_part and unmount_part. */
export const restoreMount = defineCommand({
  name: 'restore_mount',
  description: 'Put a board back on its previous mount and position (used by undo).',
  group: 'build',
  mutates: true,
  costly: false,
  input: z.object({
    id: z.string().min(1),
    mount: partMountSchema.nullable(),
    transform: transformSchema,
  }),
  execute(project, { id, mount, transform }) {
    const part = findPart(project, id)
    const moved = setMount(applyTransform(project, id, transform), id, mount)
    return {
      project: moved,
      output: { part: findPart(moved, id) },
      inverse: {
        name: 'restore_mount',
        input: { id, mount: part.mount ?? null, transform: part.transform },
      },
    }
  },
})
