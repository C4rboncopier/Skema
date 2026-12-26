import { partCatalog } from '@skema/parts'
import { isScrewed } from '@skema/parts/mounting'
import { describe, expect, it } from 'vitest'
import { smartRoomTemplate } from '@/services/templates/smartRoom'
import { projectTemplates } from '@/services/templates'
import { buildGuide, guideCsv, guidePage } from './buildGuide'

const doc = () => smartRoomTemplate.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' })

describe('buildGuide', () => {
  it('counts what to buy, with values, and never lists a wire end as a part', () => {
    const { shopping } = buildGuide(doc())
    const row = (name: string) => shopping.find((r) => r.name === name)
    expect(row('ESP32 DevKit V1 (30-pin)')?.quantity).toBe(1)
    expect(shopping.find((r) => r.partId === 'resistor')).toMatchObject({
      quantity: 1,
      detail: '220 Ω',
    })
    expect(shopping.find((r) => r.partId === 'led_5mm')?.detail).toBe('Yellow')
    expect(shopping.at(-1)).toMatchObject({ name: 'Jumper wire', quantity: doc().wires.length })
  })

  it('merges parts that are the same and keeps different values apart', () => {
    const project = doc()
    const resistor = project.parts.find((p) => p.partId === 'resistor')!
    project.parts.push(
      { ...resistor, id: 'r2' },
      { ...resistor, id: 'r3', properties: { resistance: 10_000 } },
    )
    const rows = buildGuide(project).shopping.filter((r) => r.partId === 'resistor')
    expect(rows.map((r) => [r.detail, r.quantity])).toEqual([
      ['220 Ω', 2],
      ['10 kΩ', 1],
    ])
  })

  it('places parts first, wires next, and connects power last', () => {
    const { steps } = buildGuide(doc())
    const kinds = steps.map((s) => s.kind)
    expect(kinds).toEqual([...kinds].sort((a, b) => order(a) - order(b)))
    expect(steps.filter((s) => s.kind !== 'place')).toHaveLength(doc().wires.length)
    function order(k: string) {
      return ['place', 'signal', 'ground', 'power'].indexOf(k)
    }
  })

  it('says which hole each leg goes into and names both ends of a wire', () => {
    const { steps } = buildGuide(doc())
    expect(steps.find((s) => s.partId === 'lamp-1')?.text).toBe(
      'Lamp: long leg in h28, short leg in h27',
    )
    expect(steps.find((s) => s.text.includes('Motion sensor OUT'))?.text).toBe(
      'Motion sensor OUT to ESP32 D27',
    )
    expect(steps.find((s) => s.text.startsWith('ESP32 VIN'))?.text).toBe(
      'ESP32 VIN to Breadboard back + rail, hole 19',
    )
  })

  it('says which board a shield, HAT or camera goes onto', () => {
    const said = projectTemplates.flatMap((t) => {
      const project = t.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' })
      const { steps } = buildGuide(project)
      return project.parts
        .filter((p) => p.mount)
        .map((p) => {
          const host = project.parts.find((h) => h.id === p.mount!.hostId)!.name
          const seat = isScrewed(partCatalog.get(p.partId)?.mount)
            ? 'screw it onto'
            : 'plug it onto'
          const how = p.mount!.ribbon ? 'connect its ribbon cable to' : seat
          return [steps.find((s) => s.partId === p.id)?.text, `${p.name}: ${how} ${host}`]
        })
    })
    expect(said.length).toBeGreaterThan(5)
    for (const [text, wanted] of said) expect(text).toBe(wanted)
  })

  it('writes a CSV a spreadsheet can open', () => {
    const project = doc()
    project.parts[0]!.name = 'Router, "big"'
    const csv = guideCsv(project)
    expect(csv.startsWith('\uFEFFPart,Value,Quantity\r\n')).toBe(true)
    expect(csv).toContain('220 Ω,1\r\n')
    expect(csv).toContain('Step,Do this,Wire colour\r\n')
  })

  it('escapes names on the printable page', () => {
    const project = doc()
    project.name = '<img src=x>'
    const page = guidePage(project)
    expect(page).not.toContain('<img src=x>')
    expect(page).toContain('&lt;img src=x&gt;')
  })

  it.each(projectTemplates.map((t) => [t.meta.id, t] as const))('%s has a guide', (_id, t) => {
    const project = t.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' })
    const guide = buildGuide(project)
    expect(guide.steps.length).toBeGreaterThan(0)
    expect(new Set(guide.steps.map((s) => s.id)).size).toBe(guide.steps.length)
    for (const s of guide.steps) expect(s.text).not.toMatch(/undefined|_pos_|_neg_/)
  })
})
