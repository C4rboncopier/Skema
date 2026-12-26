/*
 * The rule of Skema's Smart room project (`SMART_ROOM_ESP32`): the lamp comes on when the room is dark and
 * someone moved in the last five seconds. The numbers are the ones of its sketch and its parts.
 */
export const DARK_BELOW = 3000
const LAMP_HOLD_MS = 5000
/** The motion sensor of the project keeps its output on for a second after the last movement. */
const SENSOR_HOLD_MS = 1000

/** What the light sensor reads (0 to 4095) at a brightness in lux; `computeLdrDividerVoltage` in the app. */
export function lightReading(lux: number): number {
  const ohm = Math.min(1e6, Math.max(100, 10_000 * (10 / Math.max(lux, 0.01)) ** 0.7))
  return Math.round((4095 * 10_000) / (ohm + 10_000))
}

export interface Room {
  readonly light: number
  readonly dark: boolean
  readonly motion: boolean
  readonly lamp: boolean
}

/** What the switch on the project's dashboard sends to `room/lamp/set`. */
export type LampMode = 'auto' | 'on' | 'off'

export class RoomRule {
  #movedAt = -Infinity

  /** `moved` is true when the visitor just took a step inside the room. */
  step(ms: number, lux: number, moved: boolean, mode: LampMode = 'auto'): Room {
    if (moved) this.#movedAt = ms
    const quiet = ms - this.#movedAt
    const light = lightReading(lux)
    const dark = light < DARK_BELOW
    return {
      light,
      dark,
      motion: quiet < SENSOR_HOLD_MS,
      lamp: mode === 'auto' ? dark && quiet < SENSOR_HOLD_MS + LAMP_HOLD_MS : mode === 'on',
    }
  }
}
