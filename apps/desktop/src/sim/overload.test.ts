import { describe, expect, it } from 'vitest'
import { partCatalog } from '@skema/parts'
import { IDENTITY_TRANSFORM, type PartInstance, type Wire } from '@skema/project-format'
import { findOverloads, solveCircuit, supplyLimit, type PinDriveInput } from '@skema/sim-core'

const part = (id: string, partId: string, properties: Record<string, unknown> = {}) =>
  ({
    id,
    partId,
    name: id,
    transform: { ...IDENTITY_TRANSFORM },
    properties,
    pinLabels: {},
  }) as PartInstance

const wires = (...links: string[]): Wire[] =>
  links.map((link, i) => {
    const [a, b] = link.split(' ').map((end) => {
      const [partInstanceId, pinId] = end.split(':')
      return { partInstanceId: partInstanceId!, pinId: pinId! }
    })
    return { id: `w${i}`, from: a!, to: b!, color: '#e5484d', bends: [] }
  })

const overloads = (
  parts: PartInstance[],
  links: string[],
  pinDrivers: PinDriveInput[] = [],
  burntParts?: ReadonlySet<string>,
) => {
  const input = { parts, wires: wires(...links), catalog: partCatalog, pinDrivers, burntParts }
  return findOverloads(input, solveCircuit(input))
}
const supply = (v: number) => part('psu', 'bench_psu', { v_set: v, i_limit: 3 })
const chip = part('u1', 'ic_74hc08')
const chipWires = ['psu:positive u1:VCC', 'psu:negative u1:GND']

describe('parts that get too much', () => {
  it('a logic chip is fine on 5 V and burns fast on 20 V', () => {
    expect(overloads([supply(5), chip], chipWires)).toEqual([])
    expect(overloads([supply(20), chip], chipWires)).toEqual([
      expect.objectContaining({ partInstanceId: 'u1', pinId: 'VCC', value: 20, limit: 7 }),
    ])
    expect(overloads([supply(20), chip], chipWires)[0]!.secondsToFail).toBeLessThan(2)
  })

  it('a little too much takes longer than a lot', () => {
    const time = (v: number) => overloads([supply(v), chip], chipWires)[0]!.secondsToFail
    expect(time(8)).toBeGreaterThan(time(12))
  })

  it('nothing happens without a way back to the supply', () => {
    expect(overloads([supply(20), chip], ['psu:positive u1:VCC'])).toEqual([])
  })

  it('an electrolytic capacitor the wrong way round is reported as backwards', () => {
    const cap = part('c1', 'cap_elec_100uf')
    expect(
      overloads([supply(9), cap], ['psu:positive c1:negative', 'psu:negative c1:positive'])[0]
        ?.kind,
    ).toBe('reversed')
    expect(
      overloads([supply(9), cap], ['psu:positive c1:positive', 'psu:negative c1:negative']),
    ).toEqual([])
  })

  it('an LED burns straight on a supply, but not on an Arduino pin', () => {
    const led = part('led', 'led_5mm')
    expect(
      overloads([supply(5), led], ['psu:positive led:anode', 'psu:negative led:cathode'])[0]?.kind,
    ).toBe('current')
    expect(
      overloads(
        [part('uno', 'uno'), led],
        ['uno:D13 led:anode', 'uno:GND_1 led:cathode'],
        [{ partInstanceId: 'uno', pinId: 'D13', mode: 'output_high' }],
      ),
    ).toEqual([])
  })

  it('an LED with 220 ohm is fine on 5 V and burns on 20 V', () => {
    const parts = (v: number) => [
      supply(v),
      part('r', 'resistor', { resistance: 220 }),
      part('led', 'led_5mm'),
    ]
    const links = ['psu:positive r:1', 'r:2 led:anode', 'psu:negative led:cathode']
    expect(overloads(parts(5), links)).toEqual([])
    expect(overloads(parts(20), links).map((o) => o.partInstanceId)).toContain('led')
  })

  it('a small resistor across a supply burns only when it turns too much into heat', () => {
    const parts = (ohm: number) => [supply(12), part('r', 'resistor', { resistance: ohm })]
    const links = ['psu:positive r:1', 'psu:negative r:2']
    expect(overloads(parts(1000), links)).toEqual([])
    expect(overloads(parts(100), links)[0]).toMatchObject({ kind: 'power', limit: 0.25 })
  })

  it('a burnt part carries no current and powers nothing', () => {
    const burnt = new Set(['u1'])
    expect(overloads([supply(20), chip], chipWires, [], burnt)).toEqual([])
    const board = solveCircuit({
      parts: [part('uno', 'uno'), chip],
      wires: wires('uno:5V u1:VCC'),
      catalog: partCatalog,
      burntParts: new Set(['uno']),
    })
    expect(board.getPinNet('u1', 'VCC')?.voltage).toBeNull()
  })

  it('no part has a limit below what it is made for', () => {
    for (const manifest of partCatalog.values()) {
      for (const pin of manifest.pins) {
        const limit = supplyLimit(manifest, pin)
        if (limit === null || typeof pin.voltage !== 'number') continue
        expect(limit, `${manifest.id} ${pin.id}`).toBeGreaterThan(pin.voltage)
      }
    }
  })
})
