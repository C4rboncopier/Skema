import { describe, expect, it } from 'vitest'
import type { PinElectricalState } from '../sdk'
import { bench, high, low, pwm, seen, type Edge } from './testBench'

/* The motors, drivers and relays of 0.5.0. */

type Pins = Record<string, PinElectricalState>
const open: PinElectricalState = { level: 'floating', digital: null, voltage: null }

/** `n` clean pulses inside one step. */
const pulses = (pinId: string, n: number, atUs = 10): Edge[] =>
  Array.from({ length: n }, (_, i) => [
    { pinId, level: true, atUs: atUs + i * 20 },
    { pinId, level: false, atUs: atUs + i * 20 + 5 },
  ]).flat()

/** A driver with a NEMA 17 on its outputs. */
function axis(driverId: string, outputs: string[], pins: Pins, properties = {}) {
  const driver = bench(driverId, properties)
  const motor = bench('stepper_nema17')
  const run = (edges: Edge[] = [], extra: Pins = {}, controls = {}) => {
    const out = driver.step({ pins: { ...pins, ...extra }, edges, controls })
    const [A1, A2, B1, B2] = outputs.map((id) => seen(out.pinDrives?.[id]))
    const m = motor.step({ pins: { A1: A1!, A2: A2!, B1: B1!, B2: B2! } })
    return { driver: out.readings, drives: out.pinDrives ?? {}, motor: m.readings, turns: m.turns }
  }
  run()
  return run
}

const A4988: Pins = {
  VMOT: high(12),
  VDD: high(),
  STEP: low,
  DIR: high(),
  // RESET joined to SLEEP: both on the pull-up of the board.
  ...{ SLEEP: seen({ mode: 'input_pullup' }), RESET: seen({ mode: 'input_pullup' }) },
}
const DRV: Pins = { VMOT: high(12), STEP: low, DIR: high(), SLEEP: high(), RESET: high() }

describe('A4988 and DRV8825 with a NEMA 17', () => {
  it.each([
    ['driver_a4988', A4988],
    ['driver_drv8825', DRV],
  ])('%s: 200 steps are one turn, and DIR turns it back', (id, pins) => {
    const run = axis(id, ['A1', 'A2', 'B1', 'B2'], pins)
    for (let i = 0; i < 199; i++) run(pulses('STEP', 1))
    const full = run(pulses('STEP', 1))
    expect(full.motor).toMatchObject({ holding: true, steps: 200, angleDeg: 360 })
    expect(full.turns.anim_stepper![1]).toBeCloseTo(-360)
    for (let i = 0; i < 50; i++) run(pulses('STEP', 1), { DIR: low })
    expect(run().motor).toMatchObject({ steps: 150, angleDeg: 270 })
  })

  it.each([
    ['driver_a4988', A4988, { MS1: high() }, 2],
    ['driver_a4988', A4988, { MS2: high() }, 4],
    ['driver_a4988', A4988, { MS1: high(), MS2: high() }, 8],
    ['driver_a4988', A4988, { MS1: high(), MS2: high(), MS3: high() }, 16],
    ['driver_drv8825', DRV, { M0: high() }, 2],
    ['driver_drv8825', DRV, { M1: high() }, 4],
    ['driver_drv8825', DRV, { M0: high(), M1: high() }, 8],
    ['driver_drv8825', DRV, { M2: high() }, 16],
    ['driver_drv8825', DRV, { M0: high(), M2: high() }, 32],
  ])('%s: %o steps %o are 1/%i steps', (id, pins, mode, microsteps) => {
    const run = axis(id, ['A1', 'A2', 'B1', 'B2'], { ...pins, ...mode } as Pins)
    for (let i = 0; i < microsteps * 5; i++) run(pulses('STEP', 1))
    const out = run()
    expect(out.driver.microsteps).toBe(microsteps)
    expect(out.motor.angleDeg).toBeCloseTo(9, 0)
  })

  it('takes several steps in one millisecond, each with the direction of its moment', () => {
    const run = axis('driver_a4988', ['A1', 'A2', 'B1', 'B2'], { ...A4988, MS1: high(), MS2: high(), MS3: high() })
    run([...pulses('STEP', 8), { pinId: 'DIR', level: false, atUs: 500 }, ...pulses('STEP', 4, 600)])
    expect(run().driver.steps).toBe(0.25)
  })

  it('counts a pulse that lasts over the end of a slice, with the direction at its start', () => {
    const run = axis('driver_a4988', ['A1', 'A2', 'B1', 'B2'], A4988)
    for (let i = 0; i < 10; i++) {
      run([{ pinId: 'STEP', level: true, atUs: 995 }], { STEP: high() })
      run([{ pinId: 'STEP', level: false, atUs: 3 }])
    }
    expect(run().motor.steps).toBe(10)
    run([...pulses('STEP', 1), { pinId: 'DIR', level: false, atUs: 500 }], { DIR: low })
    expect(run([], { DIR: low }).motor.steps).toBe(11)
  })

  it('steps with a pulse train of a timer', () => {
    const run = axis('driver_a4988', ['A1', 'A2', 'B1', 'B2'], A4988)
    for (let i = 0; i < 1000; i++) run([], { STEP: pwm(0.5, 490) })
    expect(run().motor.steps).toBeGreaterThanOrEqual(489)
    expect(run().motor.steps).toBeLessThanOrEqual(490)
  })

  it('lets go of the motor while ENABLE is HIGH, and does not move', () => {
    const run = axis('driver_a4988', ['A1', 'A2', 'B1', 'B2'], A4988)
    run(pulses('STEP', 1))
    const off = run(pulses('STEP', 1), { ENABLE: high() })
    expect(off.motor).toMatchObject({ holding: false, steps: 1 })
    expect(off.driver.note).toBe('ENABLE is HIGH: the motor is off')
  })

  it('says what is missing', () => {
    const note = (pins: Pins, id = 'driver_a4988') => bench(id).step({ pins }).readings.note
    expect(note({ ...A4988, RESET: open })).toBe('RESET is open: join it to SLEEP')
    expect(note({ ...A4988, SLEEP: low })).toBe('SLEEP is LOW: the driver is off')
    expect(note({ ...A4988, VMOT: high(5) })).toBe('VMOT needs 8 V or more')
    expect(note({ ...A4988, VDD: open })).toBe('VDD needs 3 V to 5.5 V')
    expect(note({ ...DRV, SLEEP: open }, 'driver_drv8825')).toBe('SLEEP and RESET must be HIGH')
    expect(note(A4988)).toBeUndefined()
  })

  it('the A4988 pulls SLEEP up itself, the DRV8825 only with 5 V on FAULT', () => {
    const sleep = (id: string, pins: Pins) => bench(id).step({ pins }).pinDrives!.SLEEP
    expect(sleep('driver_a4988', A4988)).toEqual({ mode: 'input_pullup' })
    expect(sleep('driver_drv8825', DRV)).toBeUndefined()
    expect(sleep('driver_drv8825', { ...DRV, FAULT: high() })).toEqual({ mode: 'input_pullup' })
  })

  it('a motor that gets its steps too fast stands still instead of running wild', () => {
    const run = axis('driver_a4988', ['A1', 'A2', 'B1', 'B2'], A4988)
    for (let i = 0; i < 100; i++) run(pulses('STEP', 3))
    const stuck = run(pulses('STEP', 3))
    expect(stuck.driver.note).toBe('Too fast: the motor cannot follow')
    expect(stuck.motor.holding).toBe(false)
    expect(Math.abs(stuck.motor.steps as number)).toBeLessThanOrEqual(15)
  })

  it('makes up for steps that come close together, both ways', () => {
    const run = axis('driver_a4988', ['A1', 'A2', 'B1', 'B2'], A4988)
    for (let i = 0; i < 50; i++) {
      run(pulses('STEP', 2))
      run(pulses('STEP', 1))
    }
    for (let i = 0; i < 5; i++) run()
    expect(run().motor).toMatchObject({ steps: 150, holding: true })
    for (let i = 0; i < 5; i++) run(pulses('STEP', 2), { DIR: low })
    for (let i = 0; i < 5; i++) run([], { DIR: low })
    expect(run().motor.steps).toBe(140)
  })
})

describe('TB6600', () => {
  const OUT = ['A_P', 'A_N', 'B_P', 'B_N']
  const box = { VCC: high(24), PUL_N: low, DIR_N: low, PUL_P: low, DIR_P: high() }
  it('steps with the pins on plus, or on minus', () => {
    const run = axis('driver_tb6600', OUT, box)
    for (let i = 0; i < 10; i++) run(pulses('PUL_P', 1))
    expect(run().motor.steps).toBe(10)
    const other = axis('driver_tb6600', OUT, {
      ...{ VCC: high(24), PUL_P: high(), DIR_P: high(), PUL_N: high(), DIR_N: low },
    })
    for (let i = 0; i < 10; i++) {
      other([
        { pinId: 'PUL_N', level: false, atUs: 10 },
        { pinId: 'PUL_N', level: true, atUs: 20 },
      ])
    }
    expect(other().motor.steps).toBe(10)
  })

  it('its switches choose the microsteps and the current', () => {
    const step = (controls: Record<string, boolean>) =>
      bench('driver_tb6600').step({ pins: box, controls }).readings
    expect(step({})).toMatchObject({ microsteps: 1, currentA: 1.5 })
    expect(step({ sw1: true, sw2: false, sw3: false })).toMatchObject({ microsteps: 4 })
    expect(step({ sw1: false, sw2: false, sw3: true })).toMatchObject({ microsteps: 16 })
    expect(step({ sw1: false, sw2: false, sw3: false })).toMatchObject({ microsteps: 32 })
    expect(step({ sw1: true, sw2: true, sw3: true }).note).toBe('S1 to S3 are all ON: the driver is off')
    expect(step({ sw4: false, sw5: false, sw6: false })).toMatchObject({ currentA: 3.5 })
  })

  it('is off while ENA gets current or the supply is too low', () => {
    const note = (pins: Pins) => bench('driver_tb6600').step({ pins: { ...box, ...pins } }).readings.note
    expect(note({ ENA_P: high(), ENA_N: low })).toBe('ENA is on: the motor is off')
    expect(note({ VCC: high() })).toBe('VCC needs 9 V or more')
  })
})

describe('CNC shield', () => {
  const pins = { VMOT: high(12), '5V': high(), GND_1: low, D8: low, D2: low, D5: high(), D4: low, D7: low }
  const X = ['X_A1', 'X_A2', 'X_B1', 'X_B2']
  it('moves each axis with its own pins', () => {
    const x = axis('shield_cnc_v3', X, pins)
    for (let i = 0; i < 5; i++) x(pulses('D2', 1))
    expect(x().motor.steps).toBe(5)
    const z = axis('shield_cnc_v3', ['Z_A1', 'Z_A2', 'Z_B1', 'Z_B2'], pins)
    for (let i = 0; i < 5; i++) z(pulses('D4', 1))
    expect(z().motor.steps).toBe(-5)
  })
  it('needs D8 LOW and the motor supply', () => {
    const note = (extra: Pins) => bench('shield_cnc_v3').step({ pins: { ...pins, ...extra } }).readings.note
    expect(note({ D8: open })).toBe('D8 must be LOW to switch the drivers on')
    expect(note({ VMOT: open })).toBe('The blue terminal needs 12 V or more')
    expect(note({})).toBeUndefined()
  })
  it('has one microstep setting', () => {
    const x = axis('shield_cnc_v3', X, pins, { microsteps: 16 })
    for (let i = 0; i < 16; i++) x(pulses('D2', 1))
    expect(x().motor.steps).toBe(1)
  })
})

describe('steppers on other drivers', () => {
  it('a NEMA 17 follows the two bridges of a TB6612 and holds with one coil too', () => {
    const run = axis('driver_tb6612', ['AO1', 'AO2', 'BO1', 'BO2'], {
      ...{ VM: high(12), VCC: high(), STBY: high(), PWMA: high(), PWMB: high() },
    })
    const coils = (a: 0 | 1 | -1, b: 0 | 1 | -1) =>
      run([], {
        AIN1: a > 0 ? high() : low,
        AIN2: a < 0 ? high() : low,
        BIN1: b > 0 ? high() : low,
        BIN2: b < 0 ? high() : low,
      }).motor
    coils(1, 1)
    coils(-1, 1)
    coils(-1, -1)
    coils(1, -1)
    expect(coils(1, 1).steps).toBe(4)
    expect(coils(0, 1).angleDeg).toBeCloseTo(4.5 * 1.8, 1)
  })

  it.each(['stepper_28byj48', 'stepper_28byj_a', 'stepper_28byj_b', 'stepper_28byj_c', 'stepper_28byj_d'])(
    '%s turns with a ULN2003 board',
    (id) => {
      const driver = bench('driver_uln2003_mini')
      const motor = bench(id)
      let steps: unknown
      for (let i = 0; i < 8; i++) {
        const on = i % 4
        const inputs = Object.fromEntries([0, 1, 2, 3].map((k) => [`IN${k + 1}`, k === on ? high() : low]))
        const out = driver.step({ pins: inputs })
        expect(out.lamps).toEqual({ led_a: +(on === 0), led_b: +(on === 1), led_c: +(on === 2), led_d: +(on === 3) })
        const coils = Object.fromEntries(['A', 'B', 'C', 'D'].map((c) => [c, seen(out.pinDrives![`OUT${c}`])]))
        steps = motor.step({ pins: { ...coils, COM: high() } }).readings.steps
      }
      expect(steps).toBe(7)
    },
  )

  it('a 12 V motor does not move on 5 V', () => {
    const at = (volts: number) =>
      bench('stepper_28byj_a', { rated_voltage: 12 }).step({ pins: { COM: high(volts), B: low } }).readings.holding
    expect(at(5)).toBe(false)
    expect(at(12)).toBe(true)
  })

  it('the free channels of the small ULN2003 board work too', () => {
    const out = bench('driver_uln2003_mini').step({ pins: { IN6: high() } })
    expect(out.pinDrives!.O6).toEqual({ mode: 'output_low' })
    expect(out.pinDrives!.O5).toEqual({ mode: 'input' })
  })
})

describe('relays', () => {
  it.each([
    ['relay_2ch', 2],
    ['relay_4ch', 4],
    ['relay_8ch', 8],
  ])('%s switches each of its %i channels with a LOW', (id, n) => {
    for (let k = 1; k <= n; k++) {
      const inputs = Object.fromEntries(Array.from({ length: n }, (_, i) => [`IN${i + 1}`, i + 1 === k ? low : high()]))
      const out = bench(id).step({ pins: inputs })
      expect(out.bridges).toHaveLength(n)
      out.bridges!.forEach((b, i) => {
        expect(b).toMatchObject({ pinA: `COM${i + 1}`, pinB: `${i + 1 === k ? 'NO' : 'NC'}${i + 1}` })
      })
      expect(out.lamps[`status${k}`]).toBe(1)
      expect(Object.values(out.lamps).filter(Boolean)).toHaveLength(2)
    }
  })

  it('a solid state relay joins its outputs', () => {
    const on = bench('relay_ssr').step({ pins: { CH1: low } })
    expect(on.bridges).toMatchObject([{ pinA: 'OUT1', pinB: 'OUT2' }])
    expect(on.lamps).toEqual({ status: 1 })
    expect(bench('relay_ssr').step({ pins: { CH1: high() } }).bridges).toEqual([])
    expect(bench('relay_ssr').step({ pins: { CH1: open } }).bridges).toEqual([])
  })

  it('a bare relay pulls in at 3.75 V either way round and lets go below 0.5 V', () => {
    const r = bench('relay_srd05')
    const at = (a: PinElectricalState, b: PinElectricalState) => r.step({ pins: { COIL1: a, COIL2: b } }).bridges![0]!.pinB
    expect(at(high(3.3), low)).toBe('NC')
    expect(at(low, high())).toBe('NO')
    expect(at(high(2), low)).toBe('NO')
    expect(at(low, low)).toBe('NC')
    expect(at(high(), open)).toBe('NC')
  })
})

describe('servo board, continuous servo, gear motor and magnet', () => {
  const MODE1 = 0x00
  const PRESCALE = 0xfe
  it('PCA9685 gives each channel its own pulse at the set rate', () => {
    const b = bench('driver_pca9685')
    b.step({ pins: { VP: high(5) } })
    const bus = b.part.i2c!
    expect(bus.addresses).toEqual([0x40])
    const write = (...bytes: number[]) => bus.write(0x40, Uint8Array.from(bytes), 0n)
    write(PRESCALE, 121) // 50 Hz
    write(MODE1, 0x20)
    write(0x06 + 4 * 3, 0, 0, 307 & 0xff, 307 >> 8)
    const out = b.step({ pins: { VP: high(5) } })
    const ch = out.pinDrives!.CH3!
    expect(ch.frequencyHz).toBeCloseTo(50, 0)
    expect((ch.pwmDuty! / ch.frequencyHz!) * 1e6).toBeCloseTo(1498, -1)
    expect(out.pinDrives!.CH4).toEqual({ mode: 'output_low' })
    // OE HIGH switches every channel off.
    expect(b.step({ pins: { OE: high() } }).pinDrives!.CH3).toEqual({ mode: 'output_low' })
    const servo = bench('servo_sg90')
    let angle = 0
    for (let i = 0; i < 500; i++) {
      const v = servo.step({ pins: { SIG: seen(ch) } }).visual
      angle = v?.kind === 'servo' ? v.angleDeg : -1
    }
    expect(angle).toBeGreaterThan(80)
    expect(angle).toBeLessThan(100)
  })

  it('a continuous servo stands still at 90 and turns both ways', () => {
    const at = (us: number) => {
      const s = bench('servo_360')
      const sig = pwm(us / 20_000, 50)
      for (let i = 0; i < 999; i++) s.step({ pins: { SIG: sig } })
      return s.step({ pins: { SIG: sig } })
    }
    expect(at(1472).readings.rpm).toBe(0)
    expect(at(1500).readings.rpm).toBe(0)
    expect(at(2400).readings.rpm).toBe(130)
    expect(at(544).readings.rpm).toBe(-130)
    // 130 rpm for a second is about two turns, counterclockwise.
    expect(at(2400).turns.anim_horn![1]).toBeCloseTo(780, -1)
    expect(bench('servo_360').step({ pins: { SIG: open } }).readings.rpm).toBe(0)
  })

  it('a continuous servo reads the pulses of the Servo library', () => {
    const s = bench('servo_360')
    let last = s.step()
    for (let i = 0; i < 100; i++) {
      const edges = i % 20 === 0 ? [{ pinId: 'SIG', level: true, atUs: 0 }] : i % 20 === 2 ? [{ pinId: 'SIG', level: false, atUs: 300 }] : []
      last = s.step({ pins: { SIG: low }, edges })
    }
    expect(last.readings.rpm).toBe(130)
    for (let i = 0; i < 200; i++) last = s.step({ pins: { SIG: low } })
    expect(last.readings.rpm).toBe(0)
  })

  it('the N20 gear motor turns at 100 rpm on 6 V', () => {
    const m = bench('motor_n20')
    let v = m.step().visual
    for (let i = 0; i < 1000; i++) v = m.step({ pins: { positive: high(6), negative: low } }).visual
    expect(v).toMatchObject({ kind: 'motor', rpm: 100 })
  })

  it('the electromagnet holds 25 N on 5 V', () => {
    const m = bench('electromagnet')
    expect(m.step({ pins: { positive: high(), negative: low } })).toMatchObject({
      readings: { on: true, forceN: 25 },
      lamps: { pull: 1 },
    })
    expect(m.step({ pins: { positive: high(), negative: open } }).readings).toMatchObject({ on: false, forceN: 0 })
  })
})
