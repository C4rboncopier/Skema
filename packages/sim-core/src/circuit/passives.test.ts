import { describe, expect, it } from 'vitest'
import type { PartManifest } from '@skema/parts/types'
import type { PartInstance, Wire } from '@skema/project-format'
import diodeJson from '../../../parts/src/basic/diode_1n4007/part.json'
import schottkyJson from '../../../parts/src/basic/diode_1n5819/part.json'
import fuseJson from '../../../parts/src/basic/fuse_500ma/part.json'
import inductorJson from '../../../parts/src/basic/inductor_100uh/part.json'
import ledJson from '../../../parts/src/basic/led_5mm/part.json'
import npnJson from '../../../parts/src/basic/npn_bc547/part.json'
import resistorJson from '../../../parts/src/basic/resistor/part.json'
import zenerJson from '../../../parts/src/basic/zener_3v3/part.json'
import unoJson from '../../../parts/src/boards/uno/part.json'
import buttonJson from '../../../parts/src/input/button_6x6/part.json'
import battery9vJson from '../../../parts/src/power/battery_9v/part.json'
import jackJson from '../../../parts/src/power/dc_jack/part.json'
import solarJson from '../../../parts/src/power/solar_panel_6v/part.json'
import ldoJson from '../../../parts/src/power/regulator_ams1117/part.json'
import { fuseLoad } from './fuse'
import { solveCircuit, type NetSolverInput } from './netSolver'
import { findOverloads } from './overload'

const CATALOG = new Map<string, PartManifest>(
  [
    ...[diodeJson, schottkyJson, fuseJson, inductorJson, ledJson, npnJson, resistorJson],
    ...[zenerJson, unoJson, buttonJson, battery9vJson, jackJson, solarJson, ldoJson],
  ].map((m) => [m.id, m as unknown as PartManifest]),
)

/** `parts('a:diode_1n4007', ['r:resistor', {resistance: 1}])`, `wires('bat.positive-a.anode')`. */
function circuit(
  parts: (string | [string, Record<string, unknown>])[],
  wires: string[],
  extra: Partial<NetSolverInput> = {},
): NetSolverInput {
  return {
    parts: parts.map((p): PartInstance => {
      const [ref, properties] = typeof p === 'string' ? [p, {}] : p
      const [id, partId] = ref.split(':') as [string, string]
      return {
        id,
        partId,
        name: id,
        transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: 1 },
        properties,
        pinLabels: {},
      }
    }),
    wires: wires.map((w, i): Wire => {
      const [from, to] = w.split('-').map((end) => {
        const [partInstanceId, pinId] = end.split('.') as [string, string]
        return { partInstanceId, pinId }
      })
      return { id: `w${i}`, from: from!, to: to!, color: '#000000', bends: [] }
    }),
    catalog: CATALOG,
    ...extra,
  }
}
const volts = (input: NetSolverInput, part: string, pin: string) =>
  solveCircuit(input).getPinNet(part, pin)?.voltage ?? null
const nodeVolts = (input: NetSolverInput, part: string, pin: string) => {
  const r = solveCircuit(input)
  return r.resistorNetVoltages.get(r.getPinNet(part, pin)?.id ?? '')
}

describe('diodes', () => {
  it('hand the supply on, one forward voltage lower, and block the other way', () => {
    const forward = circuit(
      ['bat:battery_9v', 'd:diode_1n4007', ['r:resistor', { resistance: 1000 }]],
      ['bat.positive-d.anode', 'd.cathode-r.1', 'r.2-bat.negative'],
    )
    expect(volts(forward, 'd', 'cathode')).toBeCloseTo(8.3)
    const backward = circuit(
      ['bat:battery_9v', 'd:diode_1n4007', ['r:resistor', { resistance: 1000 }]],
      ['bat.positive-d.cathode', 'd.anode-r.1', 'r.2-bat.negative'],
    )
    expect(volts(backward, 'd', 'anode')).toBeNull()
    expect(nodeVolts(backward, 'd', 'anode')).toBeUndefined()
  })

  it('settle a row of them, and the stronger of two supplies feeds the load', () => {
    const row = circuit(
      ['bat:battery_9v', 'a:diode_1n4007', 'b:diode_1n4007', 'r:resistor'],
      ['bat.positive-a.anode', 'a.cathode-b.anode', 'b.cathode-r.1', 'r.2-bat.negative'],
    )
    expect(volts(row, 'b', 'cathode')).toBeCloseTo(7.6)
    const either = circuit(
      ['bat:battery_9v', ['j:dc_jack', { v_nominal: 5 }], 'a:diode_1n4007', 'b:diode_1n5819'],
      [
        ...['bat.positive-a.anode', 'j.positive-b.anode', 'a.cathode-b.cathode'],
        ...['bat.negative-j.negative'],
      ],
    )
    const r = solveCircuit(either)
    expect(r.getPinNet('b', 'cathode')?.voltage).toBeCloseTo(8.3)
    expect(r.diagnostics).toEqual([])
  })

  it('pull an input low through a pull-up (diode AND gate)', () => {
    const and = (b: 'output_high' | 'output_low') =>
      circuit(
        ['uno:uno', 'a:diode_1n4007', 'b:diode_1n4007', ['r:resistor', { resistance: 10_000 }]],
        [
          ...['uno.5V-r.1', 'r.2-a.anode', 'a.anode-b.anode', 'b.anode-uno.D7'],
          ...['a.cathode-uno.D2', 'b.cathode-uno.D3'],
        ],
        {
          pinDrivers: [
            { partInstanceId: 'uno', pinId: 'D2', mode: 'output_high' },
            { partInstanceId: 'uno', pinId: 'D3', mode: b },
          ],
        },
      )
    expect(solveCircuit(and('output_low')).getPinNet('uno', 'D7')?.digitalValue).toBe(false)
    expect(solveCircuit(and('output_high')).getPinNet('uno', 'D7')?.digitalValue).not.toBe(false)
  })

  it('light an LED behind a resistor and a diode with the voltage that is left', () => {
    const led = circuit(
      ['bat:battery_9v', ['r:resistor', { resistance: 630 }], 'd:diode_1n4007', 'led:led_5mm'],
      ['bat.positive-r.1', 'r.2-d.anode', 'd.cathode-led.anode', 'led.cathode-bat.negative'],
    )
    const found = solveCircuit(led).leds
    expect(found.map((l) => l.partInstanceId)).toEqual(['led'])
    expect(found[0]!.currentMa).toBeCloseTo(((9 - 0.7 - 2) / 630) * 1000, 1)
  })

  it('burn when they join the supply to ground, and say so before Run', () => {
    const short = circuit(
      ['bat:battery_9v', 'd:diode_1n4007'],
      ['bat.positive-d.anode', 'd.cathode-bat.negative'],
    )
    const r = solveCircuit(short)
    expect(r.diagnostics.map((d) => d.code)).toEqual(['short_vcc_gnd'])
    expect(findOverloads(short, r)).toMatchObject([{ partInstanceId: 'd', kind: 'current' }])
    const flyback = circuit(
      ['bat:battery_9v', 'd:diode_1n4007'],
      ['bat.positive-d.cathode', 'd.anode-bat.negative'],
    )
    expect(findOverloads(flyback, solveCircuit(flyback))).toEqual([])
    expect(solveCircuit(flyback).diagnostics).toEqual([])
  })

  it('a Zener diode behind a resistor holds its voltage, and burns without one', () => {
    const zener = circuit(
      ['bat:battery_9v', ['r:resistor', { resistance: 470 }], 'z:zener_3v3'],
      ['bat.positive-r.1', 'r.2-z.cathode', 'z.anode-bat.negative'],
    )
    expect(volts(zener, 'z', 'cathode')).toBeCloseTo(3.3)
    const bare = circuit(
      ['bat:battery_9v', 'z:zener_3v3'],
      ['bat.positive-z.cathode', 'z.anode-bat.negative'],
    )
    expect(findOverloads(bare, solveCircuit(bare))).toMatchObject([{ partInstanceId: 'z' }])
  })
})

describe('resistors on an input', () => {
  const button = (pulled: 'up' | 'down', pressed: boolean) =>
    circuit(
      ['uno:uno', 'btn:button_6x6', ['r:resistor', { resistance: 10_000 }]],
      pulled === 'down'
        ? ['uno.5V-btn.1', 'btn.3-uno.D2', 'uno.D2-r.1', 'r.2-uno.GND_1']
        : ['uno.GND_1-btn.1', 'btn.3-uno.D2', 'uno.D2-r.1', 'r.2-uno.5V'],
      { pressedButtons: new Set(pressed ? ['btn'] : []) },
    )

  it('hold a button pin while nobody presses it', () => {
    expect(nodeVolts(button('down', false), 'uno', 'D2')).toBeCloseTo(0)
    expect(volts(button('down', true), 'uno', 'D2')).toBe(5)
    expect(nodeVolts(button('up', false), 'uno', 'D2')).toBeCloseTo(5)
    expect(volts(button('up', true), 'uno', 'D2')).toBe(0)
  })

  it('divide a voltage', () => {
    const divider = circuit(
      [
        ...['uno:uno', 'bat:battery_9v'],
        ...([['a:resistor', { resistance: 20_000 }]] as [string, Record<string, unknown>][]),
        ...([['b:resistor', { resistance: 10_000 }]] as [string, Record<string, unknown>][]),
      ],
      ['bat.positive-a.1', 'a.2-b.1', 'b.2-bat.negative', 'a.2-uno.A0', 'bat.negative-uno.GND_1'],
    )
    expect(nodeVolts(divider, 'uno', 'A0')).toBeCloseTo(3, 3)
  })

  it('say nothing about nets where an LED or a transistor takes current', () => {
    const led = circuit(
      ['bat:battery_9v', 'r:resistor', 'led:led_5mm'],
      ['bat.positive-r.1', 'r.2-led.anode', 'led.cathode-bat.negative'],
    )
    expect(solveCircuit(led).resistorNetVoltages.size).toBe(0)
    const base = circuit(
      ['bat:battery_9v', 'r:resistor', 'q:npn_bc547'],
      ['bat.positive-r.1', 'r.2-q.B', 'q.E-bat.negative'],
    )
    expect(solveCircuit(base).resistorNetVoltages.size).toBe(0)
  })

  it('work with a sensor that is a resistor', () => {
    const sensor = (liveOhm: number, second = true) =>
      circuit(
        ['uno:uno', 's:inductor_100uh', ['r:resistor', { resistance: 10_000 }]],
        ['uno.5V-s.1', ...(second ? ['r.2-uno.GND_1'] : [])].concat('s.2-uno.A0', 's.2-r.1'),
        {
          catalog: new Map([
            ...CATALOG,
            ['inductor_100uh', { ...CATALOG.get('inductor_100uh')!, connectivity: undefined }],
          ]),
          liveResistors: [{ partInstanceId: 's', pinA: '1', pinB: '2', resistanceOhm: liveOhm }],
        },
      )
    expect(nodeVolts(sensor(10_000), 'uno', 'A0')).toBeCloseTo(2.5)
    expect(nodeVolts(sensor(30_000), 'uno', 'A0')).toBeCloseTo(1.25)
    // With nothing on its other side there is no divider.
    expect(nodeVolts(sensor(10_000, false), 'uno', 'A0')).toBeUndefined()
  })
})

describe('supplies', () => {
  it('give the voltage they are set to', () => {
    const jack = (v: number) =>
      circuit([['j:dc_jack', { v_nominal: v }], 'r:resistor'], ['j.positive-r.1'])
    expect(volts(jack(12), 'j', 'positive')).toBe(12)
    expect(volts(jack(5), 'j', 'positive')).toBe(5)
  })

  it('follow what a panel gives right now', () => {
    const wires = ['s.positive-r.1', 's.negative-r.2']
    const sun = (voltage: number | null) =>
      circuit(['s:solar_panel_6v', 'r:resistor'], wires, {
        pinDrivers: [
          {
            partInstanceId: 's',
            pinId: 'positive',
            ...(voltage === null ? { mode: 'input' } : { mode: 'output_high', voltage }),
          },
        ],
      })
    expect(volts(circuit(['s:solar_panel_6v', 'r:resistor'], wires), 's', 'positive')).toBe(6)
    expect(volts(sun(4.2), 's', 'positive')).toBe(4.2)
    expect(volts(sun(null), 's', 'positive')).toBeNull()
  })

  it('go through the 3.3 V regulator', () => {
    const ldo = circuit(
      [['j:dc_jack', { v_nominal: 5 }], 'u:regulator_ams1117', 'r:resistor'],
      ['j.positive-u.IN', 'j.negative-u.GND', 'u.OUT-r.1'],
    )
    expect(volts(ldo, 'u', 'OUT')).toBe(3.3)
  })
})

describe('coils and fuses', () => {
  it('are a wire until the fuse is blown', () => {
    const wires = ['bat.positive-f.1', 'f.2-l.1', 'l.2-r.1', 'r.2-bat.negative']
    const c = circuit(['bat:battery_9v', 'f:fuse_500ma', 'l:inductor_100uh', 'r:resistor'], wires)
    expect(volts(c, 'r', '1')).toBe(9)
    expect(volts({ ...c, burntParts: new Set(['f']) }, 'r', '1')).toBeNull()
  })

  it('a fuse counts what hangs behind it and not what sits before it', () => {
    const c = (loadOhm: number) =>
      circuit(
        [
          ...['bat:battery_9v', 'f:fuse_500ma'],
          ...([['load:resistor', { resistance: loadOhm }]] as [string, Record<string, unknown>][]),
          ...([['before:resistor', { resistance: 9 }]] as [string, Record<string, unknown>][]),
        ],
        [
          ...['bat.positive-f.1', 'f.2-load.1', 'load.2-bat.negative'],
          ...['bat.positive-before.1', 'before.2-bat.negative'],
        ],
      )
    expect(fuseLoad(c(90), 'f')?.circuitA).toBeCloseTo(0.1)
    expect(fuseLoad(c(9), 'f')?.pins.has('load:1')).toBe(true)
    const short = circuit(
      ['bat:battery_9v', 'f:fuse_500ma'],
      ['bat.positive-f.1', 'f.2-bat.negative'],
    )
    expect(fuseLoad(short, 'f')?.circuitA).toBe(Infinity)
  })
})
