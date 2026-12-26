import { describe, expect, it } from 'vitest'
import { partCatalog } from '@skema/parts'
import { checkMounts, computeMountContacts, wiredInside } from '@skema/parts/mounting'
import { gearAngles, movedParts } from '@skema/parts/mechanics'
import { createEmptyProject } from '@skema/project-format'
import { createProjectApi } from './index'

type Api = ReturnType<typeof createProjectApi>
const NOW = '2026-12-26T00:00:00.000Z'
const part = (api: Api, id: string) => api.project.parts.find((p) => p.id === id)!
const add = (api: Api, id: string, partId: string, x = 0, hostId?: string) =>
  api.run('add_part', {
    ...{ id, partId, name: id },
    transform: { position: [x, 0, 0], rotation: [0, 0, 0, 1], scale: 1 },
    ...(hostId ? { mountOn: { hostId } } : {}),
  })
const near = (a: readonly number[], b: readonly number[]) =>
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 5))

/** The whole arm of the example, from the base to the magnet. */
function arm(): Api {
  const api = createProjectApi(createEmptyProject({ id: 'p', name: 'Arm', now: NOW }))
  add(api, 'base', 'arm_base')
  const joint = (host: string, n: number, motor: string) => {
    add(api, `gear${n}`, 'gearbox_nema17_4to1', 0, host)
    add(api, `motor${n}`, motor, 0, `gear${n}`)
  }
  joint('base', 1, 'stepper_nema17')
  add(api, 'turntable', 'arm_turntable', 0, 'gear1')
  joint('turntable', 2, 'stepper_nema17_long')
  add(api, 'upper', 'arm_upper_140', 0, 'gear2')
  joint('upper', 3, 'stepper_nema17_short')
  add(api, 'fore', 'arm_fore_120', 0, 'gear3')
  add(api, 'holder', 'arm_magnet_holder', 0, 'fore')
  add(api, 'magnet', 'electromagnet', 0, 'holder')
  return api
}

describe('pieces of a robot arm', () => {
  it('fit together: the shoulder 158 mm up, the forearm level, the magnet over the middle line', () => {
    const api = arm()
    expect(checkMounts(api.project.parts, partCatalog)).toEqual([])
    near(part(api, 'motor1').transform.position, [0, 0.0108, 0])
    near(part(api, 'upper').transform.position, [0, 0.158, -0.023])
    near(part(api, 'fore').transform.position, [0, 0.298, -0.018])
    near(part(api, 'holder').transform.position, [0.12, 0.268, 0])
    // The magnet is upside down with its face level with the bottom of the holder.
    near(part(api, 'magnet').transform.position, [0.12, 0.283, 0])
  })

  it('reach a disc on the table 20 cm away, with the magnet over the line the arm points along', () => {
    const { parts } = arm().project
    const motor: Record<string, number> = { motor1: 90 * 4, motor2: 97.9 * 4, motor3: -38.7 * 4 }
    const moved = movedParts(
      parts,
      partCatalog,
      gearAngles(parts, partCatalog, (id) => motor[id]!),
    )
    const { position, rotation } = moved.get('holder')!
    expect(position[1] * 1000).toBeCloseTo(5.7, 0)
    // A quarter turn clockwise from above: from the right to the front.
    expect(position[0]).toBeCloseTo(0, 4)
    expect(position[2] * 1000).toBeCloseTo(200, 0)
    near([rotation[0], rotation[2]], [0, 0])
  })

  it('are moved with the base, and undo puts every piece back', () => {
    const api = arm()
    const before = api.project
    const turned = {
      position: [0.3, 0, 0.1],
      rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
      scale: 1,
    }
    api.run('move_part', { id: 'base', transform: turned })
    near(part(api, 'holder').transform.position, [0.3, 0.268, -0.02])
    api.undo()
    expect(api.project.parts).toEqual(before.parts)
  })

  it('stand on the table: a motor under a gearbox lifts it, and taking it off or undo sets it down', () => {
    const api = createProjectApi(createEmptyProject({ id: 'p', name: 'Arm', now: NOW }))
    add(api, 'gear', 'gearbox_nema17_4to1')
    add(api, 'motor', 'stepper_nema17', 0.2)
    const apart = api.project
    api.run('mount_part', { id: 'motor', hostId: 'gear' })
    near(part(api, 'motor').transform.position, [0, 0, 0])
    near(part(api, 'gear').transform.position, [0, 0.04, 0])
    const joined = api.project
    api.undo()
    expect(api.project.parts).toEqual(apart.parts)
    api.redo()
    expect(api.project.parts).toEqual(joined.parts)
    api.run('unmount_part', { id: 'motor' })
    near(part(api, 'motor').transform.position, [0, 0, 0.12])
    expect(part(api, 'motor').mount).toBeUndefined()
  })

  it('let the holder hang straight down when the forearm it is on goes onto the arm', () => {
    const api = createProjectApi(createEmptyProject({ id: 'p', name: 'Arm', now: NOW }))
    add(api, 'base', 'arm_base')
    add(api, 'gear', 'gearbox_nema17_4to1', 0, 'base')
    add(api, 'turntable', 'arm_turntable', 0, 'gear')
    add(api, 'gear2', 'gearbox_nema17_4to1', 0, 'turntable')
    add(api, 'fore', 'arm_fore_120', 0.5)
    add(api, 'holder', 'arm_magnet_holder', 0.7)
    api.run('mount_part', { id: 'holder', hostId: 'fore' })
    api.run('mount_part', { id: 'fore', hostId: 'gear2' })
    near(part(api, 'holder').transform.rotation, [0, 0, 0, 1])
    near(part(api, 'holder').transform.position, [0.12, 0.128, -0.005])
  })
})

/** The closed arm of the example: one part for a joint, with its motor and gears inside. */
function closedArm(): Api {
  const api = createProjectApi(createEmptyProject({ id: 'p', name: 'Arm', now: NOW }))
  add(api, 'base', 'arm_closed_base')
  add(api, 'joint1', 'arm_joint_nema17', 0, 'base')
  add(api, 'shoulder', 'arm_closed_shoulder', 0, 'joint1')
  add(api, 'joint2', 'arm_joint_nema17', 0, 'shoulder')
  add(api, 'upper', 'arm_closed_upper', 0, 'joint2')
  add(api, 'joint3', 'arm_joint_nema17', 0, 'upper')
  add(api, 'fore', 'arm_closed_fore', 0, 'joint3')
  add(api, 'tool', 'arm_tool_magnet', 0, 'fore')
  return api
}
const contacts = (api: Api) =>
  computeMountContacts(api.project.parts, partCatalog).map(
    ({ from, to }) => `${from.partInstanceId}.${from.pinId} ${to.partInstanceId}.${to.pinId}`,
  )

describe('a closed robot arm', () => {
  it('has the sizes of the open one: shoulder 158 mm up, 140 and 120 mm long, the tool below', () => {
    const api = closedArm()
    expect(checkMounts(api.project.parts, partCatalog)).toEqual([])
    near(part(api, 'joint2').transform.position, [0, 0.158, -0.03])
    near(part(api, 'upper').transform.position, [0, 0.158, 0.06])
    near(part(api, 'joint3').transform.position, [0, 0.298, 0.112])
    // The tool hangs in the wrist, 62 mm above the face of its magnet.
    near(part(api, 'tool').transform.position, [0.12, 0.236, 0])
    // Upright, with its own socket to the back.
    near(part(api, 'tool').transform.rotation.map(Math.abs), [0, 1, 0, 0])
  })

  it('turns by its own motors, ten turns for one', () => {
    const { parts } = closedArm().project
    const motor: Record<string, number> = { joint1: 900, joint2: 0, joint3: -300 }
    const angles = gearAngles(parts, partCatalog, (id) => motor[id]!)
    expect([...angles]).toEqual([
      ['joint1', 90],
      ['joint2', 0],
      ['joint3', -30],
    ])
    // Turned to the front, and the forearm 30 degrees down.
    const { position } = movedParts(parts, partCatalog, angles).get('tool')!
    expect(position[0]).toBeCloseTo(0, 5)
    expect(position[1]).toBeCloseTo(0.298 - 0.06 - 0.062, 5)
    expect(position[2]).toBeCloseTo(0.12 * Math.cos(Math.PI / 6), 5)
  })

  it('has the cables inside: every joint and the tool end at the sockets of the base', () => {
    const api = closedArm()
    const coils = ['A1', 'A2', 'B1', 'B2']
    expect(contacts(api)).toEqual([
      ...[1, 2, 3].flatMap((n) => coils.map((c) => `joint${n}.${c} base.J${n}_${c}`)),
      'tool.positive base.TOOL_PLUS',
      'tool.negative base.TOOL_MINUS',
    ])
    expect(wiredInside(api.project.parts, partCatalog)).toEqual(
      new Set(['joint1', 'joint2', 'joint3', 'tool']),
    )
  })

  it('has no contact through a piece that is not on the base', () => {
    const api = closedArm()
    api.run('unmount_part', { id: 'joint1' })
    expect(contacts(api)).toEqual([])
    expect(wiredInside(api.project.parts, partCatalog).size).toBe(0)
  })
})
