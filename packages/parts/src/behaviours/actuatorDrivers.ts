import type { PartBehaviourModule, PinDriveOutput, PinElectricalState } from '../sdk'
import { clamp, isSupplied, pinDrive, readNumber } from './electrical'
import { Pca9685 } from './hats'
import { parseI2cAddress } from './oled'

/* The servo board, the small double bridge, and a servo that turns all the way round. */

/** PCA9685 board: sixteen pulse outputs over two wires; V+ only passes the servo supply on. */
export const servoBoardBehaviour: PartBehaviourModule = {
  partIds: ['driver_pca9685'],
  fidelity: 'behavioural',
  create(ctx) {
    const address = parseI2cAddress(ctx.properties.i2c_address, 0x40)
    const chip = new Pca9685()
    let on = false
    return {
      i2c: {
        addresses: [address],
        write: (_address, data, timeNs) => {
          if (on) chip.write(data, timeNs)
        },
        read: (_address, timeNs) => (on ? chip.read(timeNs) : 0xff),
      },
      step({ pins }) {
        on = isSupplied(pins.VCC, pins.GND, 2.3)
        if (!on) chip.reset()
        const servoPower = isSupplied(pins.VP, pins.GND, 3)
        const readings = { powered: on, servoPower }
        if (!on) return { visual: { kind: 'sensor', lamps: { power: 0 }, readings } }
        const enabled = !chip.asleep && (pinDrive(pins.OE)?.voltage ?? 0) < 1
        const voltage = pinDrive(pins.VCC)!.voltage
        const pinDrives: Record<string, PinDriveOutput> = {}
        for (let channel = 0; channel < 16; channel++) {
          const duty = enabled ? chip.duty(channel) : 0
          pinDrives[`CH${channel}`] =
            duty === 0
              ? { mode: 'output_low' }
              : duty === 1
                ? { mode: 'output_high', voltage }
                : { mode: 'output_high', voltage, pwmDuty: duty, frequencyHz: chip.frequencyHz }
        }
        return { pinDrives, visual: { kind: 'sensor', lamps: { power: 1 }, readings } }
      },
      reset() {
        on = false
        chip.reset()
      },
    }
  },
}

const isHigh = (pin: PinElectricalState | undefined) => (pinDrive(pin)?.voltage ?? 0) >= 2

/** TB6612FNG board: two bridges, each with its own direction pins and speed pin. */
export const tb6612Behaviour: PartBehaviourModule = {
  partIds: ['driver_tb6612'],
  fidelity: 'behavioural',
  create(ctx) {
    const dropV = readNumber(ctx.properties, 'drop_v', 0.5)
    return {
      step({ pins }) {
        const powered = isSupplied(pins.VCC, pins.GND, 2.7) && isSupplied(pins.VM, pins.GND, 4.5)
        const awake = powered && isHigh(pins.STBY)
        const pinDrives: Record<string, PinDriveOutput> = {}
        const [channelA, channelB] = (['A', 'B'] as const).map((ch) => {
          if (!awake) return 'coast'
          const in1 = isHigh(pins[`${ch}IN1`])
          const in2 = isHigh(pins[`${ch}IN2`])
          if (!in1 && !in2) return 'coast'
          const speed = pinDrive(pins[`PWM${ch}`])
          const duty = speed && speed.voltage >= 2 ? speed.pwmDuty : 0
          const low: PinDriveOutput = { mode: 'output_low' }
          pinDrives[`${ch}O1`] = low
          pinDrives[`${ch}O2`] = low
          if (in1 === in2 || duty === 0) return 'brake'
          pinDrives[in1 ? `${ch}O1` : `${ch}O2`] = {
            mode: 'output_high',
            voltage: pinDrive(pins.VM)!.voltage - dropV,
            ...(duty < 1 ? { pwmDuty: duty } : {}),
          }
          return in1 ? 'forward' : 'reverse'
        })
        return {
          pinDrives,
          visual: { kind: 'driver', powered, channelA: channelA!, channelB: channelB! },
        }
      },
      reset() {},
    }
  },
}

/** Around the middle pulse a continuous servo stands still. */
const DEAD_BAND_US = 40
/** Without a pulse for this long it stops. */
const SIGNAL_LOST_NS = 50_000_000n

/** Continuous servo: the pulse sets the speed instead of the angle. */
export const continuousServoBehaviour: PartBehaviourModule = {
  partIds: ['servo_360'],
  fidelity: 'behavioural',
  create(ctx) {
    const stopUs = readNumber(ctx.properties, 'stop_pulse_us', 1500)
    const fullUs = Math.max(1, readNumber(ctx.properties, 'full_pulse_us', 700))
    const maxRpm = readNumber(ctx.properties, 'rpm_no_load', 130)
    let riseNs: bigint | null = null
    let pulse: { us: number; atNs: bigint } | null = null
    let angleDeg = 0
    const reset = () => {
      riseNs = null
      pulse = null
    }
    return {
      step({ pins, pinEdges, timeNs, dtNs }) {
        const powered = isSupplied(pins.VCC, pins.GND, 3.5)
        if (!powered) reset()
        for (const edge of powered ? (pinEdges ?? []) : []) {
          if (edge.pinId !== 'SIG') continue
          if (edge.level) riseNs = edge.timeNs
          else if (riseNs !== null) {
            pulse = { us: Number(edge.timeNs - riseNs) / 1000, atNs: edge.timeNs }
            riseNs = null
          }
        }
        const { pwmDuty = 0, frequencyHz = 0 } = pins.SIG ?? {}
        if (powered && pwmDuty > 0 && frequencyHz >= 40 && frequencyHz <= 65) {
          pulse = { us: (pwmDuty / frequencyHz) * 1e6, atNs: timeNs }
        }
        if (pulse && timeNs - pulse.atNs > SIGNAL_LOST_NS) pulse = null
        const off = pulse && pulse.us >= 400 && pulse.us <= 2700 ? pulse.us - stopUs : 0
        const share = Math.abs(off) <= DEAD_BAND_US ? 0 : clamp(off / fullUs, -1, 1)
        const rpm = Math.round(share * maxRpm)
        angleDeg += share * maxRpm * 6 * (Number(dtNs) / 1e9)
        return {
          visual: {
            kind: 'sensor',
            turns: { anim_horn: [0, angleDeg, 0] },
            readings: { powered, rpm },
          },
        }
      },
      reset() {
        reset()
        angleDeg = 0
      },
    }
  },
}

export const ACTUATOR_DRIVER_BEHAVIOURS: readonly PartBehaviourModule[] = [
  servoBoardBehaviour,
  tb6612Behaviour,
  continuousServoBehaviour,
]
