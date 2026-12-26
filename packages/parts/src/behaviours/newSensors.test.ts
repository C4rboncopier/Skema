import { describe, expect, it } from 'vitest'
import type { PinElectricalState } from '../sdk'
import { bench, high, low } from './testBench'

/* The sensors, lamps and coil drivers of 0.4.0, one step of the circuit at a time. */

describe('sensors that answer with a voltage', () => {
  it('LM35 and TMP36 give 10 mV for each degree', () => {
    expect(bench('lm35').step({ env: { temperatureC: 25 } }).analogVoltages).toEqual({ OUT: 0.25 })
    const cold = bench('tmp36').step({ env: { temperatureC: -10 } })
    expect(cold.analogVoltages!.OUT).toBeCloseTo(0.4)
    expect(bench('lm35').step({ pins: { VCC: low } }).readings).toEqual({ powered: false })
  })

  it('a thermistor is 10 k at 25 degrees and less when it is hot', () => {
    const t = bench('thermistor_ntc')
    const ohm = (temperatureC: number) => t.step({ env: { temperatureC } }).resistors![0]!.resistanceOhm
    expect(ohm(25)).toBe(10_000)
    expect(ohm(50)).toBeGreaterThan(3000)
    expect(ohm(50)).toBeLessThan(4000)
  })

  it('the UV sensor needs its EN pin HIGH', () => {
    const uv = bench('uv_ml8511')
    const on = uv.step({ pins: { EN: high(3.3) }, env: { uvIndex: 10 } })
    expect(on.analogVoltages!.OUT).toBeCloseTo(2.2)
    expect(uv.step({ env: { uvIndex: 10 } }).analogVoltages).toBeUndefined()
  })

  it.each([
    ['mq3', 'breath'],
    ['mq7', 'co'],
  ])('%s reports more gas from its slider and trips above its trimmer', (partId, slider) => {
    const mq = bench(partId, { threshold_ppm: 200 })
    const clean = mq.step({ controls: { [slider]: 0 } })
    const bad = mq.step({ controls: { [slider]: 400 } })
    expect(bad.analogVoltages!.AO!).toBeGreaterThan(clean.analogVoltages!.AO!)
    expect(clean.pinDrives!.DO!.mode).toBe('output_high')
    expect(bad.pinDrives!.DO!.mode).toBe('output_low')
    expect(bad.lamps).toEqual({ power: 1, do: 1 })
  })

  it('a solar panel follows the light', () => {
    const sun = bench('solar_panel_6v')
    const volts = (lightLux: number) => sun.step({ env: { lightLux } }).readings.outputVoltage
    expect(volts(50_000)).toBe(6)
    expect(volts(500)).toBeLessThan(5)
    expect(volts(0)).toBe(0)
  })

  it('the heart rate sensor beats at the rate of its slider', () => {
    const pulse = bench('pulse_sensor')
    const v: number[] = []
    for (let i = 0; i < 3000; i++) {
      v.push(pulse.step({ controls: { finger: true, bpm: 120 } }).analogVoltages!.OUT!)
    }
    const peaks = v.filter((x, i) => x > 3.6 && x > (v[i - 1] ?? 9) && x >= (v[i + 1] ?? 9))
    expect(peaks).toHaveLength(6)
  })
})

describe('sensors that answer with one pin', () => {
  it('the sound sensor hears a clap for a moment', () => {
    const mic = bench('sound_sensor')
    expect(mic.step().pinDrives!.DO!.mode).toBe('output_high')
    expect(mic.step({ controls: { clap: true } }).pinDrives!.DO!.mode).toBe('output_low')
    mic.skip(100)
    expect(mic.step().pinDrives!.DO!.mode).toBe('output_high')
    expect(mic.step({ env: { soundDb: 90 } }).readings).toMatchObject({ soundDb: 90, heard: true })
  })

  it('the vibration sensor goes HIGH while it is shaken', () => {
    const s = bench('vibration_sw420')
    expect(s.step().pinDrives!.DO!.mode).toBe('output_low')
    expect(s.step({ controls: { shake: true } }).pinDrives!.DO!.mode).toBe('output_high')
    s.skip(300)
    expect(s.step().pinDrives!.DO!.mode).toBe('output_low')
  })

  it('the line sensor sees a dark line', () => {
    const line = bench('line_tcrt5000')
    expect(line.step({ controls: { ground: 5 } }).pinDrives!.DO!.mode).toBe('output_high')
    expect(line.step({ controls: { ground: 95 } }).pinDrives!.DO!.mode).toBe('output_low')
  })

  it('magnet sensors react to a magnet, the Hall chip with some play', () => {
    const hall = bench('hall_a3144')
    const mode = (magneticMt: number) => hall.step({ env: { magneticMt } }).pinDrives!.OUT!.mode
    const seen = [0, 100, 0].map(mode)
    expect(seen).toEqual(['input', 'output_low', 'input'])
    const reed = bench('reed_switch')
    expect(reed.step().bridges).toEqual([])
    expect(reed.step({ controls: { magnet: true } }).bridges).toHaveLength(1)
  })

  it('a tilt switch opens when it lies down or its control says so', () => {
    expect(bench('tilt_sw520d').step().bridges).toHaveLength(1)
    expect(bench('tilt_sw520d').step({ controls: { tilted: true } }).bridges).toEqual([])
    expect(bench('tilt_sw520d', {}, 90).step().bridges).toEqual([])
  })
})

describe('hand controls', () => {
  it('a joystick rests in the middle and leans with its sliders', () => {
    const stick = bench('joystick_ky023')
    expect(stick.step().analogVoltages).toEqual({ VRX: 2.5, VRY: 2.5 })
    const right = stick.step({ controls: { x: 100, y: -100 } })
    expect(right.analogVoltages).toEqual({ VRX: 5, VRY: 0 })
    expect(right.turns.anim_stick![2]).toBeLessThan(0)
  })

  it('an encoder closes CLK first to the right and DT first to the left', () => {
    const order = (control: string) => {
      const knob = bench('encoder_ky040')
      const first: string[] = []
      for (let i = 0; i < 30; i++) {
        const { CLK, DT } = knob.step({ controls: { [control]: i === 0 } }).pinDrives!
        if (CLK!.mode === 'output_low' && !first.includes('CLK')) first.push('CLK')
        if (DT!.mode === 'output_low' && !first.includes('DT')) first.push('DT')
      }
      return first
    }
    expect(order('right')).toEqual(['CLK', 'DT'])
    expect(order('left')).toEqual(['DT', 'CLK'])
  })

  it('a limit switch leaves NC when its lever is pressed', () => {
    const s = bench('limit_switch')
    expect(s.step().bridges).toMatchObject([{ pinA: 'COM', pinB: 'NC' }])
    expect(s.step({ controls: { lever: true } }).bridges).toEqual([])
  })
})

describe('lamps and coil drivers', () => {
  it('a LED bar lights the segments that get current', () => {
    const pins = { A1: high(), K1: { ...low, resistanceOhm: 220 }, A2: high() }
    const { lamps } = bench('led_bar_10').step({ pins })
    expect(lamps.bar1).toBeGreaterThan(0.5)
    expect(lamps.bar2).toBe(0)
  })

  it('a traffic light has one lamp for each pin', () => {
    const { lamps } = bench('traffic_light').step({ pins: { R: high(), Y: low } })
    expect(lamps).toEqual({ red: 1, yellow: 0, green: 0 })
  })

  it('a ULN2003A sinks the outputs of its HIGH inputs', () => {
    const { pinDrives } = bench('ic_uln2003a').step({ pins: { '1B': high(), '2B': low } })
    expect(pinDrives!['1C']!.mode).toBe('output_low')
    expect(pinDrives!['2C']!.mode).toBe('input')
  })

  it('the two relays switch on their own', () => {
    const { bridges, visual } = bench('relay_2ch').step({ pins: { IN1: low, IN2: high() } })
    expect(visual).toMatchObject({ kind: 'relay_bank', energized: [true, false] })
    expect(bridges).toMatchObject([
      { pinA: 'COM1', pinB: 'NO1' },
      { pinA: 'COM2', pinB: 'NC2' },
    ])
  })

  it('a stepper follows its coils, one way and back', () => {
    const motor = bench('stepper_28byj48')
    const coils = ['A', 'B', 'C', 'D']
    const pull = (i: number) => {
      const pins = Object.fromEntries(coils.map((c, n) => [c, n === i ? low : high()]))
      return motor.step({ pins: { COM: high(), ...pins } }).readings.steps
    }
    expect([0, 1, 2, 3, 0].map(pull)).toEqual([0, 1, 2, 3, 4])
    expect([3, 2, 1, 0].map(pull)).toEqual([3, 2, 1, 0])
  })
})

describe('I2C addresses', () => {
  const address = (partId: string, pins: Record<string, PinElectricalState>) =>
    bench(partId).part.i2c!.addressesFor!(pins)
  it('follow the ADDR and AD0 pins', () => {
    expect(address('bh1750', { ADDR: low })).toEqual([0x23])
    expect(address('bh1750', { ADDR: high(3.3) })).toEqual([0x5c])
    expect(address('mpu6050', {})).toEqual([0x68])
    expect(address('mpu6050', { AD0: high(3.3) })).toEqual([0x69])
  })
})
