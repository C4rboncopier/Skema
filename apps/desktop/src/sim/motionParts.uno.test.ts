// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { I2C, POWER, run } from './unoTestBench'

/* Real compiled sketches on an Uno against the motors, drivers, relays and sensors of 0.5.0. */

type Bench = ReturnType<typeof run>
const readings = (b: Bench, id: string) => {
  const v = b.visual(id)
  return v?.kind === 'sensor' ? v.readings : {}
}
/** A supply for the motors, its ground joined to the board. */
const SUPPLY = ['psu.negative uno.GND_1']
const supply = (volts: number): [string, Record<string, unknown>] => ['bench_psu', { v_set: volts }]
const COILS = ['A1', 'A2', 'B1', 'B2']
const motorOn = (motor: string, driver: string, pins: string[]) =>
  COILS.map((c, i) => `${motor}.${c} ${driver}.${pins[i]}`)

describe('stepper motors', () => {
  /** Runs until the sketch says it is there: 200 steps, back to 150, and 20 with the drivers off. */
  function drive(b: Bench) {
    const at = (place: number) => {
      for (let i = 0; i < 80; i++) if (b.read(100).at === place) return b.read(100)
      throw new Error(`the sketch never got to ${place}`)
    }
    const steps = (id: string) => Number(readings(b, id).steps)
    return { at, steps }
  }

  it.each([
    ['driver_a4988', ['d.VDD uno.5V', 'd.GND uno.GND_2', 'd.RESET d.SLEEP']],
    ['driver_drv8825', ['d.SLEEP uno.5V', 'd.RESET uno.3V3', 'd.GND uno.GND_2']],
  ])('a NEMA 17 on a %s goes 200 steps and 50 back', (driver, extra) => {
    const b = run('motion-steps-uno', { d: driver, m: 'stepper_nema17', psu: supply(12) }, [
      ...[...SUPPLY, 'psu.positive d.VMOT', ...extra, ...motorOn('m', 'd', COILS)],
      ...['d.STEP uno.D2', 'd.DIR uno.D5', 'd.ENABLE uno.D8'],
    ])
    const { at, steps } = drive(b)
    at(200)
    expect(readings(b, 'm')).toMatchObject({ steps: 200, angleDeg: 360, holding: true })
    at(150)
    expect(steps('m')).toBe(150)
    at(0)
    expect(readings(b, 'm')).toMatchObject({ steps: 150, holding: false })
  })

  it('the same steps through a TB6600, and through each axis of a CNC shield on the Uno', () => {
    const box = run(
      'motion-steps-uno',
      { d: 'driver_tb6600', m: 'stepper_nema17_long', psu: supply(24) },
      [
        ...[...SUPPLY, 'psu.positive d.VCC', 'd.GND uno.GND_2'],
        ...motorOn('m', 'd', ['A_P', 'A_N', 'B_P', 'B_N']),
        ...['d.PUL_P uno.D2', 'd.DIR_P uno.D5', 'd.ENA_P uno.D8'],
        ...['d.PUL_N uno.GND_3', 'd.DIR_N d.PUL_N', 'd.ENA_N d.DIR_N'],
      ],
    )
    const first = drive(box)
    first.at(200)
    expect(first.steps('m')).toBe(200)
    first.at(150)
    expect(first.steps('m')).toBe(150)

    const cnc = run(
      'motion-steps-uno',
      { s: 'shield_cnc_v3', m: 'stepper_nema17_short', psu: supply(12) },
      ['psu.negative s.VMOT_GND', 'psu.positive s.VMOT', ...COILS.map((c) => `m.${c} s.X_${c}`)],
      {},
      's',
    )
    const second = drive(cnc)
    second.at(200)
    expect(second.steps('m')).toBe(200)
    second.at(150)
    expect(second.steps('m')).toBe(150)
    second.at(0)
    expect(readings(cnc, 'm').holding).toBe(false)
  })

  it('the Stepper library turns a 28BYJ-48 on a ULN2003 and a NEMA 17 on a TB6612', () => {
    const b = run(
      'motion-steps-uno',
      {
        ...{ u: 'driver_uln2003_mini', g: 'stepper_28byj_a' },
        ...{ d: 'driver_tb6612', m: 'stepper_nema17', psu: supply(12) },
      },
      [
        ...['IN1 uno.A0', 'IN2 uno.A1', 'IN3 uno.A2', 'IN4 uno.A3'].map((w) => `u.${w}`),
        ...[...POWER('u'), 'g.COM u.COM', ...['A', 'B', 'C', 'D'].map((c) => `g.${c} u.OUT${c}`)],
        ...[...SUPPLY, 'psu.positive d.VM', 'd.VCC uno.5V', 'd.GND uno.GND_2'],
        ...['d.STBY d.VCC', 'd.PWMA d.STBY', 'd.PWMB uno.3V3'],
        ...['d.AIN1 uno.D3', 'd.AIN2 uno.D4', 'd.BIN1 uno.D6', 'd.BIN2 uno.D7'],
        ...motorOn('m', 'd', ['AO1', 'AO2', 'BO1', 'BO2']),
      ],
    )
    const { at, steps } = drive(b)
    // Where a motor starts depends on the coils of the first step, so the difference counts.
    at(200)
    const [geared, bridge] = [steps('g'), steps('m')]
    expect(Math.abs(geared)).toBeGreaterThanOrEqual(198)
    expect(Math.abs(bridge)).toBeGreaterThanOrEqual(198)
    at(150)
    expect(Math.abs(steps('g') - geared)).toBe(50)
    expect(Math.abs(steps('m') - bridge)).toBe(50)
    expect(Math.sign(steps('g') - geared)).toBe(-Math.sign(geared))
  })
})

it('servos, motors, relays and lamps do what the sketch says', () => {
  const lamp = (id: string, from: string) => [
    `${id}r.1 ${from}`,
    `${id}r.2 ${id}.anode`,
    `${id}.cathode uno.GND_3`,
  ]
  const res: [string, Record<string, unknown>] = ['resistor', { resistance: 330 }]
  const b = run(
    'motion-outputs-uno',
    {
      ...{ psu: supply(5), pwm: 'driver_pca9685', arm: 'servo_sg90', big: 'servo_mg996r' },
      ...{ wheel: 'servo_360', h: 'driver_tb6612', n20: 'motor_n20' },
      ...{ relays: 'relay_8ch', ssr: 'relay_ssr', uln: 'driver_uln2003_mini' },
      ...{ bare: 'relay_srd05', magnet: 'electromagnet', rgb: 'rgb_led_module' },
      ...{ show: 'seg7_8digit_max7219', one: 'led_5mm', oner: res, two: 'led_5mm', twor: res },
      ...{ three: 'led_5mm', threer: res },
    },
    [
      ...[...I2C('pwm'), 'psu.positive pwm.TERM_V', 'psu.negative pwm.TERM_GND'],
      ...['arm.SIG pwm.CH0', 'arm.VCC pwm.V0', 'arm.GND pwm.G0'],
      ...['big.SIG pwm.CH15', 'big.VCC pwm.V15', 'big.GND pwm.G15'],
      ...[...POWER('wheel'), 'wheel.SIG uno.D9'],
      ...[...POWER('h'), 'h.VM pwm.VP', 'h.STBY uno.5V', 'h.PWMA uno.D5'],
      ...['h.AIN1 uno.D8', 'h.AIN2 uno.D10', 'n20.positive h.AO1', 'n20.negative h.AO2'],
      // Channels 1 and 8 stay off, channel 5 goes on; its lamp hangs on the normally open contact.
      ...[...POWER('relays'), 'relays.IN1 uno.D2', 'relays.IN5 uno.D4', 'relays.IN8 uno.D7'],
      ...['relays.COM5 uno.5V', ...lamp('one', 'relays.NO5')],
      ...[...POWER('ssr'), 'ssr.CH1 uno.D12', 'ssr.OUT1 uno.5V', ...lamp('two', 'ssr.OUT2')],
      ...[...POWER('uln'), 'uln.IN5 uno.A3', 'bare.COIL1 uno.5V', 'bare.COIL2 uln.O5'],
      ...['bare.COM uno.5V', ...lamp('three', 'bare.NC')],
      ...['magnet.positive bare.NO', 'magnet.negative uno.GND_1'],
      ...['rgb.R uno.D3', 'rgb.G uno.D6', 'rgb.B uno.D11', 'rgb.GND uno.GND_1'],
      ...[...POWER('show'), 'show.DIN uno.A0', 'show.CLK uno.A1', 'show.CS uno.A2'],
    ],
  )
  const angle = (id: string) => {
    const v = b.visual(id)
    return v?.kind === 'servo' ? v.angleDeg : NaN
  }
  const lit = (id: string) => b.led(id) > 0.1
  expect(b.read(900).at).toBe(1)
  // 1500 µs on a servo that goes from 500 to 2400.
  expect(angle('arm')).toBeCloseTo(94.7, 0)
  expect(angle('big')).toBeCloseTo(171, 0)
  expect(readings(b, 'wheel').rpm).toBe(0)
  expect([lit('one'), lit('two'), lit('three')]).toEqual([false, false, true])
  expect(readings(b, 'magnet').on).toBe(false)
  expect(b.visual('rgb')).toMatchObject({ r: 0, g: 0, b: 0.667 })
  const show = b.visual('show')
  expect(show?.kind === 'seg7' ? [...show.segments] : null).toEqual(
    // 8 to 1 from left to right.
    [0x7f, 0x07, 0x7d, 0x6d, 0x66, 0x4f, 0x5b, 0x06],
  )

  expect(b.read(1200).at).toBe(2)
  expect(angle('arm')).toBeLessThan(5)
  expect(readings(b, 'wheel').rpm).toBeGreaterThan(100)
  expect([lit('one'), lit('two'), lit('three')]).toEqual([true, true, false])
  expect(b.visual('relays')?.lamps).toMatchObject({ status1: 0, status5: 1, status8: 0 })
  expect(readings(b, 'magnet')).toMatchObject({ on: true })
  const n20 = b.visual('n20')
  // Half PWM of 4.5 V on a 6 V motor of 100 rpm.
  expect(n20?.kind === 'motor' ? n20.rpm : NaN).toBeCloseTo(37, -1)
  const rgb = b.visual('rgb')
  expect(rgb).toMatchObject({ r: 1, b: 0 })
  expect(rgb?.kind === 'rgb' ? rgb.g : NaN).toBeGreaterThan(0.1)
})

it('the new sensors and switches', () => {
  const ground = (id: string) => `${id} uno.GND_1`
  const b = run(
    'motion-senses-uno',
    {
      ...{
        turn: 'as5600',
        north: 'qmc5883l',
        heat: 'mlx90614',
        clock: 'rtc_ds3231',
        hot: 'max6675',
      },
      ...{ bend: 'flex_sensor', br: ['resistor', { resistance: 47_000 }] },
      ...{ press: 'fsr402', pr: ['resistor', { resistance: 10_000 }] },
      ...{ far: 'ir_distance_gp2y0a21', soil: 'soil_capacitive', radar: 'radar_rcwl0516' },
      ...{ gate: 'endstop_optical', end: 'endstop_mechanical', arcade: 'button_arcade' },
      ...{ rocker: 'switch_rocker', stop: 'button_estop', keys: 'keypad_1x4' },
    },
    [
      ...['turn', 'north', 'heat', 'clock'].flatMap(I2C),
      ...[...POWER('hot'), 'hot.SCK uno.D13', 'hot.SO uno.D12', 'hot.CS uno.D10'],
      ...['bend.1 uno.5V', 'bend.2 uno.A0', 'br.1 uno.A0', ground('br.2')],
      ...['press.1 uno.5V', 'press.2 uno.A1', 'pr.1 uno.A1', ground('pr.2')],
      ...[...POWER('far'), 'far.VO uno.A2', ...POWER('soil'), 'soil.AOUT uno.A3'],
      ...['radar.VIN uno.5V', ground('radar.GND'), 'radar.OUT uno.D2'],
      ...[...POWER('gate'), 'gate.OUT uno.D3', ...POWER('end'), 'end.OUT uno.D4'],
      ...['arcade.1 uno.D5', ground('arcade.2'), 'rocker.1 uno.D6', ground('rocker.2')],
      ...['stop.NC_1 uno.D7', ground('stop.NC_2')],
      ...['keys.COM uno.GND_2', 'keys.K1 uno.D8', 'keys.K2 uno.D9'],
    ],
    { temperatureC: 24 },
  )
  const rest = b.read(1300)
  expect(rest).toMatchObject({ angle: 0, sec: 1, a1: 0 })
  expect(rest).toMatchObject({ d2: 0, d3: 0, d4: 1, d5: 1, d6: 1, d7: 0, d8: 1, d9: 1 })
  expect(rest.object! / 10).toBeCloseTo(24, 0)
  expect(rest.hot).toBe(24)
  // 47 k of 25 k + 47 k; 2.16 V of 5 V in soil of 40 %.
  expect(rest.a0).toBeCloseTo((1023 * 47) / 72, -1)
  expect(rest.a3).toBeCloseTo((1023 * 2.16) / 5, -1)

  b.core.setControl('turn', 'angle', 90)
  b.core.setControl('north', 'heading', 135)
  b.core.setControl('heat', 'hotter', 56)
  b.core.setControl('hot', 'hotter', 276)
  b.core.setControl('bend', 'bend', 90)
  b.core.setControl('press', 'force', 10)
  b.core.setControl('far', 'distance', 20)
  b.core.setControl('radar', 'wave', true)
  b.core.setControl('gate', 'blocked', true)
  b.core.setControl('end', 'lever', true)
  b.core.setControl('arcade', 'press', true)
  b.core.setControl('rocker', 'on', true)
  b.core.setControl('stop', 'stop', true)
  b.core.setKeypadKeyPressed('keys', '2', true)
  const after = b.read(2000)
  expect(after).toMatchObject({ angle: 1024, object: 800, hot: 300, sec: 3 })
  expect(after).toMatchObject({ d2: 1, d3: 1, d4: 0, d5: 0, d6: 0, d7: 1, d8: 1, d9: 0 })
  expect(after.heading).toBeCloseTo(135, -0.5)
  expect(after.a0).toBeCloseTo((1023 * 47) / 147, -1)
  expect(after.a1).toBeGreaterThan(900)
  expect(after.a2).toBeCloseTo((1023 * 1.3) / 5, -1.3)
})
