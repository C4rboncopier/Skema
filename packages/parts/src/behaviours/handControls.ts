import type { PartBehaviourModule, PinDriveOutput } from '../sdk'
import { sliderValue } from './analogSensors'
import { clamp, isSupplied, pinDrive, readNumber } from './electrical'

/* Knobs, sticks and levers a hand moves. */

const STICK_DEG = 22

export const joystickBehaviour: PartBehaviourModule = {
  partIds: ['joystick_ky023'],
  fidelity: 'behavioural',
  create: () => ({
    step({ pins, controls }) {
      const x = clamp(sliderValue(controls, 'x', 0), -100, 100)
      const y = clamp(sliderValue(controls, 'y', 0), -100, 100)
      const powered = isSupplied(pins.VCC, pins.GND, 1.5)
      const supply = pinDrive(pins.VCC)?.voltage ?? 0
      return {
        ...(powered
          ? {
              analogVoltages: {
                VRX: (supply * (100 + x)) / 200,
                VRY: (supply * (100 + y)) / 200,
              },
            }
          : {}),
        visual: {
          kind: 'sensor',
          turns: { anim_stick: [(-y / 100) * STICK_DEG, 0, (-x / 100) * STICK_DEG] },
          readings: { powered, x, y },
        },
      }
    },
    reset() {},
  }),
}

/** One click of the knob: four contact changes, then a rest while the button is held. */
const PHASE_NS = 5_000_000n
const CLICK_NS = 100_000_000n

/**
 * Rotary encoder with its board's pull-ups. Turning right closes CLK before DT, turning left DT
 * before CLK; both are open again at each click.
 */
export const encoderBehaviour: PartBehaviourModule = {
  partIds: ['encoder_ky040'],
  fidelity: 'behavioural',
  create(ctx) {
    const steps = Math.max(1, readNumber(ctx.properties, 'steps_per_turn', 20))
    let clicks = 0
    let turn: { dir: 1 | -1; startNs: bigint } | null = null
    return {
      step({ pins, controls, timeNs }) {
        if (turn && timeNs - turn.startNs >= CLICK_NS) {
          clicks += turn.dir
          turn = null
        }
        const wanted = controls?.right === true ? 1 : controls?.left === true ? -1 : 0
        if (!turn && wanted !== 0) turn = { dir: wanted, startNs: timeNs }
        const phase = turn ? Number((timeNs - turn.startNs) / PHASE_NS) : 4
        const first = phase < 2
        const second = phase >= 1 && phase < 3
        const powered = isSupplied(pins.VCC, pins.GND, 2.5)
        // Without its supply the board's pull-ups do nothing: INPUT_PULLUP still works.
        const open: PinDriveOutput = { mode: powered ? 'input_pullup' : 'input' }
        const contact = (closed: boolean): PinDriveOutput =>
          closed && pinDrive(pins.GND) ? { mode: 'output_low' } : open
        const right = (turn?.dir ?? 1) === 1
        const at = clicks + (turn ? turn.dir * Math.min(1, phase / 4) : 0)
        return {
          pinDrives: {
            CLK: contact(right ? first : second),
            DT: contact(right ? second : first),
          },
          visual: {
            kind: 'sensor',
            turns: { ctrl_knob: [0, (-360 / steps) * at, 0] },
            readings: { clicks },
          },
        }
      },
      reset() {
        clicks = 0
        turn = null
      },
    }
  },
}

/** The lever control joins COM and NO; this opens NC meanwhile and moves the lever. */
export const limitSwitchBehaviour: PartBehaviourModule = {
  partIds: ['limit_switch'],
  fidelity: 'behavioural',
  create: () => ({
    step({ controls }) {
      const pressed = controls?.lever === true
      return {
        bridges: pressed ? [] : [{ pinA: 'COM', pinB: 'NC', resistanceOhm: 0.05 }],
        visual: {
          kind: 'sensor',
          turns: { anim_lever: [0, 0, pressed ? -9 : 0] },
          readings: { pressed },
        },
      }
    },
    reset() {},
  }),
}

export const HAND_CONTROL_BEHAVIOURS: readonly PartBehaviourModule[] = [
  joystickBehaviour,
  encoderBehaviour,
  limitSwitchBehaviour,
]
