import type { PartBehaviourModule, PinDriveOutput, PinElectricalState } from '../sdk'
import { isSupplied, pinDrive, readNumber } from './electrical'

/* Step and direction drivers, and the two-coil stepper motors on them. */

type Pins = Readonly<Record<string, PinElectricalState>>
type Edges = readonly { pinId: string; level: boolean; timeNs: bigint }[]

/** Places of the finest step (1/32) in one electrical turn, which is four full steps. */
const CYCLE = 128
const FULL_STEP = CYCLE / 4
/** Where the chips start: both coils at 71 %. */
const HOME = CYCLE / 8
/**
 * The coils move on by less than two full steps in one slice (a millisecond): beyond half an
 * electrical turn nobody can tell which way it went. Steps that come closer together are made up in
 * the next slices, as the rotor of a real motor lags behind.
 */
const MAX_PER_SLICE = 1.875 * FULL_STEP
/** Further behind than this, the motor falls out of step. */
const MAX_BEHIND = 8 * FULL_STEP

const isHigh = (pin: PinElectricalState | undefined) => (pinDrive(pin)?.voltage ?? 0) >= 2
const isOpen = (pin: PinElectricalState | undefined) => pinDrive(pin) === null

/** One axis: counts the steps and says how much current each coil gets. */
class StepSequencer {
  #at = HOME
  /** Where the coils are now. */
  #coils = HOME
  /** How far the last slice asked to go. */
  #asked = 0
  #stalled = false
  /** Fraction of a step that a pulse train is on its way to the next one. */
  #carry = 0
  #lastStep = false
  #sawEdges = false

  get fullSteps(): number {
    return (this.#at - HOME) / FULL_STEP
  }

  home(): void {
    this.#at = HOME
    this.#coils = HOME
    this.#carry = 0
  }

  reset(): void {
    this.home()
    this.#lastStep = false
    this.#sawEdges = false
    this.#asked = 0
    this.#stalled = false
  }

  #move(forward: boolean, size: number): void {
    // After a change of the step size the chip goes to the next place on the new grid.
    const k = (this.#at - HOME) / size
    this.#at = HOME + (forward ? Math.floor(k) + 1 : Math.ceil(k) - 1) * size
  }

  /**
   * One slice: `step` and `forward` say what the inputs mean for a set of levels.
   */
  run(
    pins: Pins,
    edges: Edges,
    dtNs: bigint,
    signals: { step: readonly string[]; dir: readonly string[] },
    step: (level: (pinId: string) => boolean) => boolean,
    forward: (level: (pinId: string) => boolean) => boolean,
    microsteps: number,
    awake: boolean,
  ): void {
    const from = this.#at
    this.#count(pins, edges, dtNs, signals, step, forward, FULL_STEP / microsteps, awake)
    this.#asked = Math.abs(this.#at - from)
    if (!awake) this.#coils = this.#at
  }

  /** Moves the coils after the steps; false when they come faster than a motor can follow. */
  follow(): boolean {
    const behind = this.#at - this.#coils
    this.#stalled = this.#stalled ? this.#asked > MAX_PER_SLICE : Math.abs(behind) > MAX_BEHIND
    this.#coils = this.#stalled
      ? this.#at
      : this.#coils + Math.min(MAX_PER_SLICE, Math.max(-MAX_PER_SLICE, behind))
    return !this.#stalled
  }

  #count(
    pins: Pins,
    edges: Edges,
    dtNs: bigint,
    signals: { step: readonly string[]; dir: readonly string[] },
    step: (level: (pinId: string) => boolean) => boolean,
    forward: (level: (pinId: string) => boolean) => boolean,
    size: number,
    awake: boolean,
  ): void {
    // `pins` is how the slice ends. A pin with edges in it began at the other level of its first edge.
    const levels = new Map(
      [...signals.step, ...signals.dir].map((id) => {
        const first = edges.find((edge) => edge.pinId === id)
        return [id, first ? !first.level : isHigh(pins[id])]
      }),
    )
    const level = (id: string) => levels.get(id) === true
    const move = () => {
      if (awake) this.#move(forward(level), size)
    }
    const trainHz = Math.max(...signals.step.map((id) => trainFrequency(pins[id])))
    if (trainHz > 0) {
      this.#carry += (trainHz * Number(dtNs)) / 1e9
      for (; this.#carry >= 1; this.#carry--) move()
      return
    }
    const before = step(level)
    this.#sawEdges ||= edges.some((edge) => signals.step.includes(edge.pinId))
    // A pin that no board drives has no edges: compare it with the slice before.
    if (!this.#sawEdges && before && !this.#lastStep) move()
    this.#lastStep = before
    let on = before
    for (const edge of edges) {
      if (!levels.has(edge.pinId)) continue
      levels.set(edge.pinId, edge.level)
      if (!signals.step.includes(edge.pinId)) continue
      const now = step(level)
      if (now && !on) move()
      on = now
    }
  }

  /** Signed current of both coils, from -1 to 1. */
  get currents(): [number, number] {
    const angle = (2 * Math.PI * this.#coils) / CYCLE
    return [Math.cos(angle), Math.sin(angle)]
  }
}

/** Frequency of a hardware pulse train on the pin, 0 without one. */
function trainFrequency(pin: PinElectricalState | undefined): number {
  const duty = pin?.pwmDuty ?? 1
  return pin?.frequencyHz && duty > 0 && duty < 1 ? pin.frequencyHz : 0
}

/** The bridge on one coil: one end chops, the other is at ground. */
function coilDrives(plus: string, minus: string, current: number, volts: number) {
  const duty = Math.abs(current)
  const low: PinDriveOutput = { mode: 'output_low' }
  if (duty < 0.02) return { [plus]: low, [minus]: low }
  const on: PinDriveOutput = {
    mode: 'output_high',
    voltage: volts,
    ...(duty < 0.98 ? { pwmDuty: Math.round(duty * 1000) / 1000 } : {}),
  }
  return current > 0 ? { [plus]: on, [minus]: low } : { [plus]: low, [minus]: on }
}

/** Runs an axis for one slice and gives the drives of its four outputs. */
function driveMotor(
  axis: StepSequencer,
  outputs: readonly [string, string, string, string],
  volts: number,
): { drives: Record<string, PinDriveOutput>; tooFast: boolean } {
  if (!axis.follow()) return { drives: {}, tooFast: true }
  const [a, b] = axis.currents
  return {
    drives: {
      ...coilDrives(outputs[0], outputs[1], a, volts),
      ...coilDrives(outputs[2], outputs[3], b, volts),
    },
    tooFast: false,
  }
}

const TOO_FAST = 'Too fast: the motor cannot follow'
const steps = (axis: StepSequencer) => Math.round(axis.fullSteps * 1000) / 1000

// --------------------------------------------------------------------------- A4988, DRV8825

/** Microsteps by the three mode pins, the first one as the lowest bit. */
const A4988_MODES = [1, 2, 4, 8, 16, 16, 16, 16] as const
const DRV8825_MODES = [1, 2, 4, 8, 16, 32, 32, 32] as const

function carrierNote(pins: Pins, drv: boolean): string | undefined {
  if (!drv && !isSupplied(pins.VDD, pins.GND, 3)) return 'VDD needs 3 V to 5.5 V'
  if (!isSupplied(pins.VMOT, pins.GND, drv ? 8.2 : 8)) {
    return `VMOT needs ${drv ? '8.2' : '8'} V or more`
  }
  if (drv && !(isHigh(pins.SLEEP) && isHigh(pins.RESET))) return 'SLEEP and RESET must be HIGH'
  if (!isOpen(pins.SLEEP) && !isHigh(pins.SLEEP)) return 'SLEEP is LOW: the driver is off'
  if (isOpen(pins.RESET)) return 'RESET is open: join it to SLEEP'
  if (!isHigh(pins.RESET)) return 'RESET is LOW: the driver is off'
  if (isHigh(pins.ENABLE)) return 'ENABLE is HIGH: the motor is off'
  return undefined
}

/** The small carriers with a STEP and a DIR pin (`driver_a4988`, `driver_drv8825`). */
export const stepDriverBehaviour: PartBehaviourModule = {
  partIds: ['driver_a4988', 'driver_drv8825'],
  fidelity: 'behavioural',
  create(ctx) {
    const drv = ctx.partId === 'driver_drv8825'
    const modes = drv ? ['M0', 'M1', 'M2'] : ['MS1', 'MS2', 'MS3']
    const table = drv ? DRV8825_MODES : A4988_MODES
    const axis = new StepSequencer()
    return {
      step({ pins, pinEdges, dtNs }) {
        const off = carrierNote(pins, drv)
        const bits = modes.reduce((sum, id, i) => sum | (Number(isHigh(pins[id])) << i), 0)
        const microsteps = table[bits]!
        axis.run(
          ...([pins, pinEdges ?? [], dtNs, { step: ['STEP'], dir: ['DIR'] }] as const),
          (level) => level('STEP'),
          (level) => level('DIR'),
          microsteps,
          off === undefined,
        )
        // RESET goes back to the first place of the table.
        if (off && !isHigh(pins.RESET) && !isOpen(pins.RESET)) axis.home()
        const volts = pinDrive(pins.VMOT)?.voltage ?? 0
        const { drives, tooFast } = off
          ? { drives: {}, tooFast: false }
          : driveMotor(axis, ['A1', 'A2', 'B1', 'B2'], volts)
        const note = off ?? (tooFast ? TOO_FAST : undefined)
        // The A4988 board has its own pull-up on SLEEP; on the DRV8825 it hangs on the FAULT pin.
        const pullsSleep = drv ? isHigh(pins.FAULT) : isSupplied(pins.VDD, pins.GND, 3)
        return {
          pinDrives: { ...drives, ...(pullsSleep ? { SLEEP: { mode: 'input_pullup' } } : {}) },
          visual: {
            kind: 'sensor',
            readings: { powered: off === undefined, microsteps, steps: steps(axis), ...(note ? { note } : {}) },
          },
        }
      },
      reset: () => axis.reset(),
    }
  },
}

// --------------------------------------------------------------------------- TB6600

/** Microsteps by S1, S2, S3 (ON = 1); 0 = off. */
const TB6600_STEPS: Readonly<Record<string, number>> = {
  ...{ '111': 0, '110': 1, '101': 2, '011': 2, '100': 4, '010': 8, '001': 16, '000': 32 },
}
/** Motor current in amps by S4, S5, S6. */
const TB6600_AMPS: Readonly<Record<string, number>> = {
  ...{ '111': 0.5, '101': 1, '110': 1.5, '100': 2, '011': 2.5, '001': 2.8, '010': 3, '000': 3.5 },
}
const TB6600_START = [true, true, false, true, true, false] as const
/** Angle that a switch leans over when it is moved. */
const SWITCH_TILT_DEG = 44

export const tb6600Behaviour: PartBehaviourModule = {
  partIds: ['driver_tb6600'],
  fidelity: 'behavioural',
  create() {
    const axis = new StepSequencer()
    /** An input is a lamp between its two pins: it is on while current flows. */
    const lit = (pins: Pins, name: string) => {
      const p = pinDrive(pins[`${name}_P`])
      const n = pinDrive(pins[`${name}_N`])
      return p !== null && n !== null && p.voltage - n.voltage >= 2.4
    }
    return {
      step({ pins, pinEdges, dtNs, controls }) {
        const on = TB6600_START.map((start, i) => (controls?.[`sw${i + 1}`] ?? start) === true)
        const key = (from: number) => on.slice(from, from + 3).map(Number).join('')
        const microsteps = TB6600_STEPS[key(0)]!
        const currentA = TB6600_AMPS[key(3)]!
        const off = !isSupplied(pins.VCC, pins.GND, 9)
          ? 'VCC needs 9 V or more'
          : microsteps === 0
            ? 'S1 to S3 are all ON: the driver is off'
            : lit(pins, 'ENA')
              ? 'ENA is on: the motor is off'
              : undefined
        // Both pins of a pair need something on them, or no current can flow.
        const wired = (name: string) => !isOpen(pins[`${name}_P`]) && !isOpen(pins[`${name}_N`])
        const pair = (name: string) => [`${name}_P`, `${name}_N`]
        const current = (name: string) => (level: (id: string) => boolean) =>
          wired(name) && level(`${name}_P`) && !level(`${name}_N`)
        axis.run(
          ...([pins, pinEdges ?? [], dtNs, { step: pair('PUL'), dir: pair('DIR') }] as const),
          current('PUL'),
          current('DIR'),
          Math.max(1, microsteps),
          off === undefined,
        )
        const volts = pinDrive(pins.VCC)?.voltage ?? 0
        const { drives, tooFast } = off
          ? { drives: {}, tooFast: false }
          : driveMotor(axis, ['A_P', 'A_N', 'B_P', 'B_N'], volts)
        const note = off ?? (tooFast ? TOO_FAST : undefined)
        return {
          pinDrives: drives,
          visual: {
            kind: 'sensor',
            lamps: { power: isSupplied(pins.VCC, pins.GND, 9) ? 1 : 0 },
            turns: Object.fromEntries(
              TB6600_START.map((start, i) => [
                `anim_sw${i + 1}`,
                [on[i] === start ? 0 : start ? SWITCH_TILT_DEG : -SWITCH_TILT_DEG, 0, 0] as const,
              ]),
            ),
            readings: {
              ...{ powered: off === undefined, microsteps, currentA, steps: steps(axis) },
              ...(note ? { note } : {}),
            },
          },
        }
      },
      reset: () => axis.reset(),
    }
  },
}

// --------------------------------------------------------------------------- CNC shield

const CNC_AXES = [
  { name: 'X', step: 'D2', dir: 'D5' },
  { name: 'Y', step: 'D3', dir: 'D6' },
  { name: 'Z', step: 'D4', dir: 'D7' },
  { name: 'A', step: 'D12', dir: 'D13' },
] as const

/** CNC shield V3 with an A4988 in each of its four sockets. */
export const cncShieldBehaviour: PartBehaviourModule = {
  partIds: ['shield_cnc_v3'],
  fidelity: 'behavioural',
  create(ctx) {
    const axes = CNC_AXES.map((a) => ({ ...a, sequencer: new StepSequencer() }))
    const microsteps = Math.min(16, Math.max(1, Number(ctx.properties.microsteps) || 1))
    return {
      step({ pins, pinEdges, dtNs }) {
        const ground = ['GND_1', 'GND_2', 'GND_3', 'GND'].find((id) => !isOpen(pins[id])) ?? 'GND_1'
        const enable = pinDrive(pins.D8)
        const off = !isSupplied(pins['5V'], pins[ground], 4.5)
          ? 'No 5 V from the board'
          : !isSupplied(pins.VMOT, pins[ground], 12)
            ? 'The blue terminal needs 12 V or more'
            : enable === null || enable.voltage >= 2
              ? 'D8 must be LOW to switch the drivers on'
              : undefined
        const volts = pinDrive(pins.VMOT)?.voltage ?? 0
        const pinDrives: Record<string, PinDriveOutput> = {}
        const readings: Record<string, number | boolean | string> = {
          powered: off === undefined,
          microsteps,
        }
        let anyTooFast = false
        for (const { name, step, dir, sequencer } of axes) {
          sequencer.run(
            ...([pins, pinEdges ?? [], dtNs, { step: [step], dir: [dir] }] as const),
            (level) => level(step),
            (level) => level(dir),
            microsteps,
            off === undefined,
          )
          readings[`steps${name}`] = steps(sequencer)
          if (off) continue
          const coils = [`${name}_A1`, `${name}_A2`, `${name}_B1`, `${name}_B2`] as const
          const { drives, tooFast } = driveMotor(sequencer, coils, volts)
          Object.assign(pinDrives, drives)
          anyTooFast ||= tooFast
        }
        const note = off ?? (anyTooFast ? TOO_FAST : undefined)
        if (note) readings.note = note
        return { pinDrives, visual: { kind: 'sensor', readings } }
      },
      reset() {
        for (const { sequencer } of axes) sequencer.reset()
      },
    }
  },
}

// --------------------------------------------------------------------------- NEMA 17

/** Average voltage a coil needs to hold the rotor. */
const HOLD_V = 2

/** Signed average voltage across a coil; 0 while one end is open. */
function coilVolts(pins: Pins, plus: string, minus: string): number {
  const p = pinDrive(pins[plus])
  const m = pinDrive(pins[minus])
  if (!p || !m) return 0
  return p.voltage * p.pwmDuty - m.voltage * m.pwmDuty
}

/**
 * Two-coil stepper. The rotor points where the two coils pull it together; a jump of two full
 * steps pulls both ways, so it stays.
 */
export const bipolarStepperBehaviour: PartBehaviourModule = {
  partIds: ['stepper_nema17', 'stepper_nema17_short', 'stepper_nema17_long', 'arm_joint_nema17'],
  fidelity: 'behavioural',
  create(ctx) {
    const perTurn = Math.max(4, readNumber(ctx.properties, 'steps_per_turn', 200))
    // Full steps; a driver starts with both coils on, which is half a step.
    const start = 0.5
    let position = start
    // The piece on this motor hits its stops here: driven further, the motor loses steps.
    const stop = (key: string, none: number) =>
      start + (readNumber(ctx.properties, key, none) / 360) * perTurn
    const [low, high] = [stop('stop_min_deg', -Infinity), stop('stop_max_deg', Infinity)]
    return {
      step({ pins }) {
        const a = coilVolts(pins, 'A1', 'A2')
        const b = coilVolts(pins, 'B1', 'B2')
        const holding = Math.hypot(a, b) >= HOLD_V
        if (holding) {
          const target = (Math.atan2(b, a) / (2 * Math.PI)) * 4
          const diff = ((((target - position) % 4) + 6) % 4) - 2
          if (Math.abs(diff) < 1.99) position = Math.min(high, Math.max(low, position + diff))
        }
        const moved = position - start
        const angleDeg = (moved / perTurn) * 360
        return {
          visual: {
            kind: 'sensor',
            turns: { anim_stepper: [0, -angleDeg, 0] },
            readings: {
              holding,
              steps: Math.round(moved),
              angleDeg: Math.round(angleDeg * 10) / 10,
            },
          },
        }
      },
      reset() {
        position = start
      },
    }
  },
}

export const STEPPER_DRIVER_BEHAVIOURS: readonly PartBehaviourModule[] = [
  stepDriverBehaviour,
  tb6600Behaviour,
  cncShieldBehaviour,
  bipolarStepperBehaviour,
]
