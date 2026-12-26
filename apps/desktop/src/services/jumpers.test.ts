import { projectSchema } from '@skema/project-format'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_NEXT_WIRE,
  JUMPER_KINDS,
  jumperKindOf,
  loadNextWire,
  newWire,
  saveNextWire,
  styledBends,
} from './jumpers'

const project = { parts: [], wires: [] }
const from = { partInstanceId: 'a', pinId: 'D2' }
const to = { partInstanceId: 'b', pinId: 'GND' }

describe('jumpers', () => {
  beforeEach(() => localStorage.clear())

  it.each(JUMPER_KINDS)('every new wire is a $label once it is picked', (kind) => {
    const wire = newWire(project, { from, bends3d: [] }, to, { kind: kind.id, color: '#16a34a' })
    expect(wire).toMatchObject({ from, to, color: '#16a34a', style: kind.style })
    expect([wire.endA, wire.endB]).toEqual(kind.ends ?? [undefined, undefined])
    expect(jumperKindOf(wire).id).toBe(kind.id)
    expect(projectSchema.shape.wires.safeParse([wire]).success).toBe(true)
  })

  it('takes the usual colour unless one is picked', () => {
    const wire = newWire(project, { from, bends3d: [[0.01, 0, 0.02]] }, to, DEFAULT_NEXT_WIRE)
    expect(wire.color).toMatch(/^#[0-9a-f]{6}$/i)
    expect(wire.bends).toEqual([[10, 20]])
  })

  it('remembers the choice, and starts over when what is stored makes no sense', () => {
    expect(loadNextWire()).toEqual(DEFAULT_NEXT_WIRE)
    saveNextWire({ kind: 'flat', color: '#16a34a' })
    expect(loadNextWire()).toEqual({ kind: 'flat', color: '#16a34a' })
    localStorage.setItem('skema.nextWire.v1', '{"kind":"rope","color":"red"}')
    expect(loadNextWire()).toEqual(DEFAULT_NEXT_WIRE)
  })

  it('shows the style in the Breadboard view', () => {
    const [a, b] = [
      { x: 0, y: 0 },
      { x: 10, y: 20 },
    ]
    expect(styledBends(a, b, [])).toEqual([])
    expect(styledBends(a, b, [], 'straight')).toEqual([[5, 10]])
    expect(styledBends(a, b, [], 'bent')).toEqual([[10, 0]])
    expect(styledBends(a, b, [], 'bent', 'z')).toEqual([[0, 20]])
    expect(styledBends(a, b, [[4, 8]], 'bent')).toEqual([
      [4, 0],
      [4, 8],
      [10, 8],
    ])
  })
})
