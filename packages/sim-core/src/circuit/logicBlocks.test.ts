import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { PartManifest } from '@skema/parts/types'
import type { PartInstance, Wire } from '@skema/project-format'
import { LOGIC_BLOCKS } from './logicBlocks'
import { checkLogicIcs, LogicIcEngine, logicIcPins } from './logicIc'
import { solveCircuit, type NetSolverResult, type PinDriveInput } from './netSolver'

const read = (path: string) =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../../../parts/src/${path}/part.json`, import.meta.url)),
      'utf8',
    ),
  ) as PartManifest

const CHIPS = [
  ...Object.keys(LOGIC_BLOCKS),
  'ic_74hc10',
  'ic_74hc11',
  'ic_74hc20',
  'ic_74hc27',
  'ic_74hc00',
]
const CATALOG: ReadonlyMap<string, PartManifest> = new Map(
  [
    read('boards/uno'),
    read('basic/resistor'),
    read('basic/cap_elec_10uf'),
    read('basic/cap_ceramic_10nf'),
    ...CHIPS.map((id) => read(`ics/${id}`)),
  ].map((m) => [m.id, m]),
)

function part(id: string, partId: string, properties: Record<string, unknown> = {}): PartInstance {
  return {
    id,
    partId,
    name: id,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: 1 },
    properties,
    pinLabels: {},
  }
}

let wires = 0
function wire(a: string, ap: string, b: string, bp: string): Wire {
  return {
    id: `w${wires++}`,
    from: { partInstanceId: a, pinId: ap },
    to: { partInstanceId: b, pinId: bp },
    color: '#ef4444',
    bends: [],
  }
}

/** One chip with 5 V, its inputs held by the test. */
class Bench {
  readonly engine: LogicIcEngine
  readonly #parts: PartInstance[]
  readonly #levels = new Map<string, boolean>()
  #t = 0n
  result!: NetSolverResult

  constructor(
    readonly partId: string,
    readonly held: readonly string[] = logicIcPins(partId)!.inputs,
  ) {
    this.#parts = [part('uno', 'uno'), part('u1', partId)]
    this.engine = new LogicIcEngine({ parts: this.#parts, catalog: CATALOG })
  }

  set(levels: Record<string, 0 | 1>): this {
    for (const [pin, v] of Object.entries(levels)) this.#levels.set(pin, v === 1)
    this.#t += 1_000_000n
    const drivers: PinDriveInput[] = [...this.#levels].map(([pinId, high]) => ({
      partInstanceId: 'u1',
      pinId,
      mode: high ? 'output_high' : 'output_low',
    }))
    this.result = this.engine.settle(this.#t, (extra) =>
      solveCircuit({
        parts: this.#parts,
        wires: [wire('uno', '5V', 'u1', 'VCC'), wire('uno', 'GND_1', 'u1', 'GND')],
        catalog: CATALOG,
        pinDrivers: [...drivers, ...extra],
      }),
    )
    return this
  }

  pulse(pin: string, times = 1): this {
    for (let i = 0; i < times; i++) this.set({ [pin]: 1 }).set({ [pin]: 0 })
    return this
  }

  /** Outputs as text: 1, 0 or z, in the order asked. */
  read(...pins: string[]): string {
    const out = this.engine.snapshot('u1')!.outputs
    return pins.map((p) => (out[p] === 'high' ? '1' : out[p] === 'low' ? '0' : 'z')).join('')
  }
}

const num = (value: number, pins: readonly string[]): Record<string, 0 | 1> =>
  Object.fromEntries(pins.map((p, i) => [p, ((value >> i) & 1) as 0 | 1]))

describe('chips have the pins their model has', () => {
  it.each(CHIPS)('%s', (id) => {
    const manifest = CATALOG.get(id)!
    const pins = logicIcPins(id)!
    const known = [...pins.inputs, ...pins.outputs, 'VCC', 'GND'].sort()
    expect(
      manifest.pins
        .map((p) => p.id)
        .filter((p) => !p.startsWith('NC'))
        .sort(),
    ).toEqual(known)
    for (const pin of pins.outputs) {
      expect(manifest.pins.find((p) => p.id === pin)!.direction, pin).toBe('output')
    }
  })
})

describe('gates with three and four inputs', () => {
  const cases: [string, number, (n: number, all: number) => boolean][] = [
    ['ic_74hc10', 3, (n, all) => n !== all],
    ['ic_74hc11', 3, (n, all) => n === all],
    ['ic_74hc27', 3, (n) => n === 0],
    ['ic_74hc20', 4, (n, all) => n !== all],
  ]
  it.each(cases)('%s follows its table', (id, count, want) => {
    const bench = new Bench(id)
    const letters = ['A', 'B', 'C', 'D'].slice(0, count)
    for (const gate of id === 'ic_74hc20' ? [1, 2] : [1, 2, 3]) {
      for (let n = 0; n < 1 << count; n++) {
        bench.set(
          num(
            n,
            letters.map((l) => `${gate}${l}`),
          ),
        )
        expect(bench.read(`${gate}Y`), `${gate} ${n}`).toBe(want(n, (1 << count) - 1) ? '1' : '0')
      }
    }
  })
})

describe('flip-flops', () => {
  it('74HC74 takes D on the rising edge and obeys set and clear', () => {
    const b = new Bench('ic_74hc74').set({ '1CLR': 1, '1PRE': 1, '1D': 1, '1CLK': 0 })
    expect(b.read('1Q', '1QN')).toBe('01')
    expect(b.set({ '1CLK': 1 }).read('1Q', '1QN')).toBe('10')
    expect(b.set({ '1D': 0 }).read('1Q')).toBe('1')
    expect(b.set({ '1CLK': 0 }).read('1Q')).toBe('1')
    expect(b.set({ '1CLK': 1 }).read('1Q')).toBe('0')
    expect(b.set({ '1PRE': 0 }).read('1Q', '1QN')).toBe('10')
    expect(b.set({ '1PRE': 1, '1CLR': 0 }).read('1Q', '1QN')).toBe('01')
  })

  it('74HC112 sets, resets, keeps and toggles on the falling edge', () => {
    const b = new Bench('ic_74hc112').set({ '2CLR': 1, '2PRE': 1, '2J': 1, '2K': 0, '2CLK': 0 })
    expect(b.set({ '2CLK': 1 }).read('2Q')).toBe('0')
    expect(b.set({ '2CLK': 0 }).read('2Q', '2QN')).toBe('10')
    expect(b.set({ '2J': 0 }).pulse('2CLK').read('2Q')).toBe('1')
    expect(b.set({ '2J': 1, '2K': 1 }).pulse('2CLK').read('2Q')).toBe('0')
    expect(b.pulse('2CLK').read('2Q')).toBe('1')
    expect(b.set({ '2J': 0 }).pulse('2CLK').read('2Q')).toBe('0')
  })
})

describe('switches and decoders', () => {
  it('74HC125 lets go of its output when OE is HIGH', () => {
    const b = new Bench('ic_74hc125').set({ '3A': 1, '3OE': 0 })
    expect(b.read('3Y')).toBe('1')
    expect(b.set({ '3A': 0 }).read('3Y')).toBe('0')
    expect(b.set({ '3OE': 1 }).read('3Y')).toBe('z')
  })

  it('74HC138 pulls down the chosen output only', () => {
    const b = new Bench('ic_74hc138')
    const all = ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7']
    for (let n = 0; n < 8; n++) {
      b.set({ G1: 1, G2A: 0, G2B: 0, ...num(n, ['A', 'B', 'C']) })
      expect(b.read(...all)).toBe(all.map((_, i) => (i === n ? '0' : '1')).join(''))
    }
    expect(b.set({ G1: 0 }).read(...all)).toBe('11111111')
    expect(b.set({ G1: 1, G2B: 1 }).read(...all)).toBe('11111111')
  })

  it('74HC157 passes A or B', () => {
    const b = new Bench('ic_74hc157').set({ E: 0, S: 0, '4A': 1, '4B': 0 })
    expect(b.read('4Y')).toBe('1')
    expect(b.set({ S: 1 }).read('4Y')).toBe('0')
    expect(b.set({ S: 0, E: 1 }).read('4Y')).toBe('0')
  })

  it('74HC4511 lights the segments of each digit', () => {
    const b = new Bench('ic_74hc4511').set({ LE: 0, BL: 1, LT: 1 })
    const digits = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011']
    digits.push('0011111', '1110000', '1111111', '1110011', '0000000')
    digits.forEach((want, n) => {
      b.set(num(n, ['A', 'B', 'C', 'D']))
      expect(b.read('a', 'b', 'c', 'd', 'e', 'f', 'g'), String(n)).toBe(want)
    })
    b.set(num(3, ['A', 'B', 'C', 'D']))
      .set({ LE: 1 })
      .set(num(8, ['A', 'B', 'C', 'D']))
    expect(b.read('a', 'b', 'c', 'd', 'e', 'f', 'g')).toBe('1111001')
    expect(b.set({ LT: 0 }).read('a', 'f')).toBe('11')
    expect(b.set({ LT: 1, BL: 0 }).read('a', 'g')).toBe('00')
  })
})

describe('arithmetic', () => {
  it('74HC283 adds every pair with and without a carry', () => {
    const b = new Bench('ic_74hc283')
    for (let a = 0; a < 16; a += 3) {
      for (let c = 0; c < 16; c += 5) {
        for (const carry of [0, 1] as const) {
          b.set({
            ...num(a, ['A1', 'A2', 'A3', 'A4']),
            ...num(c, ['B1', 'B2', 'B3', 'B4']),
            C0: carry,
          })
          const sum = parseInt(b.read('C4', 'S4', 'S3', 'S2', 'S1'), 2)
          expect(sum, `${a}+${c}+${carry}`).toBe(a + c + carry)
        }
      }
    }
  })

  it('74HC85 compares, and passes on the chip before it when equal', () => {
    const b = new Bench('ic_74hc85').set({ IGT: 0, IEQ: 1, ILT: 0 })
    const compare = (a: number, c: number) =>
      b
        .set({ ...num(a, ['A0', 'A1', 'A2', 'A3']), ...num(c, ['B0', 'B1', 'B2', 'B3']) })
        .read('OGT', 'OEQ', 'OLT')
    expect(compare(9, 4)).toBe('100')
    expect(compare(4, 9)).toBe('001')
    expect(compare(7, 7)).toBe('010')
    expect(b.set({ IEQ: 0, IGT: 1 }).read('OGT', 'OEQ', 'OLT')).toBe('100')
  })
})

describe('counters and registers', () => {
  it('74HC161 counts to 15, carries, wraps, loads and clears', () => {
    const b = new Bench('ic_74hc161').set({ CLR: 1, LOAD: 1, ENP: 1, ENT: 1, CLK: 0 })
    const value = () => parseInt(b.read('QD', 'QC', 'QB', 'QA'), 2)
    b.pulse('CLK', 5)
    expect(value()).toBe(5)
    b.pulse('CLK', 10)
    expect(value()).toBe(15)
    expect(b.read('RCO')).toBe('1')
    b.pulse('CLK')
    expect(value()).toBe(0)
    b.set({ LOAD: 0, ...num(12, ['A', 'B', 'C', 'D']) }).pulse('CLK')
    expect(value()).toBe(12)
    b.set({ LOAD: 1, ENP: 0 }).pulse('CLK')
    expect(value()).toBe(12)
    b.set({ CLR: 0 })
    expect(value()).toBe(0)
  })

  it('74HC4017 walks through its ten outputs', () => {
    const b = new Bench('ic_74hc4017').set({ RST: 0, CE: 0, CLK: 0 })
    const pins = Array.from({ length: 10 }, (_, i) => `Q${i}`)
    for (let n = 0; n < 12; n++) {
      expect(b.read(...pins).indexOf('1')).toBe(n % 10)
      expect(b.read('CO')).toBe(n % 10 < 5 ? '1' : '0')
      b.pulse('CLK')
    }
    expect(
      b
        .set({ CE: 1 })
        .pulse('CLK')
        .read(...pins)
        .indexOf('1'),
    ).toBe(2)
    expect(b.set({ RST: 1 }).read('Q0')).toBe('1')
  })

  it('74HC165 sends H first', () => {
    const b = new Bench('ic_74hc165').set({
      CLK: 0,
      INH: 0,
      SER: 0,
      PL: 0,
      ...num(0b10010110, 'ABCDEFGH'.split('')),
    })
    b.set({ PL: 1 })
    let got = ''
    for (let i = 0; i < 8; i++) {
      got += b.read('QH')
      b.pulse('CLK')
    }
    expect(got).toBe('10010110')
  })
})

// ------------------------------------------------------------------ circuits with time

/** A circuit fed by an Uno's 5 V pin, run for a while; returns the edges of one output. */
function run(
  parts: PartInstance[],
  links: Wire[],
  untilMs: number,
  watch: string,
  drivers: (ms: number) => PinDriveInput[] = () => [],
): { edges: { ms: number; high: boolean }[]; engine: LogicIcEngine } {
  const all = [part('uno', 'uno'), ...parts]
  const engine = new LogicIcEngine({ parts: all, catalog: CATALOG })
  const edges: { ms: number; high: boolean }[] = []
  let last = false
  for (let ms = 0; ms <= untilMs; ms++) {
    engine.settle(BigInt(ms) * 1_000_000n, (extra) =>
      solveCircuit({
        parts: all,
        wires: links,
        catalog: CATALOG,
        pinDrivers: [...drivers(ms), ...extra],
      }),
    )
    const high = engine.snapshot('t1')!.outputs[watch] === 'high'
    if (high !== last) edges.push({ ms, high })
    last = high
  }
  return { edges, engine }
}

function blinker(r1: number, r2: number, cap: string, capPins: [string, string]) {
  return {
    parts: [
      part('t1', 'ic_ne555'),
      part('r1', 'resistor', { resistance: r1 }),
      part('r2', 'resistor', { resistance: r2 }),
      part('c1', cap),
    ],
    links: [
      wire('uno', '5V', 't1', 'VCC'),
      wire('uno', 'GND_1', 't1', 'GND'),
      wire('uno', '5V', 't1', 'RST'),
      wire('uno', '5V', 'r1', '1'),
      wire('r1', '2', 't1', 'DIS'),
      wire('t1', 'DIS', 'r2', '1'),
      wire('r2', '2', 't1', 'THR'),
      wire('t1', 'THR', 't1', 'TRIG'),
      wire('t1', 'THR', 'c1', capPins[0]),
      wire('c1', capPins[1], 'uno', 'GND_2'),
    ],
  }
}

describe('NE555', () => {
  it('blinks at the rate its two resistors and its capacitor give', () => {
    const { parts, links } = blinker(1000, 10_000, 'cap_elec_10uf', ['positive', 'negative'])
    const { edges } = run(parts, links, 1000, 'OUT')
    const rises = edges.filter((e) => e.high).map((e) => e.ms)
    // 0.693 (R1 + 2 R2) C = 145.6 ms, of which 0.693 (R1 + R2) C = 76.2 ms HIGH.
    const period = (rises.at(-1)! - rises[1]!) / (rises.length - 2)
    expect(period).toBeGreaterThan(144)
    expect(period).toBeLessThan(147)
    const i = edges.findIndex((e, k) => k > 1 && e.high)
    expect(edges[i + 1]!.ms - edges[i]!.ms).toBeGreaterThanOrEqual(75)
    expect(edges[i + 1]!.ms - edges[i]!.ms).toBeLessThanOrEqual(77)
  })

  it('plays a note: 10 kΩ, 68 kΩ and 10 nF make about 988 Hz', () => {
    const { parts, links } = blinker(10_000, 68_000, 'cap_ceramic_10nf', ['1', '2'])
    const { engine } = run(parts, links, 30, 'OUT')
    expect(engine.toneHz('t1', 'OUT')).toBeGreaterThan(980)
    expect(engine.toneHz('t1', 'OUT')).toBeLessThan(995)
  })

  it('gives one pulse of 1.1 R C when TRIG goes LOW', () => {
    const parts = [
      part('t1', 'ic_ne555'),
      part('r1', 'resistor', { resistance: 10_000 }),
      part('c1', 'cap_elec_10uf'),
    ]
    const links = [
      wire('uno', '5V', 't1', 'VCC'),
      wire('uno', 'GND_1', 't1', 'GND'),
      wire('uno', '5V', 'r1', '1'),
      wire('r1', '2', 't1', 'DIS'),
      wire('t1', 'DIS', 't1', 'THR'),
      wire('t1', 'THR', 'c1', 'positive'),
      wire('c1', 'negative', 'uno', 'GND_2'),
    ]
    const { edges } = run(parts, links, 400, 'OUT', (ms) => [
      {
        partInstanceId: 't1',
        pinId: 'TRIG',
        mode: ms >= 100 && ms < 110 ? 'output_low' : 'output_high',
      },
    ])
    expect(edges.map((e) => e.high)).toEqual([true, false])
    expect(edges[0]!.ms).toBe(100)
    expect(edges[1]!.ms - edges[0]!.ms).toBeGreaterThanOrEqual(109)
    expect(edges[1]!.ms - edges[0]!.ms).toBeLessThanOrEqual(111)
  })

  it('stays off while RST is LOW', () => {
    const { parts, links } = blinker(1000, 10_000, 'cap_elec_10uf', ['positive', 'negative'])
    const held = links.filter((w) => w.to.pinId !== 'RST')
    held.push(wire('uno', 'GND_3', 't1', 'RST'))
    expect(run(parts, held, 300, 'OUT').edges).toEqual([])
  })
})

describe('LM393', () => {
  const parts = [part('uno', 'uno'), part('u1', 'ic_lm393')]
  const links = [wire('uno', '5V', 'u1', 'VCC'), wire('uno', 'GND_1', 'u1', 'GND')]
  const at = (plus: number, minus: number) => {
    const engine = new LogicIcEngine({ parts, catalog: CATALOG })
    engine.settle(1_000_000n, (extra) =>
      solveCircuit({
        parts,
        wires: links,
        catalog: CATALOG,
        pinDrivers: [
          { partInstanceId: 'u1', pinId: '1INP', mode: 'output_high', voltage: plus },
          { partInstanceId: 'u1', pinId: '1INN', mode: 'output_high', voltage: minus },
          ...extra,
        ],
      }),
    )
    return engine.snapshot('u1')!.outputs['1OUT']
  }

  it('pulls down when IN- is higher and lets go otherwise', () => {
    expect(at(1.2, 2.5)).toBe('low')
    expect(at(2.6, 2.5)).toBe('off')
  })

  it('compares a sensor voltage the circuit solver does not know', () => {
    const engine = new LogicIcEngine({
      parts,
      catalog: CATALOG,
      sensorVolts: () => 1,
    })
    engine.settle(1_000_000n, (extra) =>
      solveCircuit({
        parts,
        wires: [...links, wire('uno', 'A0', 'u1', '1INP')],
        catalog: CATALOG,
        pinDrivers: [
          { partInstanceId: 'u1', pinId: '1INN', mode: 'output_high', voltage: 2 },
          ...extra,
        ],
      }),
    )
    expect(engine.snapshot('u1')!.outputs['1OUT']).toBe('low')
  })

  it('may share its output line, and unused inputs are no problem', () => {
    const wired = [...links, wire('u1', '1OUT', 'u1', '2OUT')]
    const result = solveCircuit({ parts, wires: wired, catalog: CATALOG, pinDrivers: [] })
    expect(checkLogicIcs({ parts, wires: wired, catalog: CATALOG }, result)).toEqual([])
  })
})
