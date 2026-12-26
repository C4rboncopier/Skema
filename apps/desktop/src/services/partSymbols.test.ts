import { describe, expect, it } from 'vitest'
import { partCatalog } from '@skema/parts'
import type { PartInstance } from '@skema/project-format'
import { arrangeView } from './arrangedLayout'
import { buildPart2DLayout, type Part2DLayout } from './breadboard2dLayout'
import { farads, marking, ohms, partSymbol } from './partSymbols'

const place = (partId: string, name = partCatalog.get(partId)!.name): PartInstance => ({
  id: 'p',
  partId,
  name,
  transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: 1 },
  properties: {},
  pinLabels: {},
})

/** Text that would stick out of the body, by the same rough letter width the drawing uses. */
function spilling(layout: Part2DLayout): string[] {
  const manifest = partCatalog.get(layout.partId)
  const symbol = partSymbol(layout, manifest)
  return symbol.shapes.flatMap((s) => {
    if (s.tag !== 'text' || s.at['text-anchor'] !== 'middle') return []
    const half = (s.text!.length * Number(s.at['font-size']) * 0.58) / 2
    const reach = Math.abs(Number(s.at.x)) + half
    return reach > Math.max(symbol.width, layout.widthMm) / 2 + 0.1 ? [s.text!] : []
  })
}

describe('part drawings', () => {
  it.each([...partCatalog.keys()].filter((id) => !id.startsWith('breadboard_')))(
    'keeps the print on %s inside it, however long its name is',
    (partId) => {
      const long = place(partId, 'A very long name that someone gave to this part 100µF')
      for (const part of [place(partId), long]) {
        expect(spilling(buildPart2DLayout(part))).toEqual([])
        expect(spilling(arrangeView([part], []).layouts[0]!)).toEqual([])
      }
    },
  )

  it('prints the value or the type on a part, not its name', () => {
    const print = (id: string) =>
      marking(buildPart2DLayout(place(id, 'My part')), partCatalog.get(id))
    expect(print('cap_elec_100uf')).toBe('100µF')
    expect(print('cap_ceramic_100nf')).toBe('100nF')
    expect(print('ic_74hc86')).toBe('74HC86')
    expect(print('npn_2n2222')).toBe('2N2222A')
    expect(print('regulator_7805')).toBe('7805')
  })

  it.each([...partCatalog.keys()].filter((id) => !id.startsWith('breadboard_')))(
    'keeps the pins of %s on it, apart from each other',
    (partId) => {
      const [l] = arrangeView([place(partId)], []).layouts
      const at = l!.pins.map((p) => [p.lx, p.ly] as const)
      const own = l!.style === 'captioned'
      for (const [x, y] of own ? [] : at) {
        expect(Math.abs(x)).toBeLessThanOrEqual(l!.widthMm / 2)
        expect(Math.abs(y)).toBeLessThanOrEqual(l!.heightMm / 2)
      }
      const apart = at.flatMap(([x, y], i) =>
        at.slice(i + 1).map((b) => Math.hypot(x - b[0], y - b[1])),
      )
      expect(Math.min(Infinity, ...apart)).toBeGreaterThan(1.9)
    },
  )

  it('lights the segments of an LED bar one by one', () => {
    const layout = buildPart2DLayout(place('led_bar_10'))
    const fills = partSymbol(layout, partCatalog.get('led_bar_10'), { lamps: { bar2: 1 } })
      .shapes.filter((s) => s.tag === 'rect')
      .slice(1)
      .map((s) => s.at.fill)
    expect(fills.filter((f) => f === fills[1])).toHaveLength(1)
  })

  it('writes values the short way', () => {
    expect([ohms(330), ohms(4700), ohms(1e6)]).toEqual(['330Ω', '4.7k', '1M'])
    expect([farads(1e-4), farads(1e-7), farads(2.2e-11)]).toEqual(['100µF', '100nF', '22pF'])
  })

  it('brings the legs of a loose capacitor out from under it', () => {
    const [l] = arrangeView([place('cap_elec_100uf')], []).layouts
    const symbol = partSymbol({ ...l!, pins: [] }, partCatalog.get('cap_elec_100uf'))
    for (const pin of l!.pins) expect(Math.abs(pin.lx)).toBeGreaterThan(symbol.width / 2)
  })
})
