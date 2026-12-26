import type {
  EnvironmentSample,
  PartBehaviourInputs,
  PartBehaviourModule,
  PartBehaviourOutputs,
  PartControlValues,
} from '../sdk'
import { clamp, isSupplied, pinDrive, readNumber } from './electrical'
import { threeDigits } from './ldr'

/* Sensors that answer with a voltage or with one HIGH/LOW pin. */

/** A slider of the part, or `fallback` before the user moved it. */
export function sliderValue(
  controls: PartControlValues | undefined,
  id: string,
  fallback: number,
): number {
  const v = controls?.[id]
  return typeof v === 'number' ? v : fallback
}

const round = (value: number, digits: number) => Number(value.toFixed(digits))

function supplyV(inputs: PartBehaviourInputs, vcc: string, gnd = 'GND'): number {
  return (pinDrive(inputs.pins[vcc])?.voltage ?? 0) - (pinDrive(inputs.pins[gnd])?.voltage ?? 0)
}

const OFF: PartBehaviourOutputs = { visual: { kind: 'sensor', readings: { powered: false } } }

/** A chip whose output voltage follows the room: `volts` gets the sample and the supply. */
function roomVoltage(
  partId: string,
  minV: number,
  volts: (env: EnvironmentSample, supply: number) => number,
  readings: (env: EnvironmentSample) => Record<string, number>,
): PartBehaviourModule {
  return {
    partIds: [partId],
    fidelity: 'behavioural',
    create: () => ({
      step(inputs) {
        if (!isSupplied(inputs.pins.VCC, inputs.pins.GND, minV)) return OFF
        const supply = supplyV(inputs, 'VCC')
        const out = clamp(volts(inputs.environment, supply), 0, supply)
        return {
          analogVoltages: { OUT: out },
          visual: {
            kind: 'sensor',
            readings: { powered: true, ...readings(inputs.environment), outputVoltage: round(out, 3) },
          },
        }
      },
      reset() {},
    }),
  }
}

/** LM35: 10 mV for each degree above zero. */
export const lm35Behaviour = roomVoltage(
  'lm35',
  4,
  (env) => clamp(env.temperatureC, 0, 100) * 0.01,
  (env) => ({ temperatureC: round(clamp(env.temperatureC, 0, 100), 1) }),
)

/** TMP36: 10 mV for each degree, 0.5 V at zero, so it can go below freezing. */
export const tmp36Behaviour = roomVoltage(
  'tmp36',
  2.7,
  (env) => 0.5 + clamp(env.temperatureC, -40, 125) * 0.01,
  (env) => ({ temperatureC: round(clamp(env.temperatureC, -40, 125), 1) }),
)

/** Resistance of an NTC thermistor by the B equation. */
export function thermistorOhm(temperatureC: number, r25Ohm: number, beta: number): number {
  return r25Ohm * Math.exp(beta * (1 / (temperatureC + 273.15) - 1 / 298.15))
}

export const thermistorBehaviour: PartBehaviourModule = {
  partIds: ['thermistor_ntc'],
  fidelity: 'behavioural',
  create(ctx) {
    const r25 = Math.max(1, readNumber(ctx.properties, 'r25_ohm', 10_000))
    const beta = readNumber(ctx.properties, 'beta', 3950)
    return {
      step(inputs) {
        const temperatureC = inputs.environment.temperatureC
        const ohm = threeDigits(thermistorOhm(temperatureC, r25, beta))
        return {
          resistors: [{ pinA: '1', pinB: '2', resistanceOhm: ohm }],
          visual: {
            kind: 'sensor',
            readings: { temperatureC: round(temperatureC, 1), resistanceOhm: Math.round(ohm) },
          },
        }
      },
      reset() {},
    }
  },
}

/** ML8511: 1.0 V in the dark and about 0.12 V more for each step of the UV index. */
export const uvSensorBehaviour: PartBehaviourModule = {
  partIds: ['uv_ml8511'],
  fidelity: 'behavioural',
  create: () => ({
    step(inputs) {
      const { pins, environment } = inputs
      const powered = isSupplied(pins.VCC, pins.GND, 4) || isSupplied(pins['3V3'], pins.GND, 2.7)
      const enabled = (pinDrive(pins.EN)?.voltage ?? 0) >= 2
      if (!powered || !enabled) {
        return { visual: { kind: 'sensor', readings: { powered, enabled } } }
      }
      const uvIndex = Math.max(0, environment.uvIndex)
      const out = Math.min(3.2, 1 + uvIndex * 0.12)
      return {
        analogVoltages: { OUT: out },
        visual: {
          kind: 'sensor',
          readings: { powered, enabled, uvIndex: round(uvIndex, 1), outputVoltage: round(out, 3) },
        },
      }
    },
    reset() {},
  }),
}

/** Loudness of a hand clap at the microphone. */
const CLAP_DB = 95
/** A short knock or clap still counts for this long. */
const EVENT_NS = 50_000_000n

/** Microphone with comparator: DO goes LOW while it is louder than the trimmer's level. */
export const soundSensorBehaviour: PartBehaviourModule = {
  partIds: ['sound_sensor'],
  fidelity: 'behavioural',
  create(ctx) {
    let loudUntilNs = 0n
    return {
      step(inputs) {
        if (!isSupplied(inputs.pins.VCC, inputs.pins.GND, 3)) return OFF
        if (inputs.controls?.clap === true) loudUntilNs = inputs.timeNs + EVENT_NS
        const soundDb = Math.max(
          inputs.environment.soundDb,
          inputs.timeNs < loudUntilNs ? CLAP_DB : 0,
        )
        // The trimmer goes from a whisper (40 dB) to a shout (100 dB).
        const limitDb = 40 + clamp(readNumber(ctx.properties, 'threshold', 0.5), 0, 1) * 60
        const heard = soundDb > limitDb
        const supply = supplyV(inputs, 'VCC')
        const swing = Math.min(0.5, 0.5 * 10 ** ((soundDb - 100) / 20))
        return {
          pinDrives: {
            DO: heard ? { mode: 'output_low' } : { mode: 'output_high', voltage: supply },
          },
          analogVoltages: { AO: supply * (0.5 + swing * (inputs.rng.next() * 2 - 1)) },
          visual: {
            kind: 'sensor',
            lamps: { power: 1, do: heard ? 1 : 0 },
            readings: { powered: true, soundDb: Math.round(soundDb), heard },
          },
        }
      },
      reset() {
        loudUntilNs = 0n
      },
    }
  },
}

/** SW-420: DO is HIGH while it is shaken, and for a moment after. */
export const vibrationBehaviour: PartBehaviourModule = {
  partIds: ['vibration_sw420'],
  fidelity: 'behavioural',
  create(ctx) {
    let movingUntilNs = 0n
    return {
      step(inputs) {
        if (!isSupplied(inputs.pins.VCC, inputs.pins.GND, 3)) return OFF
        if (inputs.controls?.shake === true) {
          const holdMs = 10 + clamp(readNumber(ctx.properties, 'threshold', 0.5), 0, 1) * 190
          movingUntilNs = inputs.timeNs + BigInt(Math.round(holdMs)) * 1_000_000n
        }
        const moving = inputs.timeNs < movingUntilNs
        return {
          pinDrives: {
            DO: moving
              ? { mode: 'output_high', voltage: supplyV(inputs, 'VCC') }
              : { mode: 'output_low' },
          },
          visual: {
            kind: 'sensor',
            lamps: { power: 1, do: moving ? 1 : 0 },
            readings: { powered: true, moving },
          },
        }
      },
      reset() {
        movingUntilNs = 0n
      },
    }
  },
}

/** TCRT5000: a dark ground sends little light back, so AO rises and DO goes HIGH over a line. */
export const lineSensorBehaviour: PartBehaviourModule = {
  partIds: ['line_tcrt5000'],
  fidelity: 'behavioural',
  create: (ctx) => ({
    step(inputs) {
      if (!isSupplied(inputs.pins.VCC, inputs.pins.GND, 3)) return OFF
      const supply = supplyV(inputs, 'VCC')
      const whitePct = clamp(sliderValue(inputs.controls, 'ground', 90), 0, 100)
      const part = 0.95 - 0.0088 * whitePct
      const onLine = part > clamp(readNumber(ctx.properties, 'threshold', 0.5), 0, 1)
      return {
        pinDrives: {
          DO: onLine ? { mode: 'output_high', voltage: supply } : { mode: 'output_low' },
        },
        analogVoltages: { AO: supply * part },
        visual: {
          kind: 'sensor',
          lamps: { power: 1, do: onLine ? 0 : 1 },
          readings: { powered: true, whitePct, onLine },
        },
      }
    },
    reset() {},
  }),
}

/** One heartbeat from 0 to 1 as light through a fingertip shows it: a peak and a smaller echo. */
export function pulseWave(phase: number): number {
  const bump = (at: number, width: number) => Math.exp(-(((phase - at) / width) ** 2))
  return bump(0.2, 0.07) + 0.35 * bump(0.48, 0.09)
}

export const pulseSensorBehaviour: PartBehaviourModule = {
  partIds: ['pulse_sensor'],
  fidelity: 'behavioural',
  create() {
    let phase = 0
    return {
      step(inputs) {
        if (!isSupplied(inputs.pins.VCC, inputs.pins.GND, 3)) return OFF
        const supply = supplyV(inputs, 'VCC')
        const finger = inputs.controls?.finger === true
        const bpm = sliderValue(inputs.controls, 'bpm', 72)
        phase = finger ? (phase + (Number(inputs.dtNs) / 60e9) * bpm) % 1 : 0
        const wave = finger ? pulseWave(phase) : 0
        return {
          analogVoltages: { OUT: supply * (finger ? 0.42 + 0.33 * wave : 0.5) },
          visual: {
            kind: 'sensor',
            lamps: { beat: finger ? 0.4 + 0.6 * Math.min(1, wave) : 1 },
            readings: { powered: true, finger, ...(finger ? { bpm } : {}) },
          },
        }
      },
      reset() {
        phase = 0
      },
    }
  },
}

/** Field of a small magnet held right at a sensor. */
const MAGNET_MT = 30

/** A3144: an open collector that pulls OUT low from `closes_at_mt` until `opens_at_mt`. */
export const hallSensorBehaviour: PartBehaviourModule = {
  partIds: ['hall_a3144'],
  fidelity: 'behavioural',
  create(ctx) {
    let on = false
    return {
      step(inputs) {
        if (!isSupplied(inputs.pins.VCC, inputs.pins.GND, 4)) {
          on = false
          return OFF
        }
        // South pole only: a field the other way round does nothing.
        const mt = inputs.environment.magneticMt + (inputs.controls?.magnet === true ? MAGNET_MT : 0)
        on = mt >= readNumber(ctx.properties, on ? 'opens_at_mt' : 'closes_at_mt', on ? 5 : 10)
        return {
          pinDrives: { OUT: { mode: on ? 'output_low' : 'input' } },
          visual: { kind: 'sensor', readings: { powered: true, magneticMt: round(mt, 1), magnet: on } },
        }
      },
      reset() {
        on = false
      },
    }
  },
}

export const reedSwitchBehaviour: PartBehaviourModule = {
  partIds: ['reed_switch'],
  fidelity: 'behavioural',
  create: (ctx) => ({
    step(inputs) {
      const field = Math.abs(inputs.environment.magneticMt)
      const mt = Math.max(field, inputs.controls?.magnet === true ? MAGNET_MT : 0)
      const closed = mt >= readNumber(ctx.properties, 'closes_at_mt', 2)
      return {
        bridges: closed ? [{ pinA: '1', pinB: '2', resistanceOhm: 0.1 }] : [],
        visual: { kind: 'sensor', readings: { magneticMt: round(mt, 1), closed } },
      }
    },
    reset() {},
  }),
}

export const tiltSwitchBehaviour: PartBehaviourModule = {
  partIds: ['tilt_sw520d'],
  fidelity: 'behavioural',
  create(ctx) {
    const [x, , z] = ctx.rotation
    // How far the part's own up points away from the room's up.
    const leanDeg = (Math.acos(clamp(1 - 2 * (x * x + z * z), -1, 1)) * 180) / Math.PI
    return {
      step(inputs) {
        const tilted =
          inputs.controls?.tilted === true || leanDeg > readNumber(ctx.properties, 'tilt_deg', 45)
        return {
          bridges: tilted ? [] : [{ pinA: '1', pinB: '2', resistanceOhm: 0.5 }],
          visual: { kind: 'sensor', readings: { closed: !tilted } },
        }
      },
      reset() {},
    }
  },
}

/** A solar panel: its voltage follows the light at its place up to full sun. */
export const solarPanelBehaviour: PartBehaviourModule = {
  partIds: ['solar_panel_6v'],
  fidelity: 'behavioural',
  create(ctx) {
    const fullV = readNumber(ctx.properties, 'v_nominal', 6)
    const fullLux = Math.max(1, readNumber(ctx.properties, 'full_sun_lux', 50_000))
    return {
      step(inputs) {
        const lightLux = Math.max(0, inputs.environment.lightLux)
        // A cell loses voltage slowly as the light goes and gives up in the dark.
        const part = lightLux < 1 ? 0 : clamp(1 + 0.07 * Math.log(lightLux / fullLux), 0, 1)
        const volts = round(fullV * part, 1)
        return {
          pinDrives: {
            positive: volts > 0 ? { mode: 'output_high', voltage: volts } : { mode: 'input' },
          },
          visual: {
            kind: 'sensor',
            readings: { lightLux: Math.round(lightLux), outputVoltage: volts },
          },
        }
      },
      reset() {},
    }
  },
}

export const ANALOG_SENSOR_BEHAVIOURS: readonly PartBehaviourModule[] = [
  lm35Behaviour,
  tmp36Behaviour,
  thermistorBehaviour,
  uvSensorBehaviour,
  soundSensorBehaviour,
  vibrationBehaviour,
  lineSensorBehaviour,
  pulseSensorBehaviour,
  hallSensorBehaviour,
  reedSwitchBehaviour,
  tiltSwitchBehaviour,
  solarPanelBehaviour,
]
