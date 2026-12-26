import type {
  PartBehaviourModule,
  PartBehaviourOutputs,
  PinDriveOutput,
  PinElectricalState,
} from '../sdk'
import { pinDrive, readNumber } from './electrical'

/** Logic level of an input pin: HIGH from 2 V; a floating or unwired input reads LOW. */
function isHigh(pin: PinElectricalState | undefined): boolean {
  const d = pinDrive(pin)
  return d !== null && d.voltage >= 2.0 && d.pwmDuty > 0
}

interface Channel {
  readonly inA: string
  readonly inB: string
  readonly en: string
  readonly outA: string
  readonly outB: string
}

/** One kind of dual H-bridge: its pins and what it needs. */
interface Bridge {
  readonly channels: readonly Channel[]
  readonly grounds: readonly string[]
  /** Logic supply pin of a bare chip; the L298N board makes its own. */
  readonly logicSupply?: string
  readonly minSupplyV: number
  readonly dropV: number
}

const L298N: Bridge = {
  channels: [
    { inA: 'IN1', inB: 'IN2', en: 'ENA', outA: 'OUT1', outB: 'OUT2' },
    { inA: 'IN3', inB: 'IN4', en: 'ENB', outA: 'OUT3', outB: 'OUT4' },
  ],
  grounds: ['GND'],
  minSupplyV: 5,
  dropV: 2,
}

const L293D: Bridge = {
  channels: [
    { inA: '1A', inB: '2A', en: 'EN12', outA: '1Y', outB: '2Y' },
    { inA: '3A', inB: '4A', en: 'EN34', outA: '3Y', outB: '4Y' },
  ],
  grounds: ['GND', 'GND2', 'GND3', 'GND4'],
  logicSupply: 'VCC',
  minSupplyV: 4.5,
  dropV: 1.4,
}

/**
 * Dual H-bridges: the L298N module and the bare L293D chip. Each output follows its own input while
 * the enable pin of its pair is HIGH, so IN1 high / IN2 low turns a motor one way, the other way
 * round turns it back, and both equal brakes; enable low lets it coast (outputs not driven). The
 * enable pin is the speed: a PWM duty on it becomes the duty on the driven output. A high output is
 * the motor supply (VS) minus the bridge drop (`drop_v`). With the L298N's enable jumpers on (the
 * default, `en_jumpers`) an unwired enable pin counts as always on. Its logic supply (the 5 V pin /
 * on-board regulator) is not modelled: the board works once VS is powered.
 */
export const l298nBehaviour: PartBehaviourModule = {
  partIds: ['l298n', 'ic_l293d'],
  fidelity: 'behavioural',
  create(ctx) {
    const bridge = ctx.partId === 'ic_l293d' ? L293D : L298N
    const dropV = readNumber(ctx.properties, 'drop_v', bridge.dropV)
    const jumpers = bridge === L298N && ctx.properties.en_jumpers !== false

    return {
      step(inputs): PartBehaviourOutputs {
        const vs = pinDrive(inputs.pins.VS)
        const gnd = bridge.grounds.map((id) => pinDrive(inputs.pins[id])).find((d) => d !== null)
        const logicOk =
          bridge.logicSupply === undefined ||
          (pinDrive(inputs.pins[bridge.logicSupply])?.voltage ?? 0) - (gnd?.voltage ?? 0) >= 4.5
        const powered =
          vs !== null && gnd != null && logicOk && vs.voltage - gnd.voltage >= bridge.minSupplyV
        const pinDrives: Record<string, PinDriveOutput> = {}
        const states = bridge.channels.map((ch) => {
          if (!powered) return 'coast'
          const enDrive = pinDrive(inputs.pins[ch.en])
          // Floating enable with its jumper on: the module ties it to 5 V.
          const duty =
            enDrive === null ? (jumpers ? 1 : 0) : enDrive.voltage >= 2.0 ? enDrive.pwmDuty : 0
          if (duty < 0.005) return 'coast'
          const a = isHigh(inputs.pins[ch.inA])
          const b = isHigh(inputs.pins[ch.inB])
          const high: PinDriveOutput = {
            mode: 'output_high',
            voltage: Math.max(0, vs.voltage - gnd.voltage - dropV),
            ...(duty < 1 ? { pwmDuty: duty } : {}),
          }
          pinDrives[ch.outA] = a ? high : { mode: 'output_low' }
          pinDrives[ch.outB] = b ? high : { mode: 'output_low' }
          return a === b ? 'brake' : a ? 'forward' : 'reverse'
        })

        return {
          pinDrives,
          visual: { kind: 'driver', powered, channelA: states[0]!, channelB: states[1]! },
        }
      },
      reset() {},
    }
  },
}
