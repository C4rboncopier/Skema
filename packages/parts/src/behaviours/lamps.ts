import type { PartBehaviourModule, PinElectricalState } from '../sdk'
import { clamp, pinDrive, readNumber } from './electrical'

/* Parts that are a few separate lamps. */

const round = (v: number) => Math.round(v * 1000) / 1000

/** Ten LEDs, each between its own `A` and `K` pin. */
export const ledBarBehaviour: PartBehaviourModule = {
  partIds: ['led_bar_10'],
  fidelity: 'behavioural',
  create(ctx) {
    const vf = readNumber(ctx.properties, 'forward_voltage', 2)
    const maxMa = Math.max(1, readNumber(ctx.properties, 'max_current_ma', 20))
    const level = (anode?: PinElectricalState, cathode?: PinElectricalState) => {
      const a = pinDrive(anode)
      const k = pinDrive(cathode)
      if (!a || !k || a.voltage - k.voltage <= vf) return 0
      const ohms = a.resistanceOhm + k.resistanceOhm
      const duty = Math.min(a.pwmDuty, k.pwmDuty)
      const ma = ohms > 0 ? ((a.voltage - k.voltage - vf) / ohms) * 1000 : maxMa
      return round(clamp((ma * duty) / maxMa, 0, 1))
    }
    return {
      step({ pins }) {
        const lamps: Record<string, number> = {}
        for (let i = 1; i <= 10; i++) lamps[`bar${i}`] = level(pins[`A${i}`], pins[`K${i}`])
        const lit = Object.values(lamps).filter((v) => v > 0).length
        return { visual: { kind: 'sensor', lamps, readings: { lit } } }
      },
      reset() {},
    }
  },
}

/** Lamps with their resistors on the board: pin -> piece of the model. */
function boardLamps(partId: string, lampOf: Readonly<Record<string, string>>): PartBehaviourModule {
  return {
    partIds: [partId],
    fidelity: 'behavioural',
    create: () => ({
      step({ pins }) {
        const ground = pinDrive(pins.GND)
        const lamps: Record<string, number> = {}
        const readings: Record<string, boolean> = {}
        for (const [pinId, lamp] of Object.entries(lampOf)) {
          const pin = pinDrive(pins[pinId])
          const volts = pin && ground ? pin.voltage - ground.voltage : 0
          lamps[lamp] = pin && volts > 2 ? round(clamp((volts - 2) / 1.3, 0, 1) * pin.pwmDuty) : 0
          readings[lamp] = lamps[lamp]! > 0
        }
        return { visual: { kind: 'sensor', lamps, readings } }
      },
      reset() {},
    }),
  }
}

export const LAMP_BEHAVIOURS: readonly PartBehaviourModule[] = [
  ledBarBehaviour,
  boardLamps('traffic_light', { R: 'red', Y: 'yellow', G: 'green' }),
  boardLamps('laser_ky008', { SIG: 'beam' }),
]
