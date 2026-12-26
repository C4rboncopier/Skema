import { describe, expect, it } from 'vitest'
import { createProjectApi } from '@skema/project-api'
import { createEmptyProject, type Transform } from '@skema/project-format'
import { computeBreadboardContacts } from '@skema/scene'
import { buildMoveSteps } from './selectionActions'
import { seatChanges } from './seating'

const at = (x: number, z: number, y = 0): Transform => ({
  position: [x, y, z],
  rotation: [0, 0, 0, 1],
  scale: 1,
})

function board() {
  const api = createProjectApi(
    createEmptyProject({ id: 'p', name: 'Seating', now: '2026-12-26T00:00:00.000Z' }),
  )
  api.run('add_part', { id: 'bb', partId: 'breadboard_400', name: 'Board', transform: at(0, 0) })
  const add = (id: string, x: number, z: number) => {
    const [seated] = seatChanges(api.project, [{ id, transform: at(x, z, 0.0085) }], 'led_5mm')
    api.run('add_part', { id, partId: 'led_5mm', name: id, transform: seated!.transform })
  }
  add('l1', 0, 0.009)
  add('l2', 0.02, 0.009)
  return api
}

const contacts = (parts: ReturnType<typeof board>['project']['parts']) =>
  computeBreadboardContacts(
    parts.map((p) => ({
      id: p.id,
      partId: p.partId,
      position: p.transform.position,
      rotation: p.transform.rotation,
    })),
  )

describe('seatChanges', () => {
  it('puts a part typed to a place between holes into the nearest free ones', () => {
    const api = board()
    const changes = seatChanges(api.project, [{ id: 'l1', transform: at(0.0112, 0.0101, 0.0085) }])
    api.run('batch', { steps: buildMoveSteps(changes, api.project.parts) })
    expect(contacts(api.project.parts)).toHaveLength(4)
  })

  it('never puts two moved parts into the same holes', () => {
    const api = board()
    const same = at(0.01, 0.009, 0.0085)
    const changes = seatChanges(api.project, [
      { id: 'l1', transform: same },
      { id: 'l2', transform: same },
    ])
    api.run('batch', { steps: buildMoveSteps(changes, api.project.parts) })
    const holes = contacts(api.project.parts).map((c) => c.to.pinId)
    expect(new Set(holes).size).toBe(4)
  })

  it('a board and the parts on it moved together keep their holes', () => {
    const api = board()
    const before = contacts(api.project.parts)
    // The part comes first in the list: the board must still not carry it twice.
    const shift = (t: Transform): Transform => ({
      ...t,
      position: [t.position[0] + 0.00254, t.position[1], t.position[2]],
    })
    const changes = seatChanges(
      api.project,
      ['l1', 'l2', 'bb'].map((id) => ({
        id,
        transform: shift(api.project.parts.find((p) => p.id === id)!.transform),
      })),
    )
    api.run('batch', { steps: buildMoveSteps(changes, api.project.parts) })
    expect(contacts(api.project.parts)).toEqual(before)
  })

  it('leaves parts beside a board alone', () => {
    const api = board()
    const away = { id: 'l1', transform: at(0.2, 0.2) }
    expect(seatChanges(api.project, [away])).toEqual([away])
  })
})
