import type {
  I2cSlaveBehaviour,
  PartBehaviourModule,
  PartBehaviourOutputs,
  PinDriveOutput,
  SimVec3,
} from '../sdk'
import { sliderValue } from './analogSensors'
import { clamp, isSupplied, pinDrive, readNumber } from './electrical'
import { rotate } from './irObstacle'
import { parseI2cAddress } from './oled'
import { RegisterDevice, s16, toBody } from './registerDevice'

/* Sensors for robots and machines: bend, force, angle, heading, heat, distance, end stops, time. */

const round = (value: number, digits: number) => Number(value.toFixed(digits))
const OFF: PartBehaviourOutputs = { visual: { kind: 'sensor', readings: { powered: false } } }

function i2cOf(
  device: Pick<RegisterDevice, 'write' | 'read'>,
  isOn: () => boolean,
  address: number,
): I2cSlaveBehaviour {
  return {
    addresses: [address],
    write: (_address, data, timeNs) => {
      if (isOn()) device.write(data, timeNs)
    },
    read: (_address, timeNs) => (isOn() ? device.read(timeNs) : 0xff),
  }
}

// --------------------------------------------------------------------------- bend and force

const BEND_PIECES = 6

export const flexSensorBehaviour: PartBehaviourModule = {
  partIds: ['flex_sensor'],
  fidelity: 'behavioural',
  create(ctx) {
    const flat = readNumber(ctx.properties, 'flat_ohm', 25_000)
    const bent = readNumber(ctx.properties, 'bent_ohm', 100_000)
    return {
      step({ controls }) {
        const bendDeg = clamp(sliderValue(controls, 'bend', 0), 0, 90)
        const resistanceOhm = Math.round(flat + ((bent - flat) * bendDeg) / 90)
        const piece: SimVec3 = [bendDeg / BEND_PIECES, 0, 0]
        return {
          resistors: [{ pinA: '1', pinB: '2', resistanceOhm }],
          visual: {
            kind: 'sensor',
            turns: Object.fromEntries(
              Array.from({ length: BEND_PIECES }, (_, i) => [`anim_bend${i + 1}`, piece]),
            ),
            readings: { bendDeg, resistanceOhm },
          },
        }
      },
      reset() {},
    }
  },
}

/** Force the pad needs before it conducts, in newtons. */
const FSR_START_N = 0.1

export const forceSensorBehaviour: PartBehaviourModule = {
  partIds: ['fsr402'],
  fidelity: 'behavioural',
  create: () => ({
    step({ controls }) {
      const forceN = Math.max(0, sliderValue(controls, 'force', 0))
      const pressed = forceN >= FSR_START_N
      const resistanceOhm = Math.round(6000 / forceN ** 0.78)
      return {
        resistors: pressed ? [{ pinA: '1', pinB: '2', resistanceOhm }] : [],
        visual: {
          kind: 'sensor',
          readings: { forceN, ...(pressed ? { resistanceOhm } : {}) },
        },
      }
    },
    reset() {},
  }),
}

// --------------------------------------------------------------------------- AS5600

/** Magnetic angle sensor: 4096 steps a turn, counted from its zero position. */
export class As5600 extends RegisterDevice {
  protected override readonly pointerMask = 0xff
  readonly #regs = new Uint8Array(16)
  /** 0 to 4095, before the zero position. */
  raw = 0

  override reset(): void {
    super.reset()
    this.#regs.fill(0)
  }

  /** The angle after the zero position and the end position. */
  get angle(): number {
    const word = (at: number) => ((this.#regs[at]! << 8) | this.#regs[at + 1]!) & 0xfff
    const from = word(1)
    const at = (this.raw - from) & 0xfff
    const span = (word(3) - from) & 0xfff
    if (word(3) === 0 || span === 0) return at
    return Math.min(4095, Math.round((at * 4096) / span))
  }

  protected store(reg: number, data: Uint8Array): void {
    data.forEach((value, i) => {
      if (reg + i >= 1 && reg + i <= 8) this.#regs[reg + i] = value
    })
  }

  protected fetch(reg: number): number {
    const words: Readonly<Record<number, number>> = {
      0x0c: this.raw,
      0x0e: this.angle,
      0x1b: 2048,
    }
    if (reg <= 8) return this.#regs[reg]!
    if (reg === 0x0b) return 0x20 // there is a magnet
    if (reg === 0x1a) return 128
    if (reg in words) return words[reg]! >> 8
    if (reg - 1 in words) return words[reg - 1]! & 0xff
    return 0
  }
}

export const as5600Behaviour: PartBehaviourModule = {
  partIds: ['as5600'],
  fidelity: 'behavioural',
  create(ctx) {
    const device = new As5600()
    let on = false
    return {
      i2c: i2cOf(device, () => on, parseI2cAddress(ctx.properties.i2c_address, 0x36)),
      step({ pins, controls }) {
        on = isSupplied(pins.VCC, pins.GND, 3)
        const angleDeg = sliderValue(controls, 'angle', 0)
        const turns = { anim_magnet: [0, -angleDeg, 0] as const }
        if (!on) {
          device.reset()
          return { visual: { kind: 'sensor', turns, readings: { powered: false } } }
        }
        const steps = Math.round((angleDeg / 360) * 4096)
        const reversed = (pinDrive(pins.DIR)?.voltage ?? 0) >= 2
        device.raw = (reversed ? -steps : steps) & 0xfff
        const supply = pinDrive(pins.VCC)!.voltage
        return {
          analogVoltages: { OUT: (supply * device.angle) / 4096 },
          visual: {
            kind: 'sensor',
            turns,
            readings: { powered: true, angleDeg: round((device.angle * 360) / 4096, 1) },
          },
        }
      },
      reset() {
        on = false
        device.reset()
      },
    }
  },
}

// --------------------------------------------------------------------------- QMC5883L

/** The earth's field in gauss: to the north, and down. */
const EARTH_NORTH = 0.25
const EARTH_DOWN = 0.4

export class Qmc5883l extends RegisterDevice {
  protected override readonly pointerMask = 0xff
  readonly #regs = new Uint8Array(14)
  gauss: SimVec3 = [0, 0, 0]
  temperatureC = 22
  #data = [0, 0, 0]
  #ready = false

  override reset(): void {
    super.reset()
    this.#regs.fill(0)
    this.#regs[0x0d] = 0xff // chip id
    this.#data = [0, 0, 0]
    this.#ready = false
  }

  get running(): boolean {
    return (this.#regs[9]! & 3) === 1
  }

  /** The chip measures up to 200 times a second. */
  measure(): void {
    if (!this.running) return
    const perGauss = (this.#regs[9]! >> 4) & 1 ? 3000 : 12_000
    this.#data = this.gauss.map((g) => s16(g * perGauss))
    this.#ready = true
  }

  protected store(reg: number, data: Uint8Array): void {
    data.forEach((value, i) => {
      const at = reg + i
      if (at === 0x0a && value & 0x80) this.reset()
      else if (at >= 9 && at <= 11) this.#regs[at] = value
    })
    this.measure()
  }

  protected fetch(reg: number): number {
    if (reg < 6) {
      this.#ready = false
      const word = this.#data[reg >> 1]!
      return reg & 1 ? word >> 8 : word & 0xff
    }
    if (reg === 6) return this.#ready ? 1 : 0
    if (reg === 7 || reg === 8) {
      const word = s16((this.temperatureC - 20) * 100)
      return reg === 8 ? word >> 8 : word & 0xff
    }
    return this.#regs[reg] ?? 0
  }
}

export const compassBehaviour: PartBehaviourModule = {
  partIds: ['qmc5883l'],
  fidelity: 'behavioural',
  create(ctx) {
    const device = new Qmc5883l()
    device.reset()
    // North is away from the viewer (-z); the chip's x is to the right, its y away, its z up.
    const field = toBody(ctx.rotation, [0, -EARTH_DOWN, -EARTH_NORTH])
    const flat: SimVec3 = [field[0], -field[2], field[1]]
    let on = false
    return {
      i2c: i2cOf(device, () => on, parseI2cAddress(ctx.properties.i2c_address, 0x0d)),
      step({ pins, controls, environment }) {
        on = isSupplied(pins.VCC, pins.GND, 2.7)
        if (!on) {
          device.reset()
          return OFF
        }
        const turned = (sliderValue(controls, 'heading', 0) * Math.PI) / 180
        const [x, y, z] = flat
        device.gauss = [
          x * Math.cos(turned) - y * Math.sin(turned),
          x * Math.sin(turned) + y * Math.cos(turned),
          z,
        ]
        device.temperatureC = environment.temperatureC
        device.measure()
        const [gx, gy] = device.gauss
        const headingDeg = ((Math.atan2(-gx, gy) * 180) / Math.PI + 360) % 360
        return {
          pinDrives: { DRDY: { mode: device.running ? 'output_high' : 'output_low' } },
          visual: {
            kind: 'sensor',
            readings: { powered: true, headingDeg: Math.round(headingDeg) % 360 },
          },
        }
      },
      reset() {
        on = false
        device.reset()
      },
    }
  },
}

// --------------------------------------------------------------------------- MLX90614

/** The checksum of SMBus: CRC-8 with the polynomial x^8 + x^2 + x + 1. */
function crc8(bytes: readonly number[]): number {
  let crc = 0
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff
  }
  return crc
}

/** Infrared thermometer: words with a checksum instead of a row of registers. */
export class Mlx90614 {
  objectC = 22
  airC = 22
  #command = 0
  #at = 0

  constructor(readonly address: number) {}

  reset(): void {
    this.#command = 0
    this.#at = 0
  }

  write(data: Uint8Array): void {
    this.#command = data[0] ?? 0
    this.#at = 0
  }

  #word(): number {
    const kelvin = (c: number) => Math.round((c + 273.15) / 0.02)
    if (this.#command === 0x06) return kelvin(this.airC)
    if (this.#command === 0x07 || this.#command === 0x08) return kelvin(this.objectC)
    if (this.#command === 0x24) return 0xffff // emissivity 1.0
    if (this.#command === 0x2e) return this.address
    return 0
  }

  read(): number {
    const word = this.#word()
    const [lo, hi] = [word & 0xff, word >> 8]
    const frame = [this.address << 1, this.#command, (this.address << 1) | 1, lo, hi]
    return [lo, hi, crc8(frame)][this.#at++] ?? 0xff
  }
}

export const infraredThermometerBehaviour: PartBehaviourModule = {
  partIds: ['mlx90614'],
  fidelity: 'behavioural',
  create(ctx) {
    const address = parseI2cAddress(ctx.properties.i2c_address, 0x5a)
    const device = new Mlx90614(address)
    let on = false
    return {
      i2c: i2cOf(device, () => on, address),
      step({ pins, controls, environment }) {
        on = isSupplied(pins.VCC, pins.GND, 2.6)
        if (!on) {
          device.reset()
          return OFF
        }
        device.airC = clamp(environment.temperatureC, -40, 125)
        device.objectC = clamp(environment.temperatureC + sliderValue(controls, 'hotter', 0), -70, 380)
        return {
          visual: {
            kind: 'sensor',
            readings: {
              powered: true,
              objectC: round(device.objectC, 1),
              temperatureC: round(device.airC, 1),
            },
          },
        }
      },
      reset() {
        on = false
        device.reset()
      },
    }
  },
}

// --------------------------------------------------------------------------- GP2Y0A21

/** Where the lenses are (metres), a little in front of the case. */
const SHARP_LENS: SimVec3 = [0.008, 0.012, 0]
const SHARP_LOOK_M = 1.5
/** Voltage while it sees nothing. */
const SHARP_FAR_V = 0.2

/** The curve of the datasheet: 2.4 V at 10 cm, 0.4 V at 80 cm, and down again below 7 cm. */
export function sharpVoltage(distanceCm: number): number {
  if (distanceCm < 7) return 3.1 * (0.3 + (0.7 * distanceCm) / 7)
  return clamp((27.86 / distanceCm) ** (1 / 1.15), SHARP_FAR_V, 3.1)
}

export const sharpDistanceBehaviour: PartBehaviourModule = {
  partIds: ['ir_distance_gp2y0a21'],
  fidelity: 'behavioural',
  create(ctx) {
    const lens = rotate(ctx.rotation, SHARP_LENS)
    const [x, y, z] = ctx.position
    const origin: SimVec3 = [x + lens[0], y + lens[1], z + lens[2]]
    const direction = rotate(ctx.rotation, [1, 0, 0])
    return {
      step({ pins, controls, world, timeNs }) {
        if (!isSupplied(pins.VCC, pins.GND, 4.5)) return OFF
        const hand = sliderValue(controls, 'distance', 0)
        const hit = world.raycast(origin, direction, SHARP_LOOK_M, timeNs)
        const seen = [hand > 0 ? hand : null, hit ? hit.distanceM * 100 : null].filter(
          (cm) => cm !== null,
        )
        const distanceCm = seen.length > 0 ? Math.min(...seen) : null
        const volts = distanceCm === null ? SHARP_FAR_V : sharpVoltage(distanceCm)
        return {
          analogVoltages: { VO: volts },
          visual: {
            kind: 'sensor',
            readings: {
              powered: true,
              ...(distanceCm === null ? {} : { distanceCm: round(distanceCm, 1) }),
              outputVoltage: round(volts, 2),
            },
          },
        }
      },
      reset() {},
    }
  },
}

// --------------------------------------------------------------------------- RCWL-0516

export const radarBehaviour: PartBehaviourModule = {
  partIds: ['radar_rcwl0516'],
  fidelity: 'behavioural',
  create(ctx) {
    const holdNs = BigInt(Math.round(readNumber(ctx.properties, 'delay_s', 2) * 1e9))
    const rangeM = Math.max(0.1, readNumber(ctx.properties, 'range_m', 5))
    let untilNs: bigint | null = null
    return {
      step({ pins, controls, world, timeNs }) {
        if (!isSupplied(pins.VIN, pins.GND, 4)) {
          untilNs = null
          return OFF
        }
        const moving =
          controls?.wave === true ||
          world.senseMotion(ctx.position, ctx.forward, 360, rangeM, timeNs).detected
        if (moving) untilNs = timeNs + holdNs
        const motion = untilNs !== null && timeNs <= untilNs
        return {
          pinDrives: {
            '3V3': { mode: 'output_high', voltage: 3.3 },
            OUT: motion ? { mode: 'output_high', voltage: 3.3 } : { mode: 'output_low' },
          },
          visual: { kind: 'sensor', readings: { powered: true, motion } },
        }
      },
      reset() {
        untilNs = null
      },
    }
  },
}

// --------------------------------------------------------------------------- end stops, soil

/** An end stop board: `reached` is the state of its control, `highWhen` the level that says so. */
function endStop(
  partId: string,
  control: string,
  highWhenReached: boolean,
  turn: Readonly<Record<string, SimVec3>>,
): PartBehaviourModule {
  return {
    partIds: [partId],
    fidelity: 'behavioural',
    create: () => ({
      step({ pins, controls }) {
        const reached = controls?.[control] === true
        const powered = isSupplied(pins.VCC, pins.GND, 3)
        const turns = reached ? turn : {}
        if (!powered) return { visual: { kind: 'sensor', turns, readings: { powered, reached } } }
        const out: PinDriveOutput =
          reached === highWhenReached
            ? { mode: 'output_high', voltage: pinDrive(pins.VCC)!.voltage }
            : { mode: 'output_low' }
        return {
          pinDrives: { OUT: out },
          visual: {
            kind: 'sensor',
            lamps: { do: reached ? 1 : 0 },
            turns,
            readings: { powered, reached },
          },
        }
      },
      reset() {},
    }),
  }
}

export const opticalEndStopBehaviour = endStop('endstop_optical', 'blocked', true, {
  anim_vane: [-70, 0, 0],
})
export const mechanicalEndStopBehaviour = endStop('endstop_mechanical', 'lever', false, {
  anim_lever: [0, 0, 9],
})

export const capacitiveSoilBehaviour: PartBehaviourModule = {
  partIds: ['soil_capacitive'],
  fidelity: 'behavioural',
  create(ctx) {
    const dryV = readNumber(ctx.properties, 'dry_v', 2.8)
    const wetV = readNumber(ctx.properties, 'wet_v', 1.2)
    return {
      step({ pins, environment }) {
        if (!isSupplied(pins.VCC, pins.GND, 3)) return OFF
        const moisture = clamp(environment.soilMoisture, 0, 1)
        const volts = dryV + (wetV - dryV) * moisture
        return {
          analogVoltages: { AOUT: volts },
          visual: {
            kind: 'sensor',
            readings: {
              powered: true,
              soilMoisturePct: Math.round(moisture * 100),
              outputVoltage: round(volts, 2),
            },
          },
        }
      },
      reset() {},
    }
  },
}

// --------------------------------------------------------------------------- switches

export const emergencyStopBehaviour: PartBehaviourModule = {
  partIds: ['button_estop'],
  fidelity: 'behavioural',
  create: () => ({
    step({ controls }) {
      const pressed = controls?.stop === true
      const [pinA, pinB] = pressed ? ['NO_1', 'NO_2'] : ['NC_1', 'NC_2']
      return {
        bridges: [{ pinA: pinA!, pinB: pinB!, resistanceOhm: 0.05 }],
        visual: { kind: 'sensor', readings: { pressed } },
      }
    },
    reset() {},
  }),
}

const ROCKER_DEG = 18

export const rockerSwitchBehaviour: PartBehaviourModule = {
  partIds: ['switch_rocker'],
  fidelity: 'behavioural',
  create: () => ({
    step({ controls }) {
      const on = controls?.on === true
      return {
        visual: {
          kind: 'sensor',
          turns: { anim_rocker: [0, 0, on ? ROCKER_DEG : 0] },
          readings: { on },
        },
      }
    },
    reset() {},
  }),
}

// --------------------------------------------------------------------------- DS3231

const SECOND_NS = 1_000_000_000n
const bcd = (n: number) => (Math.floor(n / 10) << 4) | (n % 10)
const fromBcd = (b: number) => (b >> 4) * 10 + (b & 15)

const CONTROL = 0x0e
const STATUS = 0x0f
const SQUARE_HZ = [1, 1024, 4096, 8192] as const

/** Real-time clock: a calendar that runs on simulated time, two alarms and a thermometer. */
export class Ds3231 extends RegisterDevice {
  protected override readonly pointerMask = 0xff
  readonly #regs = new Uint8Array(0x13)
  /** Seconds since 1970 at `#setNs`. */
  #setSeconds = 0
  #setNs = 0n
  /** Day of the week minus the day number, as the sketch set it. */
  #weekday = 0
  #twelveHours = false
  #checkedSecond = 0
  temperatureC = 25

  constructor(readonly startSeconds: number) {
    super()
    this.reset()
  }

  override reset(): void {
    super.reset()
    this.#regs.fill(0)
    this.#regs[CONTROL] = 0x1c
    this.#regs[STATUS] = 0x08
    this.#setSeconds = this.startSeconds
    this.#setNs = 0n
    this.#checkedSecond = this.startSeconds
    // 1 = Sunday; 1970 began on a Thursday.
    this.#weekday = 4
    this.#twelveHours = false
  }

  #seconds(timeNs: bigint): number {
    return this.#setSeconds + Number((timeNs - this.#setNs) / SECOND_NS)
  }

  /** The date and time as the first seven registers hold them. */
  #clock(seconds: number): number[] {
    const date = new Date(seconds * 1000)
    const hour = date.getUTCHours()
    const weekday = ((Math.floor(seconds / 86_400) + this.#weekday) % 7) + 1
    return [
      bcd(date.getUTCSeconds()),
      bcd(date.getUTCMinutes()),
      this.#twelveHours ? 0x40 | (hour >= 12 ? 0x20 : 0) | bcd(hour % 12 || 12) : bcd(hour),
      weekday,
      bcd(date.getUTCDate()),
      bcd(date.getUTCMonth() + 1),
      bcd(date.getUTCFullYear() % 100),
    ]
  }

  #set(clock: readonly number[], timeNs: bigint): void {
    const [s, m, h, weekday, day, month, year] = clock as [
      ...[number, number, number, number, number, number, number],
    ]
    this.#twelveHours = (h & 0x40) !== 0
    const hour = this.#twelveHours
      ? (fromBcd(h & 0x1f) % 12) + (h & 0x20 ? 12 : 0)
      : fromBcd(h & 0x3f)
    this.#setSeconds =
      Date.UTC(
        2000 + fromBcd(year),
        fromBcd(month & 0x1f) - 1,
        ...([fromBcd(day & 0x3f), hour, fromBcd(m & 0x7f), fromBcd(s & 0x7f)] as const),
      ) / 1000
    this.#setNs = timeNs
    this.#checkedSecond = this.#setSeconds
    const dayNumber = Math.floor(this.#setSeconds / 86_400)
    this.#weekday = (((((weekday & 7) - 1 - dayNumber) % 7) + 7) % 7) | 0
  }

  protected store(reg: number, data: Uint8Array, timeNs: bigint): void {
    const clock = this.#clock(this.#seconds(timeNs))
    let changed = false
    data.forEach((value, i) => {
      const at = reg + i
      if (at < 7) {
        clock[at] = value
        changed = true
      } else if (at === STATUS) {
        // The alarm flags and the "has stopped" flag can only be cleared.
        const flags = this.#regs[STATUS]! & value & 0x83
        this.#regs[STATUS] = flags | (value & 0x08)
      } else if (at < 0x11) this.#regs[at] = value
    })
    if (changed) this.#set(clock, timeNs)
  }

  protected fetch(reg: number, timeNs: bigint): number {
    if (reg < 7) return this.#clock(this.#seconds(timeNs))[reg]!
    const quarters = Math.round(this.temperatureC * 4)
    if (reg === 0x11) return (quarters >> 2) & 0xff
    if (reg === 0x12) return (quarters & 3) << 6
    return this.#regs[reg] ?? 0
  }

  /** Whether the alarm in these registers is due; the top bit of each one means "any". */
  #due(clock: readonly number[], first: number, count: number): boolean {
    const alarm = Array.from(this.#regs.subarray(first, first + count))
    const at = count === 4 ? [clock[0]!, clock[1]!, clock[2]!] : [clock[1]!, clock[2]!]
    const day = alarm.at(-1)!
    const today = day & 0x40 ? clock[3]! : clock[4]!
    const dayDue = (day & 0x80) !== 0 || (day & 0x3f) === today
    return dayDue && at.every((value, i) => alarm[i]! & 0x80 || (alarm[i]! & 0x7f) === value)
  }

  /** Sets the flags of alarms that came due since the last time. */
  tick(timeNs: bigint): void {
    const now = this.#seconds(timeNs)
    for (let s = this.#checkedSecond + 1; s <= now; s++) {
      const clock = this.#clock(s)
      if (this.#due(clock, 7, 4)) this.#regs[STATUS]! |= 1
      if (clock[0] === 0 && this.#due(clock, 0x0b, 3)) this.#regs[STATUS]! |= 2
    }
    this.#checkedSecond = Math.max(this.#checkedSecond, now)
  }

  /** The SQW pin only pulls down: for an alarm, or as a square wave. */
  sqw(timeNs: bigint): PinDriveOutput {
    const control = this.#regs[CONTROL]!
    const low: PinDriveOutput = { mode: 'output_low' }
    if (control & 4) return this.#regs[STATUS]! & control & 3 ? low : { mode: 'input' }
    const hz = SQUARE_HZ[(control >> 3) & 3]!
    if (hz > 1) return { ...low, pwmDuty: 0.5, frequencyHz: hz }
    return (timeNs - this.#setNs) % SECOND_NS < SECOND_NS / 2n ? low : { mode: 'input' }
  }

  /** `2027-01-01 12:00:00` */
  text(timeNs: bigint): string {
    return new Date(this.#seconds(timeNs) * 1000).toISOString().slice(0, 19).replace('T', ' ')
  }
}

/** Seconds since 1970 of a date like `2027-01-01 12:00:00`, or of the first day of 2027. */
export function clockStart(text: unknown): number {
  const ms = Date.parse(`${String(text).trim().replace(' ', 'T')}Z`)
  const year = new Date(ms).getUTCFullYear()
  return (year >= 2000 && year < 2100 ? ms : Date.UTC(2027, 0, 1, 12)) / 1000
}

export const realTimeClockBehaviour: PartBehaviourModule = {
  partIds: ['rtc_ds3231'],
  fidelity: 'behavioural',
  create(ctx) {
    const device = new Ds3231(clockStart(ctx.properties.start_time))
    let on = false
    return {
      i2c: i2cOf(device, () => on, parseI2cAddress(ctx.properties.i2c_address, 0x68)),
      step({ pins, environment, timeNs }) {
        on = isSupplied(pins.VCC, pins.GND, 2.3)
        device.temperatureC = environment.temperatureC
        // Its battery keeps the clock going without a supply.
        device.tick(timeNs)
        return {
          pinDrives: { SQW: device.sqw(timeNs) },
          visual: { kind: 'sensor', readings: { powered: on, clock: device.text(timeNs) } },
        }
      },
      reset() {
        on = false
        device.reset()
      },
    }
  },
}

export const ROBOT_SENSOR_BEHAVIOURS: readonly PartBehaviourModule[] = [
  flexSensorBehaviour,
  forceSensorBehaviour,
  as5600Behaviour,
  compassBehaviour,
  infraredThermometerBehaviour,
  sharpDistanceBehaviour,
  radarBehaviour,
  opticalEndStopBehaviour,
  mechanicalEndStopBehaviour,
  capacitiveSoilBehaviour,
  emergencyStopBehaviour,
  rockerSwitchBehaviour,
  realTimeClockBehaviour,
]
