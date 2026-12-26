import { afterEach, describe, expect, it } from 'vitest'
import type { ProjectDocument } from '@skema/project-format'
import { SimSessionCore } from './simSessionCore'
import type { SimSnapshot } from './simTypes'
import { buildTemplate, templateConfig } from './templateHarness'

const cores: SimSessionCore[] = []
afterEach(() => cores.splice(0).forEach((c) => c.dispose()))

/** The half adder with its board swapped for a bench supply. */
function halfAdder(volts: number) {
  const doc = buildTemplate('half-adder')
  const board = doc.devices[0]?.partInstanceId ?? doc.parts.find((p) => p.partId === 'uno')!.id
  const supply: ProjectDocument = {
    ...doc,
    devices: [],
    parts: doc.parts.map((p) =>
      p.id === board
        ? { ...p, partId: 'bench_psu', properties: { v_set: volts, i_limit: 3, output_on: true } }
        : p,
    ),
    wires: doc.wires.map((w) => {
      const end = (e: typeof w.from) =>
        e.partInstanceId === board
          ? { ...e, pinId: e.pinId.startsWith('GND') ? 'negative' : 'positive' }
          : e
      return { ...w, from: end(w.from), to: end(w.to) }
    }),
  }
  const core = new SimSessionCore(templateConfig(supply))
  cores.push(core)
  return core
}

function damageAfter(core: SimSessionCore, ms: number): NonNullable<SimSnapshot['damage']> {
  core.stepSlices(ms)
  return core.takeSnapshot().damage ?? {}
}

describe('burning parts', () => {
  it('the half adder is fine on 5 V', () => {
    expect(damageAfter(halfAdder(5), 3000)).toEqual({})
  })

  it('on 20 V both chips smoke and then burn out, and say why', () => {
    const core = halfAdder(20)
    const smoking = Object.values(damageAfter(core, 300))
    expect(smoking.length).toBeGreaterThan(0)
    expect(smoking.every((d) => !d.burnt && d.heat > 0)).toBe(true)
    const after = damageAfter(core, 3000)
    const chips = Object.entries(after).filter(([, d]) => d.burnt)
    expect(chips.length).toBeGreaterThanOrEqual(2)
    expect(chips[0]![1].reason).toMatch(/20 V on VCC, and 7 V is the most it takes/)
  })

  it('a burnt chip stays dead when the voltage goes back to normal', () => {
    const core = halfAdder(20)
    damageAfter(core, 3000)
    const psu = core.takeSnapshot()
    expect(psu.damage).toBeUndefined() // nothing new to tell
    core.setBenchSupply(buildTemplate('half-adder').devices[0]?.partInstanceId ?? 'uno', {
      vSet: 5,
    })
    core.stepSlices(1000)
    const visuals = core.takeSnapshot().visuals
    if (visuals) {
      for (const v of Object.values(visuals)) if (v.kind === 'logic') expect(v.powered).toBe(false)
    }
  })
})
