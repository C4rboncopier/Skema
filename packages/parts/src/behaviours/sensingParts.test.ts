import { describe, expect, it } from 'vitest'
import type { PinElectricalState, WorldObstacleHit } from '../sdk'
import { bench, high, low, pwm } from './testBench'

/* The sensors, inputs and displays of 0.5.0. */

const open: PinElectricalState = { level: 'floating', digital: null, voltage: null }
type Bench = ReturnType<typeof bench>

/** Reads `n` bytes from a register, as a sketch does. */
function readBytes(b: Bench, address: number, reg: number, n: number, timeNs = 0n): number[] {
  const bus = b.part.i2c!
  bus.write(address, Uint8Array.of(reg), timeNs)
  return Array.from({ length: n }, () => bus.read(address, timeNs))
}
const signed = (lo: number, hi: number) => ((((hi << 8) | lo) << 16) >> 16)

describe('strips whose resistance changes', () => {
  it('the flex sensor goes from 25 k flat to 100 k at 90 degrees', () => {
    const f = bench('flex_sensor')
    const ohm = (bend: number) => f.step({ controls: { bend } }).resistors![0]!.resistanceOhm
    expect(ohm(0)).toBe(25_000)
    expect(ohm(90)).toBe(100_000)
    expect(f.step({ controls: { bend: 60 } }).turns.anim_bend6).toEqual([10, 0, 0])
  })
  it('the force sensor is open without force and about 1 k at 10 N', () => {
    const f = bench('fsr402')
    expect(f.step().resistors ?? []).toEqual([])
    const ohm = (force: number) => f.step({ controls: { force } }).resistors![0]!.resistanceOhm
    expect(ohm(1)).toBeGreaterThan(5000)
    expect(ohm(10)).toBeGreaterThan(800)
    expect(ohm(10)).toBeLessThan(1300)
  })
})

describe('sensors on the I2C bus', () => {
  it('AS5600 gives the angle in 4096 steps, from its zero point, and on OUT', () => {
    const b = bench('as5600')
    const at = (angle: number, pins = {}) => b.step({ controls: { angle }, pins })
    expect(at(90).analogVoltages!.OUT).toBeCloseTo(1.25, 2)
    const word = (reg: number) => {
      const [hi, lo] = readBytes(b, 0x36, reg, 2)
      return (hi! << 8) | lo!
    }
    expect(word(0x0c)).toBe(1024)
    expect(readBytes(b, 0x36, 0x0b, 1)[0]! & 0x20).toBe(0x20)
    b.part.i2c!.write(0x36, Uint8Array.of(0x01, 0x02, 0x00), 0n) // zero at 512
    expect(word(0x0e)).toBe(512)
    expect(word(0x0c)).toBe(1024)
    at(90, { DIR: high() })
    expect(word(0x0c)).toBe(3072)
    expect(at(90).turns.anim_magnet).toEqual([0, -90, 0])
  })

  it('QMC5883L points north and turns with its slider', () => {
    const b = bench('qmc5883l')
    b.part.i2c!.write(0x0d, Uint8Array.of(0x09, 0x1d), 0n)
    const heading = (deg: number) => {
      b.step({ controls: { heading: deg } })
      b.part.i2c!.write(0x0d, Uint8Array.of(0x09, 0x1d), 0n)
      const v = readBytes(b, 0x0d, 0x00, 6)
      const x = signed(v[0]!, v[1]!)
      const y = signed(v[2]!, v[3]!)
      return (((Math.atan2(-x, y) * 180) / Math.PI + 360) % 360)
    }
    b.step()
    expect(heading(0) % 360).toBeCloseTo(0, 0)
    expect(heading(90)).toBeCloseTo(90, 0)
    expect(heading(225)).toBeCloseTo(225, 0)
    b.step()
    expect(readBytes(b, 0x0d, 0x06, 1)[0]! & 1).toBe(1)
  })

  it('MLX90614 reads the object and the air, with the checksum of the real chip', () => {
    const b = bench('mlx90614')
    b.step({ controls: { hotter: 75 }, env: { temperatureC: 25 } })
    const kelvin = (reg: number) => {
      const [lo, hi] = readBytes(b, 0x5a, reg, 3)
      return ((hi! << 8) | lo!) * 0.02
    }
    expect(kelvin(0x07) - 273.15).toBeCloseTo(100, 1)
    expect(kelvin(0x06) - 273.15).toBeCloseTo(25, 1)
    b.step({ env: { temperatureC: 30 } })
    expect(kelvin(0x07) - 273.15).toBeCloseTo(30, 1)
    const [lo, hi, pec] = readBytes(b, 0x5a, 0x07, 3)
    let crc = 0
    for (const byte of [0xb4, 0x07, 0xb5, lo!, hi!]) {
      crc ^= byte
      for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff
    }
    expect(pec).toBe(crc)
  })

  describe('DS3231', () => {
    const second = 1_000_000_000n
    it('starts at its set time and counts on', () => {
      const b = bench('rtc_ds3231', { start_time: '2027-12-31 23:59:58' })
      b.step()
      expect(readBytes(b, 0x68, 0, 7)).toEqual([0x58, 0x59, 0x23, 6, 0x31, 0x12, 0x27])
      expect(readBytes(b, 0x68, 0, 7, 3n * second)).toEqual([0x01, 0x00, 0x00, 7, 0x01, 0x01, 0x28])
    })
    it('can be set, also to 12 hours', () => {
      const b = bench('rtc_ds3231')
      b.step()
      const bus = b.part.i2c!
      bus.write(0x68, Uint8Array.of(0, 0x30, 0x15, 0x08, 3, 0x20, 0x05, 0x26), 0n)
      expect(readBytes(b, 0x68, 0, 7, second)).toEqual([0x31, 0x15, 0x08, 3, 0x20, 0x05, 0x26])
      bus.write(0x68, Uint8Array.of(2, 0x40 | 0x20 | 0x11), 0n) // 11 PM
      expect(readBytes(b, 0x68, 2, 1)[0]).toBe(0x71)
    })
    it('measures its own temperature in quarters', () => {
      const b = bench('rtc_ds3231')
      b.step({ env: { temperatureC: 21.5 } })
      expect(readBytes(b, 0x68, 0x11, 2)).toEqual([21, 0x80])
    })
    it('pulls SQW low at the alarm until the flag is cleared', () => {
      const b = bench('rtc_ds3231', { start_time: '2027-01-01 12:00:00' })
      const bus = b.part.i2c!
      b.step()
      bus.write(0x68, Uint8Array.of(0x07, 0x02, 0x80, 0x80, 0x80), 0n) // at second 2
      bus.write(0x68, Uint8Array.of(0x0e, 0x05), 0n)
      const sqw = () => b.step({ dtMs: 100 }).pinDrives!.SQW!.mode
      for (let i = 0; i < 19; i++) expect(sqw()).toBe('input')
      sqw()
      expect(sqw()).toBe('output_low')
      expect(readBytes(b, 0x68, 0x0f, 1)[0]! & 1).toBe(1)
      bus.write(0x68, Uint8Array.of(0x0f, 0), 0n)
      expect(sqw()).toBe('input')
    })
    it('gives a square wave of 1 Hz', () => {
      const b = bench('rtc_ds3231')
      b.step()
      b.part.i2c!.write(0x68, Uint8Array.of(0x0e, 0), 0n)
      const seen = Array.from({ length: 21 }, () => b.step({ dtMs: 100 }).pinDrives!.SQW!.mode)
      const falls = seen.filter((m, i) => m === 'output_low' && seen[i - 1] === 'input')
      expect(falls).toHaveLength(2)
    })
  })
})

describe('MAX6675', () => {
  it('gives sixteen bits: a zero, the temperature in quarters, then the status', () => {
    const b = bench('max6675')
    const read = () => {
      const chain = b.part.shiftChain!
      let value = Number(chain.begin!())
      for (let i = 0; i < 15; i++) value = (value << 1) | Number(chain.shift(false))
      chain.load()
      return value
    }
    for (let i = 0; i < 300; i++) b.step({ controls: { hotter: 178.5 } })
    expect(read()).toBe(802 << 3)
    // The next value takes 0.22 s.
    b.step({ controls: { hotter: 78 } })
    expect(read()).toBe(802 << 3)
    for (let i = 0; i < 230; i++) b.step({ controls: { hotter: 78 } })
    expect(read()).toBe(400 << 3)
  })
})

describe('distance, movement and end stops', () => {
  const wall = (distanceM: number) => ({
    raycast: (_o: unknown, _d: unknown, maxM: number): WorldObstacleHit | null =>
      distanceM <= maxM ? { distanceM, point: [0, 0, 0], targetId: 'w', targetKind: 'wall' } : null,
  })
  it('GP2Y0A21 follows the curve of its datasheet', () => {
    const s = bench('ir_distance_gp2y0a21')
    const at = (m: number) => s.step({ world: wall(m) }).analogVoltages!.VO!
    expect(at(0.1)).toBeCloseTo(2.4, 1)
    expect(at(0.2)).toBeCloseTo(1.3, 1)
    expect(at(0.8)).toBeCloseTo(0.4, 1)
    expect(at(0.03)).toBeLessThan(at(0.07))
    expect(at(5)).toBeLessThan(0.35)
    expect(s.step({ world: wall(0.8), controls: { distance: 20 } }).analogVoltages!.VO).toBeCloseTo(1.3, 1)
  })

  it('the radar holds OUT for two seconds after a movement', () => {
    const s = bench('radar_rcwl0516')
    const pins = { VIN: high() }
    const walk = { senseMotion: () => ({ detected: true, nearestDistanceM: 2, targetSpeedMps: 1 }) }
    const mode = (x = {}) => s.step({ pins, dtMs: 100, ...x }).pinDrives!.OUT!.mode
    expect(mode()).toBe('output_low')
    expect(mode({ world: walk })).toBe('output_high')
    for (let i = 0; i < 19; i++) expect(mode()).toBe('output_high')
    mode()
    expect(mode()).toBe('output_low')
    expect(mode({ controls: { wave: true } })).toBe('output_high')
  })

  it('the end stops answer: optical HIGH when blocked, mechanical LOW when pressed', () => {
    const out = (id: string, controls = {}) => bench(id).step({ controls })
    expect(out('endstop_optical').pinDrives!.OUT!.mode).toBe('output_low')
    expect(out('endstop_optical', { blocked: true }).pinDrives!.OUT!.mode).toBe('output_high')
    expect(out('endstop_mechanical').pinDrives!.OUT!.mode).toBe('output_high')
    expect(out('endstop_mechanical', { lever: true })).toMatchObject({
      pinDrives: { OUT: { mode: 'output_low' } },
      lamps: { do: 1 },
    })
  })

  it('the capacitive soil sensor gives less volts in wet soil', () => {
    const s = bench('soil_capacitive')
    const at = (soilMoisture: number) => s.step({ env: { soilMoisture } }).analogVoltages!.AOUT
    expect(at(0)).toBeCloseTo(2.8)
    expect(at(1)).toBeCloseTo(1.2)
  })
})

describe('switches', () => {
  it('the emergency stop opens one contact and closes the other', () => {
    const at = (stop: boolean) => bench('button_estop').step({ controls: { stop } }).bridges
    expect(at(false)).toMatchObject([{ pinA: 'NC_1', pinB: 'NC_2' }])
    expect(at(true)).toMatchObject([{ pinA: 'NO_1', pinB: 'NO_2' }])
  })
  it('the rocker tilts over when it is on', () => {
    expect(bench('switch_rocker').step({ controls: { on: true } }).turns.anim_rocker).toEqual([0, 0, 18])
    expect(bench('switch_rocker').step().turns.anim_rocker).toEqual([0, 0, 0])
  })
})

describe('displays', () => {
  it('eight digits: digit 0 of the chip is on the right', () => {
    const b = bench('seg7_8digit_max7219')
    b.step()
    const send = (register: number, value: number) => {
      const chain = b.part.shiftChain!
      for (let i = 15; i >= 0; i--) chain.shift(((((register << 8) | value) >> i) & 1) === 1)
      chain.load()
    }
    send(0x0c, 1)
    send(0x0b, 7)
    send(0x0a, 15)
    send(0x09, 0x01) // digit 0 as a number, the others as segments
    send(0x01, 0x80 | 7)
    send(0x08, 0x40) // segment a of the digit on the left
    const v = b.step().visual
    expect(v?.kind).toBe('seg7')
    if (v?.kind !== 'seg7') return
    expect([...v.segments]).toEqual([0x01, 0, 0, 0, 0, 0, 0, 0x87])
    expect(v.on).toBe(true)
    expect(v.brightness).toBeGreaterThan(0.9)
  })

  it('the RGB module mixes its colours through its own resistors', () => {
    const v = (pins: Record<string, PinElectricalState>) => bench('rgb_led_module').step({ pins }).visual
    expect(v({ R: high(), G: low, B: open })).toEqual({ kind: 'rgb', r: 1, g: 0, b: 0 })
    const half = v({ R: low, G: pwm(0.5), B: high() })
    expect(half).toMatchObject({ r: 0 })
    if (half?.kind === 'rgb') expect(half.g).toBeCloseTo(half.b / 2, 2)
  })
})
