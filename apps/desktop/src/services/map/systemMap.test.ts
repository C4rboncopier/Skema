import { describe, expect, it } from 'vitest'
import { createEmptyProject, IDENTITY_TRANSFORM, type ProjectDocument } from '@skema/project-format'
import { smartRoomTemplate } from '@/services/templates/smartRoom'
import { projectTemplates } from '@/services/templates'
import { fitMap, layoutSystemMap, stationTextBox } from './layout'
import { buildSystemMap, networkRoute } from './systemMap'

const build = () => smartRoomTemplate.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' })

/** Parts as `id: partId`, wires as `part.pin>part.pin`. */
function project(parts: Record<string, string>, wires: string[]): ProjectDocument {
  const doc = createEmptyProject({ id: 'p', name: 'p', now: '2026-01-01T00:00:00.000Z' })
  let i = 0
  for (const [id, partId] of Object.entries(parts)) {
    doc.parts.push({
      id,
      partId,
      name: id,
      transform: { ...IDENTITY_TRANSFORM, position: [i++, 0, 0] },
      properties: {},
      pinLabels: {},
    })
  }
  wires.forEach((w, n) => {
    const [from, to] = w.split('>').map((end) => {
      const [partInstanceId, pinId] = end.split('.') as [string, string]
      return { partInstanceId, pinId }
    })
    doc.wires.push({ id: `w${n}`, from: from!, to: to!, color: '#000000', bends: [] })
  })
  return doc
}
const pair = (l: { from: string; to: string }) => `${l.from}>${l.to}`

describe('buildSystemMap', () => {
  it('draws the smart room from sensors to the dashboard and leaves the breadboard out', () => {
    const map = buildSystemMap(build())
    expect(map.lines.map(pair).sort()).toEqual(
      [
        'broker>dashboard',
        'esp-1>relay-1',
        'esp-1>router-1',
        'ldr-1>esp-1',
        'pir-1>esp-1',
        'relay-1>lamp-1',
        'router-1>broker',
      ].sort(),
    )
    expect(map.stations.map((s) => s.id)).not.toContain('bb-1')
    expect(map.stations.map((s) => s.id)).not.toContain('r-lamp')
    const signal = Object.fromEntries(map.lines.map((l) => [pair(l), l.signal]))
    expect(signal['pir-1>esp-1']).toBe('input')
    expect(signal['esp-1>relay-1']).toBe('output')
    expect(signal['esp-1>router-1']).toBe('network')
  })

  it('joins a camera on its ribbon cable to the Pi', () => {
    const pi = projectTemplates.find((t) => t.meta.id === 'pi-camera-motion')!
    const map = buildSystemMap(pi.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' }))
    expect(map.lines.map((l) => [pair(l), l.label, l.signal])).toEqual([
      [expect.stringMatching(/>pi/), 'Camera cable', 'bus'],
    ])
    expect(map.stations.every((s) => s.kind === 'board' || s.boardId !== null)).toBe(true)
  })

  it('names a line after the pin that says most', () => {
    const doc = project({ uno: 'uno', relay: 'relay_1ch', pump: 'pump_mini' }, [
      'uno.D7>relay.IN',
      'relay.NO>pump.positive',
    ])
    expect(buildSystemMap(doc).lines.map((l) => l.label)).toEqual(['D7', 'NO'])
  })

  it('shows power and ground only when asked', () => {
    const doc = project({ uno: 'uno', dht: 'dht22' }, [
      'uno.5V>dht.VCC',
      'uno.GND_1>dht.GND',
      'uno.D2>dht.DATA',
    ])
    expect(buildSystemMap(doc).lines.map((l) => l.signal)).toEqual(['input'])
    expect(
      buildSystemMap(doc, { power: true })
        .lines.map((l) => l.signal)
        .sort(),
    ).toEqual(['ground', 'input', 'power'])
  })

  it('names both ends when a part has several lines, and splits trigger from echo', () => {
    const map = buildSystemMap(
      project({ uno: 'uno', eye: 'ultrasonic_hcsr04' }, ['uno.D9>eye.TRIG', 'uno.D10>eye.ECHO']),
    )
    expect(map.lines.map((l) => [l.label, l.signal])).toEqual([
      ['Trig D9', 'output'],
      ['Echo D10', 'input'],
    ])
  })

  it('draws a bus as one line', () => {
    const map = buildSystemMap(
      project({ uno: 'uno', oled: 'oled_096_i2c' }, ['uno.A4>oled.SDA', 'uno.A5>oled.SCL']),
    )
    expect(map.lines).toHaveLength(1)
    expect(map.lines[0]).toMatchObject({ signal: 'bus', label: 'I2C' })
    expect(map.lines[0]!.wireIds).toHaveLength(2)
  })

  it('bundles more than three wires of one kind', () => {
    const map = buildSystemMap(
      project({ uno: 'uno', keys: 'keypad_4x4' }, [
        'uno.D2>keys.R1',
        'uno.D3>keys.R2',
        'uno.D4>keys.R3',
        'uno.D5>keys.R4',
      ]),
    )
    expect(map.lines.map((l) => l.label)).toEqual(['4 wires'])
  })

  it('follows a signal through a resistor but never into power or ground', () => {
    const map = buildSystemMap(
      project({ uno: 'uno', r: 'resistor', led: 'led_5mm', led2: 'led_5mm', r2: 'resistor' }, [
        'uno.D8>r.1',
        'r.2>led.anode',
        'led.cathode>uno.GND_1',
        'uno.D9>led2.anode',
        'led2.cathode>r2.1',
        'r2.2>uno.GND_2',
      ]),
    )
    expect(map.lines.map(pair)).toEqual(['uno>led', 'uno>led2'])
  })

  it('links two boards that talk over serial', () => {
    const map = buildSystemMap(
      project({ a: 'uno', b: 'esp32_devkit_v1' }, ['a.D1>b.RX2', 'a.D0>b.TX2']),
    )
    expect(map.lines).toHaveLength(1)
    expect(map.lines[0]).toMatchObject({ signal: 'bus', label: 'Serial' })
  })

  it('folds a board and its parts into one station', () => {
    const map = buildSystemMap(build(), { folded: new Set(['esp-1']) })
    expect(map.stations.map((s) => s.id).sort()).toEqual([
      'broker',
      'dashboard',
      'esp-1',
      'router-1',
    ])
    expect(map.stations.find((s) => s.id === 'esp-1')!.folded).toBe(4)
  })

  it('shows an outside service once something has talked to it', () => {
    const map = buildSystemMap(build(), { services: ['api.skema.local'] })
    expect(map.lines.map(pair)).toContain('router-1>api.skema.local')
  })

  it('finds the way a message takes', () => {
    const map = buildSystemMap(build())
    const byId = Object.fromEntries(map.lines.map((l) => [l.id, pair(l)]))
    expect(networkRoute(map, 'esp-1', 'broker').map((s) => [byId[s.lineId], s.reverse])).toEqual([
      ['esp-1>router-1', false],
      ['router-1>broker', false],
    ])
    expect(networkRoute(map, 'broker', 'esp-1').map((s) => s.reverse)).toEqual([true, true])
    expect(networkRoute(map, 'esp-1', 'nowhere')).toEqual([])
  })
})

describe('layoutSystemMap', () => {
  it.each(projectTemplates.map((t) => [t.meta.id, t] as const))(
    '%s: no line runs along another one',
    (_id, template) => {
      const doc = template.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' })
      const level = layoutSystemMap(buildSystemMap(doc)).lines.flatMap((l) =>
        l.points.slice(1).flatMap((b, i) => {
          const a = l.points[i]!
          const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
          return a.y === b.y ? [{ id: l.id, y: a.y, left, right }] : []
        }),
      )
      for (const a of level) {
        for (const b of level) {
          if (a.id >= b.id || Math.abs(a.y - b.y) >= 9) continue
          const shared = Math.min(a.right, b.right) - Math.max(a.left, b.left)
          expect(shared, `${a.id} and ${b.id}`).toBeLessThan(12)
        }
      }
    },
  )

  const docs = projectTemplates.map((t) => ({
    name: t.meta.id,
    doc: t.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' }),
  }))

  it.each(docs)('$name: every bend is 45 degrees and stations do not touch', ({ doc }) => {
    const layout = layoutSystemMap(buildSystemMap(doc, { power: true }))
    for (const line of layout.lines) {
      const points = line.points
      for (let i = 1; i < points.length; i++) {
        const dx = Math.abs(points[i]!.x - points[i - 1]!.x)
        const dy = Math.abs(points[i]!.y - points[i - 1]!.y)
        expect(dx < 0.01 || dy < 0.01 || Math.abs(dx - dy) < 0.01).toBe(true)
      }
    }
    for (const a of layout.stations) {
      expect(a.x).toBeGreaterThan(0)
      expect(a.y - a.height / 2).toBeGreaterThan(0)
      expect(a.y + a.height / 2).toBeLessThan(layout.height)
      for (const b of layout.stations) {
        if (a === b || a.x !== b.x) continue
        expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual((a.height + b.height) / 2 + 8)
      }
    }
  })

  it.each(docs)('$name: no line runs through a name', ({ doc }) => {
    const layout = layoutSystemMap(buildSystemMap(doc))
    for (const station of layout.stations) {
      const text = stationTextBox(station)
      for (const line of layout.lines) {
        line.points.slice(1).forEach((b, i) => {
          const a = line.points[i]!
          const crosses =
            Math.max(a.x, b.x) > text.left &&
            Math.min(a.x, b.x) < text.right &&
            Math.max(a.y, b.y) > text.top &&
            Math.min(a.y, b.y) < text.bottom
          expect(crosses, `${line.id} through ${station.name}`).toBe(false)
        })
      }
    }
  })

  it.each(docs)('$name: labels keep off names and lines start at their station', ({ doc }) => {
    const layout = layoutSystemMap(buildSystemMap(doc))
    for (const line of layout.lines) {
      for (const [id, end] of [
        [line.from, line.points[0]!],
        [line.to, line.points.at(-1)!],
      ] as const) {
        const s = layout.stations.find((x) => x.id === id)!
        expect(Math.abs(end.y - s.y)).toBeLessThanOrEqual(s.height / 2)
      }
      if (!line.labelShown) continue
      const half = line.label.length * 3.4 + 4
      for (const s of layout.stations) {
        const text = stationTextBox(s)
        const overlap =
          line.labelAt.x + half > text.left &&
          line.labelAt.x - half < text.right &&
          line.labelAt.y > text.top &&
          line.labelAt.y - 9 < text.bottom
        expect(overlap, `${line.label} on ${s.name}`).toBe(false)
      }
    }
  })

  it('takes the lines to the next column past a part and its value, not through them', () => {
    const axis = (motor: string, name: string) =>
      ['A1', 'A2', 'B1', 'B2'].map((c) => `cnc.${name}_${c}>${motor}.${c}`)
    const doc = project(
      {
        ...{ uno: 'uno', cnc: 'shield_cnc_v3', relay: 'relay_2ch' },
        ...{ x: 'stepper_nema17', y: 'stepper_nema17', z: 'stepper_nema17' },
      },
      [...axis('x', 'X'), ...axis('y', 'Y'), ...axis('z', 'Z'), 'uno.A0>relay.IN1'],
    )
    doc.parts[1]!.mount = { hostId: 'uno', header: 'arduino_r3' }
    const layout = layoutSystemMap(buildSystemMap(doc))
    const relay = layout.stations.find((s) => s.id === 'relay')!
    const name = stationTextBox(relay)
    for (const line of layout.lines.filter((l) => l.from === 'cnc' || l.to === 'cnc')) {
      line.points.slice(1).forEach((b, i) => {
        const a = line.points[i]!
        const beside = Math.min(a.x, b.x) < Math.max(name.right, relay.x + 40)
        const level =
          Math.max(a.y, b.y) > name.top && Math.min(a.y, b.y) < relay.y + relay.height / 2 + 24
        const past = Math.max(a.x, b.x) > relay.x - 20
        expect(beside && level && past, `${line.id} over the relay`).toBe(false)
      })
    }
  })

  it('writes the name of a line between two boards beside it', () => {
    const doc = projectTemplates
      .find((t) => t.meta.id === 'parking-sensor')!
      .build({ id: 'p', now: '2026-01-01T00:00:00.000Z' })
    const layout = layoutSystemMap(buildSystemMap(doc))
    const serial = layout.lines.find((l) => l.label === 'Serial')!
    const x = Math.max(...serial.points.map((p) => p.x))
    expect(serial.labelAt.x).toBeGreaterThan(x)
    expect(serial.labelAt.anchor).toBe('start')
  })

  it('draws one part and its board on a straight line', () => {
    const layout = layoutSystemMap(
      buildSystemMap(project({ uno: 'uno', servo: 'servo_sg90' }, ['uno.D9>servo.SIG'])),
    )
    expect(layout.lines[0]!.points).toHaveLength(2)
  })

  it('gives parts behind parts a column each, also without a board', () => {
    const doc = project({ button: 'pushbutton', gate: 'ic_74hc08', led: 'led_5mm_red' }, [
      'button.1>gate.1A',
      'gate.1Y>led.anode',
    ])
    const at = new Map(layoutSystemMap(buildSystemMap(doc)).stations.map((s) => [s.id, s.x]))
    expect(at.get('button')!).toBeLessThan(at.get('gate')!)
    expect(at.get('gate')!).toBeLessThan(at.get('led')!)
  })

  it('keeps the map clear of the buttons in the corner', () => {
    const size = { width: 700, height: 200 }
    const view = fitMap({ width: 640, height: 190 }, size, 0.3)
    expect(view.x + 640 * view.scale).toBeLessThanOrEqual(700 - 172)
    // A low map passes under them and can use the whole width.
    expect(fitMap({ width: 640, height: 100 }, size, 0.3).scale).toBeGreaterThan(1)
  })

  it('puts sensors left of the board and the network right of it', () => {
    const at = new Map(layoutSystemMap(buildSystemMap(build())).stations.map((s) => [s.id, s.x]))
    expect(at.get('pir-1')!).toBeLessThan(at.get('esp-1')!)
    expect(at.get('esp-1')!).toBeLessThan(at.get('relay-1')!)
    expect(at.get('relay-1')!).toBeLessThan(at.get('lamp-1')!)
    expect(at.get('router-1')!).toBeLessThan(at.get('broker')!)
    expect(at.get('broker')!).toBeLessThan(at.get('dashboard')!)
  })
})
