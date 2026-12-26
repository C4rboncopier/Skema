import type { PartBehaviourModule, PinElectricalState, ScheduledPinPulse } from '../sdk'
import { sliderValue } from './analogSensors'
import { clamp, isSupplied, pinDrive, readNumber } from './electrical'

/* Chips that a sketch clocks bit by bit. */

// --------------------------------------------------------------------------- HX711

const HX711_ZERO = 84_200
const HX711_POWER_DOWN_NS = 60_000n

/** Load cell amplifier: DT goes LOW when a value is ready, then 24 clocks bring it out. */
export const loadCellBehaviour: PartBehaviourModule = {
  partIds: ['loadcell_hx711'],
  fidelity: 'behavioural',
  create(ctx) {
    const perGram = readNumber(ctx.properties, 'counts_per_gram', 420)
    const hz = Math.max(1, readNumber(ctx.properties, 'sample_hz', 10))
    const periodNs = BigInt(Math.round(1e9 / hz))
    let nextNs = periodNs
    let ready = false
    let clocks = 0
    let gain = 1
    let value = 0
    let line = true
    let highSinceNs: bigint | null = null
    let on = false
    const reset = () => {
      nextNs = periodNs
      ready = false
      clocks = 0
      gain = 1
      line = true
      highSinceNs = null
    }
    return {
      step({ pins, pinEdges, controls, rng, timeNs, dtNs }) {
        const pulses: ScheduledPinPulse[] = []
        const grams = clamp(sliderValue(controls, 'weight', 0), 0, 5000)
        if (dtNs > 0n || !pinEdges) {
          const supplied = isSupplied(pins.VCC, pins.GND, 2.6)
          if (supplied && !on) {
            reset()
            nextNs = timeNs + periodNs
          }
          on = supplied
          if (highSinceNs !== null && timeNs - highSinceNs > HX711_POWER_DOWN_NS) {
            ready = false
            clocks = 0
            gain = 1
            nextNs = timeNs + periodNs
          } else if (on && clocks === 0 && timeNs >= nextNs) {
            const noise = rng.next() * 40 - 20
            const raw = Math.round((HX711_ZERO + grams * perGram + noise) * gain)
            value = clamp(raw, -0x800000, 0x7fffff) & 0xffffff
            ready = true
            nextNs = timeNs + periodNs
          }
          if (clocks === 0) line = !ready
        }
        for (const edge of pinEdges ?? []) {
          if (edge.pinId !== 'SCK' || !on) continue
          if (!edge.level) {
            highSinceNs = null
            continue
          }
          if (highSinceNs !== null) continue
          highSinceNs = edge.timeNs
          if (!ready) continue
          clocks++
          line = clocks > 24 || ((value >> (24 - clocks)) & 1) === 1
          pulses.push({ pinId: 'DT', atNs: edge.timeNs + 100n, level: line })
          // The clocks after the 24th choose the gain of the next value: 25 = 128, 27 = 64.
          if (clocks >= 25) gain = clocks === 27 ? 0.5 : 1
        }
        if (clocks >= 25 && highSinceNs === null && dtNs > 0n) {
          ready = false
          clocks = 0
          line = true
        }
        return {
          ...(pulses.length > 0 ? { pulses } : {}),
          ...(on ? { pinDrives: { DT: { mode: line ? 'output_high' : 'output_low' } } } : {}),
          visual: { kind: 'sensor', readings: on ? { powered: on, grams } : { powered: on } },
        }
      },
      reset() {
        reset()
        on = false
      },
    }
  },
}

// --------------------------------------------------------------------------- MCP3008

/** Voltage on an input: a sensor's or a divider's, else what drives the net. */
function voltsOn(pin: PinElectricalState | undefined): number {
  return pin?.analogVoltage ?? pin?.voltage ?? 0
}

/** Ten bits of `vref`; a hair more, so that exactly half of it reads 512. */
function code(volts: number, vref: number): number {
  return vref > 0 ? clamp(Math.floor((volts * 1024) / vref + 0.02), 0, 1023) : 0
}

export const mcp3008Behaviour: PartBehaviourModule = {
  partIds: ['ic_mcp3008'],
  fidelity: 'behavioural',
  create() {
    let on = false
    let vref = 0
    let volts: number[] = new Array<number>(8).fill(0)
    let bits: boolean[] = []
    let started = false
    let result = 0
    const convert = () => {
      const [single, d2, d1, d0] = bits
      const channel = (Number(d2) << 2) | (Number(d1) << 1) | Number(d0)
      const v = single ? volts[channel]! : volts[channel]! - volts[channel ^ 1]!
      result = code(v, vref)
    }
    const restart = () => {
      bits = []
      started = false
    }
    return {
      shiftChain: {
        pins: { cs: 'CS', clk: 'CLK', din: 'DIN', dout: 'DOUT' },
        shift(bit) {
          if (!on) return false
          if (!started) {
            started = bit
            return false
          }
          bits.push(bit)
          if (bits.length === 4) convert()
          // One clock to sample, a zero, then the ten bits.
          const at = bits.length - 6
          return at >= 0 && at < 10 && ((result >> (9 - at)) & 1) === 1
        },
        load: restart,
      },
      step({ pins }) {
        on = isSupplied(pins.VCC, pins.GND, 2.7)
        vref = pinDrive(pins.VREF)?.voltage ?? 0
        volts = volts.map((_, i) => clamp(voltsOn(pins[`CH${i}`]), 0, vref))
        const readings: Record<string, number | boolean> = { powered: on }
        if (on) {
          volts.forEach((v, i) => {
            readings[`ch${i}`] = code(v, vref)
          })
        }
        return { visual: { kind: 'sensor', readings } }
      },
      reset() {
        on = false
        restart()
      },
    }
  },
}

// --------------------------------------------------------------------------- MAX7219

/** Segments (dp a b c d e f g) of the characters 0 to 9, -, E, H, L, P and blank. */
const CODE_B = [
  ...[0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b],
  ...[0x01, 0x4f, 0x37, 0x0e, 0x67, 0x00],
] as const

export class Max7219 {
  readonly digits = new Uint8Array(8)
  decode = 0
  intensity = 0
  scanLimit = 7
  running = false
  test = false
  #shift = 0

  reset(): void {
    this.digits.fill(0)
    this.decode = 0
    this.intensity = 0
    this.scanLimit = 0
    this.running = false
    this.test = false
    this.#shift = 0
  }

  /** The bit that comes out is the one that went in 16 clocks before. */
  shift(bit: boolean): boolean {
    this.#shift = ((this.#shift << 1) | Number(bit)) & 0xffff
    return this.#shift >> 15 === 1
  }

  load(): void {
    const register = (this.#shift >> 8) & 0x0f
    const value = this.#shift & 0xff
    if (register >= 1 && register <= 8) this.digits[register - 1] = value
    else if (register === 0x9) this.decode = value
    else if (register === 0xa) this.intensity = value & 0x0f
    else if (register === 0xb) this.scanLimit = value & 7
    else if (register === 0xc) this.running = (value & 1) === 1
    else if (register === 0xf) this.test = (value & 1) === 1
  }

  /** What digit (or row) `n` shows, as dp a b c d e f g. */
  line(n: number): number {
    if (this.test) return 0xff
    if (!this.running || n > this.scanLimit) return 0
    const value = this.digits[n]!
    return (this.decode >> n) & 1 ? (value & 0x80) | CODE_B[value & 0x0f]! : value
  }

  get brightness(): number {
    return this.test ? 1 : (2 * this.intensity + 1) / 32
  }

  /** The 64 dots, row by row from the top left. */
  dots(): Uint8Array {
    const lit = new Uint8Array(64)
    for (let row = 0; row < 8; row++) {
      const line = this.line(row)
      for (let col = 0; col < 8; col++) lit[row * 8 + col] = (line >> (7 - col)) & 1
    }
    return lit
  }
}

export const ledMatrixBehaviour: PartBehaviourModule = {
  partIds: ['max7219_8x8'],
  fidelity: 'behavioural',
  create() {
    const chip = new Max7219()
    chip.reset()
    let on = false
    return {
      shiftChain: {
        pins: { cs: 'CS', clk: 'CLK', din: 'DIN', dout: 'DOUT' },
        shift: (bit) => on && chip.shift(bit),
        load: () => {
          if (on) chip.load()
        },
      },
      step({ pins }) {
        on = isSupplied(pins.VCC, pins.GND, 4)
        if (!on) chip.reset()
        const lit = chip.dots()
        return {
          visual: {
            kind: 'sensor',
            dots: { cols: 8, rows: 8, lit, brightness: chip.brightness },
            readings: { powered: on, lit: lit.reduce((sum, v) => sum + v, 0) },
          },
        }
      },
      reset() {
        on = false
        chip.reset()
      },
    }
  },
}

/** Eight digits on a MAX7219: its digit 0 is the one on the right. */
export const eightDigitBehaviour: PartBehaviourModule = {
  partIds: ['seg7_8digit_max7219'],
  fidelity: 'behavioural',
  create() {
    const chip = new Max7219()
    chip.reset()
    let on = false
    return {
      shiftChain: {
        pins: { cs: 'CS', clk: 'CLK', din: 'DIN', dout: 'DOUT' },
        shift: (bit) => on && chip.shift(bit),
        load: () => {
          if (on) chip.load()
        },
      },
      step({ pins }) {
        on = isSupplied(pins.VCC, pins.GND, 4)
        if (!on) chip.reset()
        // The chip has segment a in bit 6 and g in bit 0; the display counts from a.
        const segments = Uint8Array.from({ length: 8 }, (_, i) => {
          const line = chip.line(7 - i)
          let mask = line & 0x80
          for (let k = 0; k < 7; k++) mask |= ((line >> (6 - k)) & 1) << k
          return mask
        })
        return {
          visual: {
            kind: 'seg7',
            segments,
            colon: false,
            brightness: chip.brightness,
            on: on && (chip.running || chip.test),
          },
        }
      },
      reset() {
        on = false
        chip.reset()
      },
    }
  },
}

// --------------------------------------------------------------------------- MAX6675

const MAX6675_CONVERT_NS = 220_000_000n

/** Thermocouple amplifier: sixteen bits, a zero, twelve of quarter degrees, then three zeros. */
export const thermocoupleBehaviour: PartBehaviourModule = {
  partIds: ['max6675'],
  fidelity: 'behavioural',
  create() {
    let on = false
    let quarters = 0
    let word = 0
    let readyNs: bigint | null = null
    return {
      shiftChain: {
        pins: { cs: 'CS', clk: 'SCK', dout: 'SO' },
        begin() {
          word = on ? quarters << 3 : 0
          return word >> 15 === 1
        },
        shift() {
          word = (word << 1) & 0xffff
          return word >> 15 === 1
        },
        // Reading stops a measurement; it starts again when chip select goes HIGH.
        load() {
          readyNs = null
        },
      },
      step({ pins, controls, environment, timeNs }) {
        const supplied = isSupplied(pins.VCC, pins.GND, 3)
        if (supplied && !on) readyNs = null
        on = supplied
        const temperatureC = clamp(
          environment.temperatureC + sliderValue(controls, 'hotter', 0),
          0,
          1023.75,
        )
        readyNs ??= timeNs + MAX6675_CONVERT_NS
        if (timeNs >= readyNs) {
          quarters = Math.round(temperatureC * 4)
          readyNs = timeNs + MAX6675_CONVERT_NS
        }
        return {
          visual: {
            kind: 'sensor',
            readings: on ? { powered: on, temperatureC: quarters / 4 } : { powered: on },
          },
        }
      },
      reset() {
        on = false
        quarters = 0
        word = 0
        readyNs = null
      },
    }
  },
}

export const SERIAL_CHIP_BEHAVIOURS: readonly PartBehaviourModule[] = [
  eightDigitBehaviour,
  thermocoupleBehaviour,
  loadCellBehaviour,
  mcp3008Behaviour,
  ledMatrixBehaviour,
]
