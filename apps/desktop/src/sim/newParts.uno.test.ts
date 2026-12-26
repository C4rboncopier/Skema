// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { I2C, POWER, run } from './unoTestBench'

/* Real compiled sketches on an Uno against the sensors, chips and controls of the parts library. */

describe('sensors on a bus', () => {
  const bus = (pullUp = true, second = false) =>
    run(
      'parts-bus-uno',
      {
        bme: 'bme280',
        mpu: 'mpu6050',
        light: 'bh1750',
        color: 'tcs34725',
        ds: 'ds18b20',
        ...(second ? { other: 'ds18b20' } : {}),
        r: ['resistor', { resistance: 4700 }],
      },
      [
        ...['bme', 'mpu', 'light', 'color'].flatMap(I2C),
        ...['ds.VDD uno.5V', 'ds.GND uno.GND_1', 'ds.DQ uno.D2'],
        ...(second ? ['other.VDD uno.5V', 'other.GND uno.GND_1', 'other.DQ uno.D2'] : []),
        ...(pullUp ? ['r.1 uno.5V', 'r.2 uno.D2'] : []),
      ],
      { temperatureC: -4.3, humidityPct: 63, lightLux: 1234, pressureHpa: 987 },
    )

  it('answer with their ids and the values of the room', () => {
    const { core, read } = bus()
    const v = read(1800)
    expect(v).toMatchObject({ bmeId: 0x60, mpuId: 0x68, tcsId: 0x44, ds: 1 })
    expect(v.t! / 100).toBeCloseTo(-4.3, 1)
    expect(v.p! / 100).toBeCloseTo(987, 0)
    expect(v.h).toBeCloseTo(63, -0.5)
    expect(v.lux).toBeCloseTo(1234, -1)
    expect(v.ax).toBe(0)
    expect(v.az).toBe(16_384)
    expect(v.red).toBeGreaterThan(100)
    expect(v.red).toBe(v.blue)
    // 12 bits take 750 ms, and the value has steps of 1/16 degree.
    expect(v.wait).toBeGreaterThan(600)
    expect(v.ds1! / 100).toBeCloseTo(-4.3, 1)

    core.setControl('mpu', 'pitch', 30)
    core.setControl('mpu', 'spin', 100)
    core.setControl('color', 'red', 0)
    const turned = read(1800)
    expect(turned.ax! / 16_384).toBeCloseTo(-0.5, 2)
    expect(turned.az! / 16_384).toBeCloseTo(Math.cos(Math.PI / 6), 2)
    expect(turned.gz! / 131).toBeCloseTo(100, 0)
    expect(turned.red).toBe(0)
    expect(turned.blue).toBe(v.blue)
  })

  it('a DS18B20 without a pull-up stays silent, and two share one wire', () => {
    const silent = bus(false)
    expect(silent.read(200).ds).toBe(0)
    const both = bus(true, true).read(1900)
    expect(both.ds).toBe(2)
    expect(both.ds1).toBe(both.ds2)
    expect(both.ds2! / 100).toBeCloseTo(-4.3, 1)
  })
})

it('chips clocked by the sketch: load cell, MCP3008 and a row of MAX7219', () => {
  const matrix = (id: string) => [...POWER(id)]
  const { core, read, visual } = run(
    'parts-chips-uno',
    {
      scale: 'loadcell_hx711',
      adc: 'ic_mcp3008',
      soft: 'ic_mcp3008',
      warm: 'lm35',
      a: ['resistor', { resistance: 10_000 }],
      b: ['resistor', { resistance: 10_000 }],
      near: 'max7219_8x8',
      far: 'max7219_8x8',
    },
    [
      ...[...POWER('scale'), 'scale.DT uno.D3', 'scale.SCK uno.D4'],
      ...['adc', 'soft'].flatMap((id) => [
        ...POWER(id),
        `${id}.VREF uno.5V`,
        `${id}.AGND uno.GND_1`,
      ]),
      ...['adc.CS uno.D10', 'adc.CLK uno.D13', 'adc.DIN uno.D11', 'adc.DOUT uno.D12'],
      ...['soft.CS uno.D9', 'soft.CLK uno.A0', 'soft.DIN uno.A1', 'soft.DOUT uno.A2'],
      ...[...POWER('warm'), 'warm.OUT adc.CH0', 'warm.OUT soft.CH0'],
      ...['a.1 uno.5V', 'a.2 adc.CH7', 'b.1 adc.CH7', 'b.2 uno.GND_1'],
      ...[...matrix('near'), 'near.DIN uno.D7', 'near.CLK uno.D6', 'near.CS uno.D5'],
      ...[...matrix('far'), 'far.DIN near.DOUT', 'far.CLK near.CLK_OUT', 'far.CS near.CS_OUT'],
    ],
    { temperatureC: 25 },
  )
  const empty = read(400)
  // LM35: 0.25 V of 5 V; the divider is half of the supply.
  expect(empty).toMatchObject({ ch0: 51, soft: 51, ch7: 512 })
  core.setControl('scale', 'weight', 1000)
  const loaded = read(400)
  expect((loaded.raw! - empty.raw!) / 420).toBeCloseTo(1000, -0.5)

  const dots = (id: string) => {
    const d = visual(id)?.dots
    return { lit: [...(d?.lit ?? [])].flatMap((v, i) => (v ? [i] : [])), at: d?.brightness }
  }
  expect(dots('near')).toEqual({ lit: [0, 63], at: 31 / 32 })
  expect(dots('far')).toEqual({ lit: [0, 7], at: 7 / 32 })
})

it('hands and motors: stepper, encoder, pull-down button, magnet, thermistor, joystick', () => {
  const { core, read, visual } = run(
    'parts-hands-uno',
    {
      driver: 'driver_uln2003',
      motor: 'stepper_28byj48',
      knob: 'encoder_ky040',
      btn: 'button_6x6',
      down: ['resistor', { resistance: 10_000 }],
      hall: 'hall_a3144',
      reed: 'reed_switch',
      stick: 'joystick_ky023',
      ntc: 'thermistor_ntc',
      half: ['resistor', { resistance: 10_000 }],
    },
    [
      ...['1 uno.D8', '2 uno.D9', '3 uno.D10', '4 uno.D11'].map((w) => `driver.IN${w}`),
      ...[...POWER('driver'), 'motor.COM driver.COM'],
      ...['A', 'B', 'C', 'D'].map((c) => `motor.${c} driver.OUT${c}`),
      ...[...POWER('knob'), 'knob.CLK uno.D2', 'knob.DT uno.D3'],
      ...['btn.1 uno.5V', 'btn.3 uno.D4', 'down.1 uno.D4', 'down.2 uno.GND_1'],
      ...[...POWER('hall'), 'hall.OUT uno.D5'],
      ...['reed.1 uno.D6', 'reed.2 uno.GND_1'],
      ...[...POWER('stick'), 'stick.VRX uno.A0', 'stick.VRY uno.A1'],
      ...['ntc.1 uno.5V', 'ntc.2 uno.A2', 'half.1 uno.A2', 'half.2 uno.GND_1'],
    ],
    { temperatureC: 25 },
  )
  const rest = read(600)
  expect(rest).toMatchObject({ clicks: 0, btn: 0, d5: 1, d6: 1 })
  expect(rest.a0).toBeCloseTo(512, -0.5)
  expect(rest.a2).toBeCloseTo(512, -0.5)
  const steps = () => {
    const v = visual('motor')
    return v?.kind === 'sensor' ? Number(v.readings.steps) : NaN
  }
  const from = steps()
  core.setButtonPressed('btn', true)
  core.setControl('knob', 'right', true)
  core.setControl('hall', 'magnet', true)
  core.setControl('reed', 'magnet', true)
  core.setControl('stick', 'x', 100)
  const after = read(1000)
  expect(after).toMatchObject({ btn: 1, d5: 0, d6: 0, a0: 1023 })
  expect(after.clicks).toBeGreaterThanOrEqual(8)
  // 12 turns a minute are 410 steps a second.
  expect(Math.abs(steps() - from)).toBeGreaterThan(350)
  core.setControl('knob', 'right', false)
  core.setControl('knob', 'left', true)
  expect(read(1500).clicks).toBeLessThan(after.clicks!)
})
