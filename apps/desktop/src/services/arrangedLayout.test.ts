import { describe, expect, it } from 'vitest'
import type { ProjectDocument, Wire } from '@skema/project-format'
import { yawToQuaternion } from '@skema/scene'
import { arrangeView, type ArrangedView } from './arrangedLayout'
import { buildPart2DLayouts, resolve2DPinCoords, type Part2DLayout } from './breadboard2dLayout'
import { projectTemplates } from './templates'
import { lanePaths } from './wireLanes'

const build = (id: string): ProjectDocument =>
  projectTemplates
    .find((t) => t.meta.id === id)!
    .build({ id: 'x', now: '2026-01-01T00:00:00.000Z' } as never)

const box = (l: Part2DLayout) => {
  const quarter = Math.abs(Math.round(l.yawDeg / 90)) % 2 === 1
  const w = (quarter ? l.heightMm : l.widthMm) / 2
  const h = (quarter ? l.widthMm : l.heightMm) / 2
  return { x0: l.cx - w, x1: l.cx + w, y0: l.cy - h, y1: l.cy + h }
}

/** Length of the runs two wires share, apart from the short piece at a shared pin. */
function sharedRun(view: ArrangedView, a: Wire, b: Wire): number {
  let total = 0
  const segs = (id: string) => {
    const pts = view.wires.get(id)!
    return pts.slice(1).map((p, i) => [pts[i]!, p] as const)
  }
  for (const [a0, a1] of segs(a.id)) {
    for (const [b0, b1] of segs(b.id)) {
      for (const [u, v] of [
        ['x', 'y'],
        ['y', 'x'],
      ] as const) {
        if (Math.abs(a0[v] - a1[v]) > 0.01 || Math.abs(b0[v] - b1[v]) > 0.01) continue
        if (Math.abs(a0[v] - b0[v]) > 0.3) continue
        const run =
          Math.min(Math.max(a0[u], a1[u]), Math.max(b0[u], b1[u])) -
          Math.max(Math.min(a0[u], a1[u]), Math.min(b0[u], b1[u]))
        if (run > 0) total += run
      }
    }
  }
  return total
}

describe('arrangeView', () => {
  it.each(projectTemplates.map((t) => t.meta.id))('lays out %s neatly', (id) => {
    const doc = build(id)
    const before = JSON.stringify(doc)
    const view = arrangeView(doc.parts, doc.wires)
    expect(JSON.stringify(doc)).toBe(before)
    expect(arrangeView(doc.parts, doc.wires)).toEqual(view)
    expect(view.layouts.map((l) => l.part.id)).toEqual(doc.parts.map((p) => p.id))

    // Nothing lies on top of something else, except what is plugged in or mounted.
    const alone = view.layouts.filter((l) => view.roots.get(l.part.id) === l.part.id)
    for (const a of alone) {
      expect(a.yawDeg).toBe(0)
      for (const b of alone) {
        if (a === b) continue
        const p = box(a)
        const q = box(b)
        const apart = p.x1 < q.x0 || q.x1 < p.x0 || p.y1 < q.y0 || q.y1 < p.y0
        expect(apart, `${a.part.name} is on ${b.part.name}`).toBe(true)
      }
    }

    for (const wire of doc.wires) {
      const pts = view.wires.get(wire.id)!
      expect(pts[0]).toEqual(resolve2DPinCoords(view.layouts, wire.from))
      expect(pts.at(-1)).toEqual(resolve2DPinCoords(view.layouts, wire.to))
      // Straight up and down or left and right only.
      for (let i = 1; i < pts.length; i++) {
        const dx = Math.abs(pts[i]!.x - pts[i - 1]!.x)
        const dy = Math.abs(pts[i]!.y - pts[i - 1]!.y)
        expect(Math.min(dx, dy), `${wire.id} leans`).toBeLessThan(0.02)
      }
      // Not across a board or module it is not plugged into.
      const ends = new Set([wire.from, wire.to].map((r) => view.roots.get(r.partInstanceId)))
      for (const l of alone) {
        if (l.isBreadboard || ends.has(l.part.id)) continue
        const b = box(l)
        for (let i = 1; i < pts.length; i++) {
          const x0 = Math.min(pts[i]!.x, pts[i - 1]!.x)
          const x1 = Math.max(pts[i]!.x, pts[i - 1]!.x)
          const y0 = Math.min(pts[i]!.y, pts[i - 1]!.y)
          const y1 = Math.max(pts[i]!.y, pts[i - 1]!.y)
          const clear = x1 <= b.x0 || x0 >= b.x1 || y1 <= b.y0 || y0 >= b.y1
          expect(clear, `${wire.id} runs across ${l.part.name}`).toBe(true)
        }
      }
    }
    for (const a of doc.wires) {
      for (const b of doc.wires) {
        if (a.id < b.id) {
          expect(sharedRun(view, a, b), `${a.id} hides ${b.id}`).toBeLessThan(8)
        }
      }
    }
  })

  it('keeps parts in the same holes when the board was turned in 3D', () => {
    const doc = build('half-adder')
    const straight = arrangeView(doc.parts, doc.wires)
    const yaw = 0.7
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    // Turn the whole project around the middle of the room.
    const turned = doc.parts.map((p) => {
      const [x, y, z] = p.transform.position
      const half = yawToQuaternion(yaw)
      const [, qy, , qw] = p.transform.rotation
      const rotation: [number, number, number, number] = [
        0,
        half[3] * qy + half[1] * qw,
        0,
        half[3] * qw - half[1] * qy,
      ]
      return {
        ...p,
        transform: {
          ...p.transform,
          position: [x * c + z * s, y, -x * s + z * c] as [number, number, number],
          rotation,
        },
      }
    })
    const view = arrangeView(turned, doc.wires)
    for (const [i, l] of view.layouts.entries()) {
      expect(l.cx).toBeCloseTo(straight.layouts[i]!.cx, 1)
      expect(l.cy).toBeCloseTo(straight.layouts[i]!.cy, 1)
    }
  })

  it('puts seated legs on the holes they are in', () => {
    const doc = build('plant-monitor')
    const in3d = buildPart2DLayouts(doc.parts)
    const view = arrangeView(doc.parts, doc.wires)
    const offset = (ls: readonly Part2DLayout[], id: string) => {
      const l = ls.find((x) => x.part.id === id)!
      const bb = ls.find((x) => x.isBreadboard)!
      return Math.hypot(l.pins[0]!.wx - bb.cx, l.pins[0]!.wy - bb.cy)
    }
    for (const p of doc.parts.filter(
      (x) => x.partId === 'resistor' || x.partId.startsWith('diode'),
    )) {
      expect(offset(view.layouts, p.id)).toBeCloseTo(offset(in3d, p.id), 1)
    }
  })

  it('has room for every name and pin label', () => {
    const doc = build('plant-monitor')
    for (const l of arrangeView(doc.parts, doc.wires).layouts) {
      if (l.style !== 'card') continue
      expect(l.widthMm).toBeGreaterThan(l.part.name.length * 1.5)
      for (const [i, pin] of l.pins.entries()) {
        const next = l.pins[i + 1]
        if (next && next.ly === pin.ly) expect(next.lx - pin.lx).toBeGreaterThan(5)
      }
    }
  })

  it('lets the level wire jump where two cross, and rounds corners', () => {
    const [across, down] = lanePaths([
      [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 10 },
      ],
      [
        { x: 8, y: -10 },
        { x: 8, y: 10 },
      ],
    ])
    expect(across).toBe('M 0 0 L 6.9 0 A 1.1 1.1 0 0 1 9.1 0 L 18.1 0 Q 20 0 20 1.9 L 20 10')
    expect(down).toBe('M 8 -10 L 8 10')
  })

  it('keeps the own pins of a shield apart from the pins of its board', () => {
    const doc = build('motor-shield-car')
    const { layouts } = arrangeView(doc.parts, doc.wires)
    const uno = layouts.find((l) => l.partId === 'uno')!
    const shield = layouts.find((l) => l.partId === 'shield_motor_l293d')!
    const own = shield.pins.filter((p) => !p.onHost)
    expect(own.length).toBeGreaterThan(4)
    for (const p of own) {
      for (const q of uno.pins) {
        expect(Math.hypot(p.wx - q.wx, p.wy - q.wy)).toBeGreaterThan(4)
      }
    }
  })

  it('shows the ribbon cable of a camera', () => {
    const doc = build('pi-camera-motion')
    const view = arrangeView(doc.parts, doc.wires)
    expect([...view.ribbons.keys()]).toEqual([doc.parts.find((p) => p.mount?.ribbon)!.id])
  })

  it('copes with an empty project', () => {
    const view = arrangeView([], [])
    expect(view.layouts).toEqual([])
    expect(view.wires.size).toBe(0)
  })
})
