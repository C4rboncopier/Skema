import type { PartBehaviourModule, PinDriveOutput, PinElectricalState } from '../sdk'
import { voltageAcross } from './dcMotor'
import { isSupplied, pinDrive, readNumber } from './electrical'
import { relayBehaviour } from './relay'

/* Chips and boards that switch coils, and the stepper motor they turn. */

/** One Darlington of a ULN2003: a HIGH input lets the output sink to ground. */
function sinks(input: PinElectricalState | undefined): number {
  const pin = pinDrive(input)
  return pin && pin.voltage >= 2.4 ? pin.pwmDuty : 0
}

function sinkDrive(duty: number): PinDriveOutput {
  return duty > 0
    ? { mode: 'output_low', ...(duty < 1 ? { pwmDuty: duty } : {}) }
    : { mode: 'input' }
}

export const uln2003Behaviour: PartBehaviourModule = {
  partIds: ['ic_uln2003a'],
  fidelity: 'behavioural',
  create: () => ({
    step({ pins }) {
      const grounded = (pinDrive(pins.GND)?.voltage ?? 1) < 0.5
      const pinDrives: Record<string, PinDriveOutput> = {}
      let on = 0
      for (let i = 1; i <= 7; i++) {
        const duty = grounded ? sinks(pins[`${i}B`]) : 0
        pinDrives[`${i}C`] = sinkDrive(duty)
        if (duty > 0) on++
      }
      return { pinDrives, visual: { kind: 'sensor', readings: { outputsOn: on } } }
    },
    reset() {},
  }),
}

const COILS = ['A', 'B', 'C', 'D'] as const

/**
 * The two stepper driver boards: four outputs of a ULN2003 with an LED each, and + for the motor.
 * The small one also has its other three outputs on pins.
 */
export const driverUln2003Behaviour: PartBehaviourModule = {
  partIds: ['driver_uln2003', 'driver_uln2003_mini'],
  fidelity: 'behavioural',
  create: (ctx) => ({
    step({ pins }) {
      const powered = isSupplied(pins.VCC, pins.GND, 4)
      const pinDrives: Record<string, PinDriveOutput> = {}
      const lamps: Record<string, number> = {}
      COILS.forEach((coil, i) => {
        const duty = powered ? sinks(pins[`IN${i + 1}`]) : 0
        pinDrives[`OUT${coil}`] = sinkDrive(duty)
        lamps[`led_${coil.toLowerCase()}`] = duty
      })
      if (ctx.partId === 'driver_uln2003_mini') {
        for (const n of [5, 6, 7]) {
          pinDrives[`O${n}`] = sinkDrive(powered ? sinks(pins[`IN${n}`]) : 0)
        }
      }
      return {
        pinDrives,
        visual: { kind: 'sensor', lamps, readings: { powered } },
      }
    },
    reset() {},
  }),
}

/** Where the rotor rests for each set of coils that are on, in half steps (`null` = no pull). */
export function coilPosition(on: readonly boolean[]): number | null {
  // Each coil pulls towards its own direction; opposite coils cancel out.
  const x = Number(on[0]) - Number(on[2])
  const y = Number(on[1]) - Number(on[3])
  if (x === 0 && y === 0) return null
  return (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8
}

/**
 * 28BYJ-48 and the motors of its family. The rotor jumps to the nearest rest position of the coils; one that is half a cycle
 * away pulls both ways, so the motor stays, as it does when the coils change too fast.
 */
export const stepperBehaviour: PartBehaviourModule = {
  partIds: [
    ...['stepper_28byj48', 'stepper_28byj_a', 'stepper_28byj_b', 'stepper_28byj_c'],
    'stepper_28byj_d',
  ],
  fidelity: 'behavioural',
  create(ctx) {
    const halfStepsPerTurn = 2 * Math.max(1, readNumber(ctx.properties, 'steps_per_turn', 2048))
    const minV = 0.8 * readNumber(ctx.properties, 'rated_voltage', 5)
    let position = 0
    return {
      step({ pins }) {
        const common = pinDrive(pins.COM)
        const powered = common !== null && common.voltage >= minV
        const rest = coilPosition(
          COILS.map((coil) => {
            const pin = pinDrive(pins[coil])
            return powered && pin !== null && pin.voltage < common.voltage - 3
          }),
        )
        if (rest !== null) {
          const diff = (((rest - position) % 8) + 12) % 8 - 4
          if (diff !== -4) position += diff
        }
        const angleDeg = (position / halfStepsPerTurn) * 360
        return {
          visual: {
            kind: 'sensor',
            turns: { anim_stepper: [0, -angleDeg, 0] },
            readings: {
              holding: rest !== null,
              steps: Math.round(position / 2),
              angleDeg: Math.round(angleDeg * 10) / 10,
            },
          },
        }
      },
      reset() {
        position = 0
      },
    }
  },
}

/** Several relays on one board: each channel is a relay module of its own. */
export const relayBankBehaviour: PartBehaviourModule = {
  partIds: ['relay_2ch', 'relay_4ch', 'relay_8ch'],
  fidelity: 'behavioural',
  create(ctx) {
    const count = ctx.manifest.pins.filter((pin) => /^IN\d$/.test(pin.id)).length
    const relays = Array.from({ length: count }, () => relayBehaviour.create(ctx))
    return {
      step(inputs) {
        const { VCC, GND } = inputs.pins
        const energized = relays.map((relay, i) => {
          const input = inputs.pins[`IN${i + 1}`]
          const visual = relay.step({
            ...inputs,
            pins: { ...(VCC && { VCC }), ...(GND && { GND }), ...(input && { IN: input }) },
          }).visual
          return visual?.kind === 'relay' && visual.energized
        })
        return {
          bridges: energized.map((on, i) => ({
            pinA: `COM${i + 1}`,
            pinB: `${on ? 'NO' : 'NC'}${i + 1}`,
            resistanceOhm: 0.05,
          })),
          visual: {
            kind: 'relay_bank',
            energized,
            lamps: {
              power: isSupplied(VCC, GND, 3) ? 1 : 0,
              ...Object.fromEntries(energized.map((on, i) => [`status${i + 1}`, on ? 1 : 0])),
            },
          },
        }
      },
      reset() {
        for (const relay of relays) relay.reset()
      },
    }
  },
}

/** Solid state relay board: no contact that moves, only OUT1 and OUT2 joined or not. */
export const solidStateRelayBehaviour: PartBehaviourModule = {
  partIds: ['relay_ssr'],
  fidelity: 'behavioural',
  create: (ctx) => ({
    step({ pins }) {
      const input = pins.CH1?.digital ?? null
      const wanted = ctx.properties.trigger === 'high'
      const on = isSupplied(pins.VCC, pins.GND, 3) && input === wanted
      return {
        bridges: on ? [{ pinA: 'OUT1', pinB: 'OUT2', resistanceOhm: 0.1 }] : [],
        visual: { kind: 'relay_bank', energized: [on], lamps: { status: on ? 1 : 0 } },
      }
    },
    reset() {},
  }),
}

/** The bare blue relay: it pulls in at 3/4 of its coil voltage and holds down to a tenth of it. */
export const bareRelayBehaviour: PartBehaviourModule = {
  partIds: ['relay_srd05'],
  fidelity: 'behavioural',
  create(ctx) {
    const coilV = readNumber(ctx.properties, 'coil_v', 5)
    let energized = false
    return {
      step({ pins }) {
        const volts = Math.abs(voltageAcross(pins, 'COIL1', 'COIL2'))
        energized = volts >= coilV * (energized ? 0.1 : 0.75)
        const activeContact = energized ? 'NO' : 'NC'
        return {
          bridges: [{ pinA: 'COM', pinB: activeContact, resistanceOhm: 0.05 }],
          visual: { kind: 'relay', energized, activeContact },
        }
      },
      reset() {
        energized = false
      },
    }
  },
}

/** A holding magnet: its force follows the square of the voltage. */
export const electromagnetBehaviour: PartBehaviourModule = {
  partIds: ['electromagnet', 'arm_tool_magnet'],
  fidelity: 'behavioural',
  create(ctx) {
    const ratedV = Math.max(1, readNumber(ctx.properties, 'rated_voltage', 5))
    const ratedN = readNumber(ctx.properties, 'force_n', 25)
    return {
      step({ pins }) {
        const share = Math.min(1.2, Math.abs(voltageAcross(pins)) / ratedV)
        const forceN = Math.round(ratedN * share ** 2 * 10) / 10
        return {
          visual: {
            kind: 'sensor',
            lamps: { pull: Math.min(1, share) },
            readings: { on: share >= 0.5, forceN },
          },
        }
      },
      reset() {},
    }
  },
}

export const COIL_BEHAVIOURS: readonly PartBehaviourModule[] = [
  uln2003Behaviour,
  driverUln2003Behaviour,
  stepperBehaviour,
  relayBankBehaviour,
  solidStateRelayBehaviour,
  bareRelayBehaviour,
  electromagnetBehaviour,
]
