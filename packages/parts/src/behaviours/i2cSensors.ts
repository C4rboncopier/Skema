import type {
  I2cSlaveBehaviour,
  PartBehaviourInputs,
  PartBehaviourModule,

} from '../sdk'
import { DEFAULT_ENVIRONMENT_SAMPLE } from '../sdk'
import { sliderValue } from './analogSensors'
import { clamp, isSupplied, pinDrive } from './electrical'
import { parseI2cAddress } from './oled'
import { RegisterDevice, s16, toBody } from './registerDevice'

/*
 * Sensors that answer reads on the I2C bus with the registers of the real chips, so the usual
 * libraries (Adafruit BME280 / BMP280 / MPU6050 / TCS34725, BH1750) work unchanged.
 */

type Pins = PartBehaviourInputs['pins']

/** The bus side of a sensor: silent while it has no power. */
function busOf(
  device: Pick<RegisterDevice, 'write' | 'read'>,
  isOn: () => boolean,
  address: number,
  addressesFor?: I2cSlaveBehaviour['addressesFor'],
): I2cSlaveBehaviour {
  return {
    addresses: [address],
    ...(addressesFor ? { addressesFor } : {}),
    write: (_address, data, timeNs) => {
      if (isOn()) device.write(data, timeNs)
    },
    read: (_address, timeNs) => (isOn() ? device.read(timeNs) : 0xff),
  }
}

const isPulledUp = (pins: Pins, id: string) => (pinDrive(pins[id])?.voltage ?? 0) >= 2

const round = (value: number, digits: number) => Number(value.toFixed(digits))

// --------------------------------------------------------------------------- BME280, BMP280

const BOSCH_RESET = 0xe0
const BOSCH_CTRL_HUM = 0xf2
const BOSCH_CTRL_MEAS = 0xf4
/** What a channel reads before its first measurement, or while it is switched off. */
const SKIPPED_20 = 0x80000
const SKIPPED_16 = 0x8000

/**
 * Trimming values of the simulated chip. Only the straight-line terms are used, so the raw values
 * below are the inverse of the compensation formulas in the datasheet.
 */
const TRIM = { T1: 27_504, T2: 26_435, P1: 36_477, H2: 100 } as const

export class BoschAirSensor extends RegisterDevice {
  protected override readonly pointerMask = 0xff
  env = DEFAULT_ENVIRONMENT_SAMPLE
  #ctrlHum = 0
  #ctrlMeas = 0
  #config = 0
  #raw = { pressure: SKIPPED_20, temperature: SKIPPED_20, humidity: SKIPPED_16 }

  constructor(readonly hasHumidity: boolean) {
    super()
  }

  override reset(): void {
    super.reset()
    this.#ctrlHum = 0
    this.#ctrlMeas = 0
    this.#config = 0
    this.#raw = { pressure: SKIPPED_20, temperature: SKIPPED_20, humidity: SKIPPED_16 }
  }

  #measure(): void {
    const { temperatureC, pressureHpa, humidityPct } = this.env
    const tFine = clamp(temperatureC, -40, 85) * 5120
    const pa = clamp(pressureHpa, 300, 1100) * 100
    this.#raw = {
      temperature:
        this.#ctrlMeas >> 5 === 0
          ? SKIPPED_20
          : Math.round((tFine / TRIM.T2 + TRIM.T1 / 1024) * 16_384),
      pressure:
        ((this.#ctrlMeas >> 2) & 7) === 0
          ? SKIPPED_20
          : Math.round(1_048_576 - (pa * TRIM.P1) / 6250),
      humidity:
        (this.#ctrlHum & 7) === 0
          ? SKIPPED_16
          : Math.round((clamp(humidityPct, 0, 99.9) * 65_536) / TRIM.H2),
    }
  }

  protected store(reg: number, data: Uint8Array): void {
    // Several registers in one write come as value, address, value, ...
    let at = reg
    for (let i = 0; i < data.length; i += 2) {
      const value = data[i]!
      if (at === BOSCH_RESET && value === 0xb6) {
        this.reset()
        return
      }
      if (at === BOSCH_CTRL_HUM) this.#ctrlHum = value
      if (at === 0xf5) this.#config = value
      if (at === BOSCH_CTRL_MEAS) {
        this.#ctrlMeas = value
        // Forced mode measures once and goes back to sleep.
        if ((value & 3) !== 0) this.#measure()
        if ((value & 3) !== 3) this.#ctrlMeas &= ~3
      }
      at = data[i + 1] ?? at
    }
  }

  protected fetch(reg: number): number {
    if (reg === 0xd0) return this.hasHumidity ? 0x60 : 0x58
    if (reg === BOSCH_CTRL_HUM) return this.#ctrlHum
    if (reg === BOSCH_CTRL_MEAS) return this.#ctrlMeas
    if (reg === 0xf5) return this.#config
    if (reg >= 0xf7 && reg <= 0xfe) {
      if (reg === 0xf7 && (this.#ctrlMeas & 3) === 3) this.#measure()
      const { pressure: p, temperature: t, humidity: h } = this.#raw
      const bytes = [p >> 12, p >> 4, (p & 15) << 4, t >> 12, t >> 4, (t & 15) << 4, h >> 8, h]
      return reg >= 0xfd && !this.hasHumidity ? 0 : bytes[reg - 0xf7]!
    }
    const word = { 0x88: TRIM.T1, 0x8a: TRIM.T2, 0x8e: TRIM.P1, 0xe1: TRIM.H2 }
    for (const [at, value] of Object.entries(word)) {
      if (reg === Number(at)) return value & 0xff
      if (reg === Number(at) + 1) return value >> 8
    }
    return 0
  }
}

export const airSensorBehaviour: PartBehaviourModule = {
  partIds: ['bme280', 'bmp280'],
  fidelity: 'behavioural',
  create(ctx) {
    const device = new BoschAirSensor(ctx.partId === 'bme280')
    let on = false
    return {
      i2c: busOf(device, () => on, parseI2cAddress(ctx.properties.i2c_address, 0x76)),
      step({ pins, environment }) {
        on = isSupplied(pins.VCC, pins.GND, 2.5)
        device.env = environment
        if (!on) device.reset()
        return {
          visual: {
            kind: 'sensor',
            readings: on
              ? {
                  powered: true,
                  temperatureC: round(environment.temperatureC, 1),
                  pressureHpa: round(environment.pressureHpa, 1),
                  ...(device.hasHumidity ? { humidityPct: round(environment.humidityPct, 1) } : {}),
                }
              : { powered: false },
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

// --------------------------------------------------------------------------- MPU6050

type Vec = readonly [number, number, number]

/** Turn the chip by its tilt sliders: `pitch` lifts the x end, `roll` the y end (degrees). */
export function tiltedAccel(flat: Vec, pitchDeg: number, rollDeg: number): Vec {
  const p = (pitchDeg * Math.PI) / 180
  const r = (rollDeg * Math.PI) / 180
  const x = flat[0] * Math.cos(p) - flat[2] * Math.sin(p)
  const z = flat[0] * Math.sin(p) + flat[2] * Math.cos(p)
  return [x, flat[1] * Math.cos(r) + z * Math.sin(r), -flat[1] * Math.sin(r) + z * Math.cos(r)]
}

export class Mpu6050 extends RegisterDevice {
  readonly #regs = new Uint8Array(128)
  accelG: Vec = [0, 0, 1]
  gyroDps: Vec = [0, 0, 0]
  temperatureC = 22
  moving = false

  constructor() {
    super()
    this.reset()
  }

  override reset(): void {
    super.reset()
    this.#regs.fill(0)
    this.#regs[0x6b] = 0x40 // asleep
    this.#regs[0x75] = 0x68 // WHO_AM_I
  }

  /** The INT pin: HIGH for the interrupts that are switched on. */
  get interrupt(): boolean {
    return (this.#status() & this.#regs[0x38]!) !== 0
  }

  #status(): number {
    if (this.#regs[0x6b]! & 0x40) return 0
    return this.moving ? 0x41 : 0x01
  }

  protected store(reg: number, data: Uint8Array): void {
    data.forEach((value, i) => {
      const at = (reg + i) & 0x7f
      if (at === 0x6b && value & 0x80) this.reset()
      else if (at !== 0x75 && !(at >= 0x3a && at <= 0x60)) this.#regs[at] = value
    })
  }

  protected fetch(reg: number): number {
    if (reg === 0x3a) return this.#status()
    if (reg < 0x3b || reg > 0x48) return this.#regs[reg & 0x7f]!
    if (this.#regs[0x6b]! & 0x40) return 0
    const accelLsb = 16_384 >> ((this.#regs[0x1c]! >> 3) & 3)
    const gyroLsb = 131 / (1 << ((this.#regs[0x1b]! >> 3) & 3))
    const words = [
      ...this.accelG.map((g) => g * accelLsb),
      (this.temperatureC - 36.53) * 340,
      ...this.gyroDps.map((dps) => dps * gyroLsb),
    ]
    const word = s16(words[(reg - 0x3b) >> 1]!)
    return (reg - 0x3b) & 1 ? word & 0xff : word >> 8
  }
}

/** The tilt follows its slider this fast, so the gyroscope sees the turn. */
const TILT_DPS = 180

export const mpu6050Behaviour: PartBehaviourModule = {
  partIds: ['mpu6050'],
  fidelity: 'behavioural',
  create(ctx) {
    const device = new Mpu6050()
    const up = toBody(ctx.rotation, [0, 1, 0])
    const flat: Vec = [up[0], -up[2], up[1]]
    const address = parseI2cAddress(ctx.properties.i2c_address, 0x68)
    let on = false
    let pitch = 0
    let roll = 0
    const approach = (from: number, to: number, maxStep: number) =>
      from + clamp(to - from, -maxStep, maxStep)
    return {
      i2c: busOf(
        device,
        () => on,
        address,
        (pins) => [isPulledUp(pins, 'AD0') ? 0x69 : address],
      ),
      step({ pins, controls, environment, timeNs, dtNs }) {
        on = isSupplied(pins.VCC, pins.GND, 2.5)
        if (!on) {
          device.reset()
          return { visual: { kind: 'sensor', readings: { powered: false } } }
        }
        const dtS = Number(dtNs) / 1e9
        const nextPitch = approach(pitch, sliderValue(controls, 'pitch', 0), TILT_DPS * dtS)
        const nextRoll = approach(roll, sliderValue(controls, 'roll', 0), TILT_DPS * dtS)
        const spin = sliderValue(controls, 'spin', 0)
        device.gyroDps =
          dtS > 0 ? [(nextRoll - roll) / dtS, (nextPitch - pitch) / dtS, spin] : [0, 0, spin]
        pitch = nextPitch
        roll = nextRoll
        device.moving = controls?.shake === true
        const accel = tiltedAccel(flat, pitch, roll)
        const shake = device.moving ? Math.sin((Number(timeNs) / 1e9) * 2 * Math.PI * 7) : 0
        device.accelG = [accel[0] + 1.2 * shake, accel[1] - 0.8 * shake, accel[2] + shake]
        device.temperatureC = environment.temperatureC
        return {
          pinDrives: { INT: { mode: device.interrupt ? 'output_high' : 'output_low' } },
          visual: {
            kind: 'sensor',
            lamps: { power: 1 },
            readings: {
              powered: true,
              accelX: round(device.accelG[0], 2),
              accelY: round(device.accelG[1], 2),
              accelZ: round(device.accelG[2], 2),
              turnDps: spin,
            },
          },
        }
      },
      reset() {
        on = false
        pitch = 0
        roll = 0
        device.reset()
      },
    }
  },
}

// --------------------------------------------------------------------------- BH1750

/** BH1750: one-byte commands instead of registers, two bytes back. */
export class Bh1750 {
  lux = 0
  #on = false
  #mode = 0
  #mtreg = 69
  #value = 0
  #second = false

  write(data: Uint8Array): void {
    this.#second = false
    for (const command of data) {
      if (command === 0x00) this.#on = false
      else if (command === 0x01) this.#on = true
      else if (command === 0x07 && this.#on) this.#value = 0
      else if (command >> 5 === 0b010) this.#mtreg = ((command & 7) << 5) | (this.#mtreg & 0x1f)
      else if (command >> 5 === 0b011) this.#mtreg = (this.#mtreg & 0xe0) | (command & 0x1f)
      else if ([0x10, 0x11, 0x13, 0x20, 0x21, 0x23].includes(command)) {
        this.#on = true
        this.#mode = command
        this.#measure()
      }
    }
  }

  #measure(): void {
    const fine = (this.#mode & 0x0f) === 1 ? 2 : 1
    const step = (this.#mode & 0x0f) === 3 ? 4 : 1
    const raw = this.lux * 1.2 * (this.#mtreg / 69) * fine
    this.#value = clamp(Math.floor(raw / step) * step, 0, 0xffff)
  }

  read(): number {
    if (!this.#second && this.#on && this.#mode & 0x10) this.#measure()
    this.#second = !this.#second
    return this.#second ? this.#value >> 8 : this.#value & 0xff
  }

  reset(): void {
    this.#on = false
    this.#mode = 0
    this.#mtreg = 69
    this.#value = 0
    this.#second = false
  }
}

export const bh1750Behaviour: PartBehaviourModule = {
  partIds: ['bh1750'],
  fidelity: 'behavioural',
  create(ctx) {
    const device = new Bh1750()
    const address = parseI2cAddress(ctx.properties.i2c_address, 0x23)
    let on = false
    return {
      i2c: busOf(
        device,
        () => on,
        address,
        (pins) => [isPulledUp(pins, 'ADDR') ? 0x5c : address],
      ),
      step({ pins, environment }) {
        on = isSupplied(pins.VCC, pins.GND, 2.5)
        if (!on) device.reset()
        device.lux = Math.max(0, environment.lightLux)
        return {
          visual: {
            kind: 'sensor',
            readings: on
              ? { powered: true, lightLux: Math.round(device.lux) }
              : { powered: false },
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

// --------------------------------------------------------------------------- TCS34725

/** Light of the board's own white LED on an object in front of it, as lux. */
const TCS_LED_LUX = 600
const TCS_GAIN = [1, 4, 16, 60] as const

export class Tcs34725 extends RegisterDevice {
  protected override readonly pointerMask = 0x1f
  readonly #regs = new Uint8Array(32)
  color = { red: 200, green: 200, blue: 200 }
  lux = 0

  constructor() {
    super()
    this.reset()
  }

  override reset(): void {
    super.reset()
    this.#regs.fill(0)
    this.#regs[0x01] = 0xff // ATIME: one cycle
    this.#regs[0x03] = 0xff // WTIME
    this.#regs[0x12] = 0x44 // ID
  }

  protected store(reg: number, data: Uint8Array): void {
    data.forEach((value, i) => {
      if (reg + i <= 0x0f) this.#regs[reg + i] = value
    })
  }

  /** Counts of the clear, red, green and blue channels. */
  counts(): number[] {
    const cycles = 256 - this.#regs[0x01]!
    const k = 0.13 * this.lux * cycles * TCS_GAIN[this.#regs[0x0f]! & 3]!
    const { red, green, blue } = this.color
    const max = Math.min(65_535, cycles * 1024)
    return [(red + green + blue) / 3, red / 3, green / 3, blue / 3].map((part) =>
      Math.min(max, Math.round((k * part) / 255)),
    )
  }

  protected fetch(reg: number): number {
    const running = (this.#regs[0]! & 3) === 3
    if (reg === 0x13) return running ? 1 : 0
    if (reg >= 0x14 && reg <= 0x1b) {
      const count = running ? this.counts()[(reg - 0x14) >> 1]! : 0
      return reg & 1 ? count >> 8 : count & 0xff
    }
    return this.#regs[reg & 0x1f]!
  }
}

export const colorSensorBehaviour: PartBehaviourModule = {
  partIds: ['tcs34725'],
  fidelity: 'behavioural',
  create(ctx) {
    const device = new Tcs34725()
    let on = false
    return {
      i2c: busOf(device, () => on, parseI2cAddress(ctx.properties.i2c_address, 0x29)),
      step({ pins, controls, environment }) {
        on = isSupplied(pins.VCC, pins.GND, 2.7)
        if (!on) {
          device.reset()
          return { visual: { kind: 'sensor', readings: { powered: false } } }
        }
        // The board's LED is on unless its pin is pulled to ground.
        const lamp = (pinDrive(pins.LED)?.voltage ?? 3.3) >= 1
        device.lux = Math.max(0, environment.lightLux) * 0.3 + (lamp ? TCS_LED_LUX : 0)
        const of = (id: 'red' | 'green' | 'blue') => clamp(sliderValue(controls, id, 200), 0, 255)
        device.color = { red: of('red'), green: of('green'), blue: of('blue') }
        return {
          visual: {
            kind: 'sensor',
            lamps: { flash: lamp ? 1 : 0 },
            readings: { powered: true, ...device.color },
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

export const I2C_SENSOR_BEHAVIOURS: readonly PartBehaviourModule[] = [
  airSensorBehaviour,
  mpu6050Behaviour,
  bh1750Behaviour,
  colorSensorBehaviour,
]
