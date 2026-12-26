import { describe, expect, it } from 'vitest'
import {
  BREADBOARD_HOLE_TOP_Y,
  computeBreadboardContacts,
  snapPartToBreadboards,
  type PlacedBreadboardRef,
} from '@skema/parts/breadboard'
import { createEmptyProject, type Transform } from '@skema/project-format'
import { createProjectApi } from './index'

const NOW = '2026-12-26T00:00:00.000Z'
type Api = ReturnType<typeof createProjectApi>

const turn = (deg: number): Transform['rotation'] => {
  const half = (deg * Math.PI) / 360
  return [0, Math.sin(half), 0, Math.cos(half)]
}
const at = (x: number, z: number, deg = 0, y = 0): Transform => ({
  position: [x, y, z],
  rotation: turn(deg),
  scale: 1,
})
const part = (api: Api, id: string) => api.project.parts.find((p) => p.id === id)!
const contacts = (api: Api) =>
  computeBreadboardContacts(
    api.project.parts.map((p) => ({
      id: p.id,
      partId: p.partId,
      position: p.transform.position,
      rotation: p.transform.rotation,
    })),
  )
    .map((c) => `${c.from.partInstanceId}.${c.from.pinId}-${c.to.partInstanceId}.${c.to.pinId}`)
    .sort()

function seat(
  api: Api,
  id: string,
  partId: string,
  board: PlacedBreadboardRef,
  x: number,
  z: number,
) {
  const match = snapPartToBreadboards({
    partId,
    worldPosition: [x, 0.02, z],
    yawRad: 0,
    breadboards: [board],
  })!
  api.run('add_part', {
    id,
    partId,
    name: id,
    transform: { position: match.snappedPosition, rotation: [0, 0, 0, 1], scale: 1 },
  })
}

/** The first thing everyone builds: an Uno, a breadboard, an LED and a resistor. */
function blink() {
  const api = createProjectApi(createEmptyProject({ id: 'p', name: 'Blink', now: NOW }))
  api.run('add_part', { id: 'uno', partId: 'uno', name: 'Uno', transform: at(-0.1, 0) })
  api.run('add_part', { id: 'bb', partId: 'breadboard_400', name: 'Board', transform: at(0.05, 0) })
  const board = { id: 'bb', partId: 'breadboard_400', ...at(0.05, 0) }
  seat(api, 'led', 'led_5mm', board, 0.05, 0.008)
  seat(api, 'res', 'resistor', board, 0.07, -0.008)
  return api
}

describe('parts plugged into a board go with it', () => {
  it('keeps every leg in its hole when the board is moved and turned', () => {
    const api = blink()
    const before = contacts(api)
    expect(before).toHaveLength(4)
    api.run('move_part', { id: 'bb', transform: at(0.13, 0.04) })
    expect(contacts(api)).toEqual(before)
    api.run('move_part', { id: 'bb', transform: at(0.02, -0.06, 35) })
    expect(contacts(api)).toEqual(before)
  })

  it('undo and redo put every part exactly back', () => {
    const api = blink()
    const before = structuredClone(api.project.parts)
    api.run('move_part', { id: 'bb', transform: at(0.13, 0.04, 90) })
    const after = structuredClone(api.project.parts)
    api.undo()
    expect(api.project.parts).toEqual(before)
    api.redo()
    expect(api.project.parts).toEqual(after)
  })

  it('undo does not pick up a part the board was slid under', () => {
    const api = blink()
    api.run('add_part', {
      id: 'free',
      partId: 'led_5mm',
      name: 'Free',
      transform: at(0.3, 0, 0, BREADBOARD_HOLE_TOP_Y),
    })
    const before = structuredClone(api.project.parts)
    api.run('move_part', { id: 'bb', transform: at(0.3, 0) })
    api.undo()
    expect(api.project.parts).toEqual(before)
  })

  it('a part standing on the board without legs in holes goes along, one beside it stays', () => {
    const api = blink()
    api.run('add_part', {
      id: 'on',
      partId: 'dht22',
      name: 'On',
      transform: at(0.045, 0.001, 0, BREADBOARD_HOLE_TOP_Y),
    })
    api.run('add_part', {
      id: 'beside',
      partId: 'dht22',
      name: 'Beside',
      transform: at(0.05, 0.09),
    })
    api.run('move_part', { id: 'bb', transform: at(0.15, 0) })
    expect(part(api, 'on').transform.position[0]).toBeCloseTo(0.145, 6)
    expect(part(api, 'beside').transform.position[0]).toBe(0.05)
  })

  it('moving the part on its own does not move the board', () => {
    const api = blink()
    api.run('move_part', { id: 'led', transform: at(0.2, 0.2) })
    expect(part(api, 'bb').transform.position).toEqual([0.05, 0, 0])
    expect(part(api, 'res').transform).toEqual(part(blink(), 'res').transform)
  })
})

describe('bends of a wire go with its ends', () => {
  function wired(from: [string, string], to: [string, string]) {
    const api = blink()
    api.run('add_wire', {
      id: 'w',
      from: { partInstanceId: from[0], pinId: from[1] },
      to: { partInstanceId: to[0], pinId: to[1] },
      bends: [[60, 10]],
      bends3d: [[0.06, 0.02, 0.01]],
    })
    return api
  }
  const wire = (api: Api) => api.project.wires[0]!

  it('both ends on the board: the whole wire moves', () => {
    const api = wired(['bb', 'a1'], ['bb', 'a9'])
    const before = structuredClone(api.project)
    api.run('move_part', { id: 'bb', transform: at(0.15, 0.02) })
    expect(wire(api).bends3d).toEqual([[0.16, 0.02, 0.03]])
    expect(wire(api).bends).toEqual([[160, 30]])
    api.undo()
    expect(api.project.wires).toEqual(before.wires)
  })

  it('one end on the board: the bend goes half way', () => {
    const api = wired(['uno', 'D13'], ['bb', 'a9'])
    api.run('move_part', { id: 'bb', transform: at(0.15, 0.02) })
    expect(wire(api).bends3d).toEqual([[0.11, 0.02, 0.02]])
  })
})

describe('update_wire can move an end', () => {
  const pin = (partInstanceId: string, pinId: string) => ({ partInstanceId, pinId })
  function wired() {
    const api = blink()
    api.run('add_wire', { id: 'w', from: pin('uno', 'D13'), to: pin('bb', 'a1') })
    api.run('add_wire', { id: 'v', from: pin('uno', 'GND_1'), to: pin('bb', 'a2') })
    return api
  }

  it('plugs the end into another hole, and undo puts it back', () => {
    const api = wired()
    api.run('update_wire', { id: 'w', to: pin('bb', 'b5') })
    expect(api.project.wires[0]!.to).toEqual(pin('bb', 'b5'))
    api.undo()
    expect(api.project.wires[0]!.to).toEqual(pin('bb', 'a1'))
  })

  it('refuses a hole that is taken, the other end of the same wire, and a missing part', () => {
    const api = wired()
    expect(() => api.run('update_wire', { id: 'w', to: pin('bb', 'a2') })).toThrow(/already/)
    expect(() => api.run('update_wire', { id: 'w', to: pin('uno', 'D13') })).toThrow(/itself/)
    expect(() => api.run('update_wire', { id: 'w', to: pin('gone', '1') })).toThrow(/No part/)
    expect(() => api.run('update_wire', { id: 'w', to: pin('bb', 'a1') })).not.toThrow()
  })
})
