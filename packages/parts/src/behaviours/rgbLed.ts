import type { PartBehaviourModule, PartBehaviourOutputs } from '../sdk'
import { pinDrive, readNumber } from './electrical'

const CHANNELS = [
  { pin: 'red', short: 'R', key: 'r', defaultVf: 2.0 },
  { pin: 'green', short: 'G', key: 'g', defaultVf: 3.0 },
  { pin: 'blue', short: 'B', key: 'b', defaultVf: 3.0 },
] as const

function forwardVoltage(props: Readonly<Record<string, unknown>>, key: 'r' | 'g' | 'b', fallback: number) {
  const vf = props.forward_voltage
  if (typeof vf === 'number' && Number.isFinite(vf)) return vf
  if (vf && typeof vf === 'object') {
    return readNumber(vf as Record<string, unknown>, key, fallback)
  }
  return fallback
}

/**
 * RGB LED, common anode or cathode (`rgb_led_ca`, `rgb_led_cc`): each colour is an LED between its
 * pin and the common pin. Its brightness is the current through it (resistors in front of the pin
 * or the common pin included, PWM duty averaged) relative to `max_current_ma` (20 mA), so
 * `analogWrite` mixes colours: red full + green half + blue off shows orange-yellow. The module
 * (`rgb_led_module`) is a common cathode one with a resistor on the board for each colour.
 */
export const rgbLedBehaviour: PartBehaviourModule = {
  partIds: ['rgb_led_ca', 'rgb_led_cc', 'rgb_led_module'],
  fidelity: 'behavioural',
  create(ctx) {
    const commonAnode =
      ctx.partId === 'rgb_led_ca' || String(ctx.properties.common ?? '').toLowerCase() === 'anode'
    const onBoard = ctx.partId === 'rgb_led_module'
    const boardOhm = onBoard ? readNumber(ctx.properties, 'resistance', 150) : 0
    const maxMa = Math.max(1, readNumber(ctx.properties, 'max_current_ma', 20))

    return {
      step(inputs): PartBehaviourOutputs {
        const common = pinDrive(inputs.pins[onBoard ? 'GND' : 'common'])
        const out = { r: 0, g: 0, b: 0 }
        for (const ch of CHANNELS) {
          const pin = pinDrive(inputs.pins[onBoard ? ch.short : ch.pin])
          if (!pin || !common) continue
          const anode = commonAnode ? common : pin
          const cathode = commonAnode ? pin : common
          const volts = anode.voltage - cathode.voltage - forwardVoltage(ctx.properties, ch.key, ch.defaultVf)
          if (volts <= 0) continue
          const duty = Math.min(pin.pwmDuty, common.pwmDuty)
          const ohms = pin.resistanceOhm + common.resistanceOhm + boardOhm
          const ma = ohms > 0 ? (volts / ohms) * 1000 * duty : maxMa * duty
          out[ch.key] = Math.min(1, ma / maxMa)
        }
        const round = (v: number) => Math.round(v * 1000) / 1000
        return { visual: { kind: 'rgb', r: round(out.r), g: round(out.g), b: round(out.b) } }
      },
      reset() {},
    }
  },
}
