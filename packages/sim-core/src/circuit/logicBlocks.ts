/**
 * Chips that are more than a set of gates: flip-flops, counters, decoders, shift registers, the
 * LM393 comparator and the NE555 timer. `LogicIcEngine` reads their inputs, calls `step` and puts
 * the outputs on the nets after the chip's delay. Everything here is pure: a chip's memory lives in
 * the `BlockState` it is given.
 */

export type BlockLevel = 'hi' | 'lo' | 'z'

/** A chip's memory: numbers by name, empty at power-up. */
export type BlockState = Record<string, number>

export interface BlockIo {
  /** Logic level of an input; a floating input reads as its idle level. */
  high(pin: string): boolean
  /** The input went LOW to HIGH since the last step. */
  rise(pin: string): boolean
  /** The input went HIGH to LOW since the last step. */
  fall(pin: string): boolean
  /** Voltage of an input against the chip's GND, null when nothing drives it. */
  volts(pin: string): number | null
}

export interface LogicBlock {
  readonly inputs: readonly string[]
  readonly outputs: readonly string[]
  /** Active-low inputs: left open they count as HIGH, so they do nothing. */
  readonly idleHigh?: readonly string[]
  /** Inputs that are fine without a wire. */
  readonly optional?: readonly string[]
  /** Outputs that can let go of the line, so several may share it. */
  readonly shared?: readonly string[]
  /** Working supply in volts; 2 V to 6 V for a 74HC chip. */
  readonly supply?: readonly [number, number]
  /** Largest output current in amps. */
  readonly currentA?: number
  /** A HIGH output stays this much under the supply. */
  readonly highDropV?: number
  step(state: BlockState, io: BlockIo): Record<string, BlockLevel>
}

const lv = (on: boolean): BlockLevel => (on ? 'hi' : 'lo')

/** Reads pins as a number, first pin = lowest bit. */
const word = (io: BlockIo, pins: readonly string[]): number =>
  pins.reduce((n, pin, i) => n | (io.high(pin) ? 1 << i : 0), 0)

/** Puts a number on pins, first pin = lowest bit. */
const bits = (value: number, pins: readonly string[]): Record<string, BlockLevel> =>
  Object.fromEntries(pins.map((pin, i) => [pin, lv(((value >> i) & 1) === 1)]))

const each = (
  units: readonly number[],
  step: (n: number) => Record<string, BlockLevel>,
): Record<string, BlockLevel> => Object.assign({}, ...units.map(step)) as Record<string, BlockLevel>

/** Set, clear and the two outputs shared by the flip-flops; `clocked` gives the new bit on an edge. */
function flipFlop(
  state: BlockState,
  io: BlockIo,
  n: number,
  clocked: (q: number) => number,
): Record<string, BlockLevel> {
  const key = `q${n}`
  const set = !io.high(`${n}PRE`)
  const clear = !io.high(`${n}CLR`)
  let q = state[key] ?? 0
  if (set) q = 1
  else if (clear) q = 0
  else q = clocked(q)
  state[key] = q
  return { [`${n}Q`]: lv(q === 1 || set), [`${n}QN`]: lv(q === 0 || clear) }
}

const HC4017_OUTPUTS = ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9'] as const
const HC165_INPUTS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const
const HC138_OUTPUTS = ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'] as const
const SEGMENTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const
/** Segments of 0 to 9 on a 74HC4511, bit 0 = a. Its 6 and 9 have no tail. */
const DIGITS_4511 = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7c, 0x07, 0x7f, 0x67] as const

export const LOGIC_BLOCKS: Readonly<Record<string, LogicBlock>> = {
  // Two D flip-flops, rising edge.
  ic_74hc74: {
    inputs: ['1CLR', '1D', '1CLK', '1PRE', '2PRE', '2CLK', '2D', '2CLR'],
    outputs: ['1Q', '1QN', '2Q', '2QN'],
    idleHigh: ['1CLR', '1PRE', '2CLR', '2PRE'],
    step: (state, io) =>
      each([1, 2], (n) => {
        const clock = io.rise(`${n}CLK`)
        const d = io.high(`${n}D`)
        return flipFlop(state, io, n, (q) => (clock ? Number(d) : q))
      }),
  },
  // Two JK flip-flops, falling edge.
  ic_74hc112: {
    inputs: ['1CLK', '1K', '1J', '1PRE', '2PRE', '2J', '2K', '2CLK', '2CLR', '1CLR'],
    outputs: ['1Q', '1QN', '2Q', '2QN'],
    idleHigh: ['1CLR', '1PRE', '2CLR', '2PRE'],
    step: (state, io) =>
      each([1, 2], (n) => {
        const clock = io.fall(`${n}CLK`)
        const j = io.high(`${n}J`)
        const k = io.high(`${n}K`)
        return flipFlop(state, io, n, (q) => {
          if (!clock) return q
          if (j && k) return 1 - q
          return j ? 1 : k ? 0 : q
        })
      }),
  },
  // Four buffers that can let go of their output.
  ic_74hc125: {
    inputs: ['1OE', '1A', '2OE', '2A', '3A', '3OE', '4A', '4OE'],
    outputs: ['1Y', '2Y', '3Y', '4Y'],
    idleHigh: ['1OE', '2OE', '3OE', '4OE'],
    shared: ['1Y', '2Y', '3Y', '4Y'],
    step: (_state, io) =>
      each([1, 2, 3, 4], (n) => {
        const a = io.high(`${n}A`)
        return { [`${n}Y`]: io.high(`${n}OE`) ? 'z' : lv(a) }
      }),
  },
  // 3 to 8 decoder: the chosen output is LOW.
  ic_74hc138: {
    inputs: ['A', 'B', 'C', 'G2A', 'G2B', 'G1'],
    outputs: HC138_OUTPUTS,
    idleHigh: ['G2A', 'G2B'],
    step: (_state, io) => {
      const chosen = word(io, ['A', 'B', 'C'])
      const off = [!io.high('G1'), io.high('G2A'), io.high('G2B')].some(Boolean)
      return bits(off ? 0xff : 0xff & ~(1 << chosen), HC138_OUTPUTS)
    },
  },
  // Four switches between A and B.
  ic_74hc157: {
    inputs: ['S', '1A', '1B', '2A', '2B', '3B', '3A', '4B', '4A', 'E'],
    outputs: ['1Y', '2Y', '3Y', '4Y'],
    idleHigh: ['E'],
    step: (_state, io) => {
      const off = io.high('E')
      const useB = io.high('S')
      return each([1, 2, 3, 4], (n) => {
        const a = io.high(`${n}A`)
        const b = io.high(`${n}B`)
        return { [`${n}Y`]: lv(!off && (useB ? b : a)) }
      })
    },
  },
  // 4-bit counter with load; the clear works at once.
  ic_74hc161: {
    inputs: ['CLR', 'CLK', 'A', 'B', 'C', 'D', 'ENP', 'LOAD', 'ENT'],
    outputs: ['QA', 'QB', 'QC', 'QD', 'RCO'],
    idleHigh: ['CLR', 'LOAD'],
    step: (state, io) => {
      const clock = io.rise('CLK')
      const load = !io.high('LOAD')
      const data = word(io, ['A', 'B', 'C', 'D'])
      const ent = io.high('ENT')
      const count = io.high('ENP') && ent
      let n = state.n ?? 0
      if (!io.high('CLR')) n = 0
      else if (clock) n = load ? data : count ? (n + 1) & 15 : n
      state.n = n
      return { ...bits(n, ['QA', 'QB', 'QC', 'QD']), RCO: lv(n === 15 && ent) }
    },
  },
  // Eight inputs into one wire. Bit 7 of the register is stage H.
  ic_74hc165: {
    inputs: ['PL', 'CLK', 'E', 'F', 'G', 'H', 'SER', 'A', 'B', 'C', 'D', 'INH'],
    outputs: ['QH', 'QHN'],
    idleHigh: ['PL'],
    step: (state, io) => {
      const load = !io.high('PL')
      const data = word(io, HC165_INPUTS)
      const ser = io.high('SER')
      // CLK and INH are two inputs of one OR gate inside the chip.
      const clock = io.high('CLK') || io.high('INH')
      const rose = clock && state.clock === 0
      state.clock = Number(clock)
      let r = state.r ?? 0
      if (load) r = data
      else if (rose) r = ((r << 1) | Number(ser)) & 0xff
      state.r = r
      const qh = (r & 0x80) !== 0
      return { QH: lv(qh), QHN: lv(!qh) }
    },
  },
  // Adds two 4-bit numbers.
  ic_74hc283: {
    inputs: ['B2', 'A2', 'A1', 'B1', 'C0', 'B4', 'A4', 'A3', 'B3'],
    outputs: ['S1', 'S2', 'S3', 'S4', 'C4'],
    step: (_state, io) =>
      bits(
        word(io, ['A1', 'A2', 'A3', 'A4']) +
          word(io, ['B1', 'B2', 'B3', 'B4']) +
          Number(io.high('C0')),
        ['S1', 'S2', 'S3', 'S4', 'C4'],
      ),
  },
  // Compares two 4-bit numbers; when they are equal the inputs from the chip before it decide.
  ic_74hc85: {
    inputs: ['B3', 'ILT', 'IEQ', 'IGT', 'B0', 'A0', 'B1', 'A1', 'A2', 'B2', 'A3'],
    outputs: ['OGT', 'OEQ', 'OLT'],
    idleHigh: ['IEQ'],
    step: (_state, io) => {
      const a = word(io, ['A0', 'A1', 'A2', 'A3'])
      const b = word(io, ['B0', 'B1', 'B2', 'B3'])
      const [gt, eq, lt] = [io.high('IGT'), io.high('IEQ'), io.high('ILT')]
      if (a !== b) return { OGT: lv(a > b), OEQ: 'lo', OLT: lv(a < b) }
      if (eq) return { OGT: 'lo', OEQ: 'hi', OLT: 'lo' }
      return { OGT: lv(!lt), OEQ: 'lo', OLT: lv(!gt) }
    },
  },
  // Counts to ten, one output at a time. CO is HIGH for the first five.
  ic_74hc4017: {
    inputs: ['CE', 'CLK', 'RST'],
    outputs: [...HC4017_OUTPUTS, 'CO'],
    step: (state, io) => {
      const clock = io.high('CLK') && !io.high('CE')
      const rose = clock && state.clock === 0
      state.clock = Number(clock)
      let n = state.n ?? 0
      if (io.high('RST')) n = 0
      else if (rose) n = (n + 1) % 10
      state.n = n
      return { ...bits(1 << n, HC4017_OUTPUTS), CO: lv(n < 5) }
    },
  },
  // A 4-bit number to the segments of a common cathode digit.
  ic_74hc4511: {
    inputs: ['B', 'C', 'LT', 'BL', 'LE', 'D', 'A'],
    outputs: SEGMENTS,
    idleHigh: ['LT', 'BL'],
    step: (state, io) => {
      const digit = word(io, ['A', 'B', 'C', 'D'])
      if (!io.high('LE')) state.digit = digit
      if (!io.high('LT')) return bits(0x7f, SEGMENTS)
      if (!io.high('BL')) return bits(0, SEGMENTS)
      return bits(DIGITS_4511[state.digit ?? 0] ?? 0, SEGMENTS)
    },
  },
  // Two comparators: the output pulls the line down or lets go of it.
  ic_lm393: {
    inputs: ['1INN', '1INP', '2INP', '2INN'],
    outputs: ['1OUT', '2OUT'],
    optional: ['1INN', '1INP', '2INP', '2INN'],
    shared: ['1OUT', '2OUT'],
    supply: [2, 36],
    currentA: 0.02,
    step: (_state, io) =>
      each([1, 2], (n) => {
        const plus = io.volts(`${n}INP`)
        const minus = io.volts(`${n}INN`)
        return { [`${n}OUT`]: plus !== null && minus !== null && plus < minus ? 'lo' : 'z' }
      }),
  },
  // The timer. `RcTimer` in logicIc.ts works out the capacitor's voltage; this is the rest.
  ic_ne555: {
    inputs: ['TRIG', 'RST', 'CTRL', 'THR'],
    outputs: ['OUT', 'DIS'],
    idleHigh: ['RST'],
    optional: ['RST', 'CTRL'],
    shared: ['DIS'],
    supply: [4.5, 16],
    currentA: 0.2,
    highDropV: 1.2,
    step: (state) => ({ OUT: lv(state.q === 1), DIS: state.q === 1 ? 'z' : 'lo' }),
  },
}
