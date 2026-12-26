import { ESP32_HAL_PROFILE } from '../esp32/esp32Profile'
import { ESP8266_HAL_PROFILE } from '../esp8266/esp8266Profile'
import type { GuestBoardProfile, GuestInit } from './GuestEmulator'

/** One board that runs its sketch on Skema's HAL: its pins, its own LED and its serial ports. */
export interface HalBoard {
  readonly profile: GuestBoardProfile
  readonly ledPin: string
  /** The LED lights when its pin is LOW. */
  readonly ledActiveLow?: boolean
  /** Serial ports on pins: `[port, TX pin, RX pin]`, by the names on the part. */
  readonly uarts: readonly (readonly [number, string, string])[]
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** An ESP32 variant: the part calls its pins `GPIO<n>`, the HAL `D<n>`. */
function espProfile(
  gpios: readonly number[],
  adc: readonly number[],
  names: Readonly<Record<string, number>>,
): GuestBoardProfile {
  return {
    pins: gpios.map((n) => `D${n}`),
    aliases: {
      ...Object.fromEntries(gpios.map((n) => [`GPIO${n}`, `D${n}`])),
      ...Object.fromEntries(Object.entries(names).map(([name, n]) => [name, `D${n}`])),
    },
    logicVoltage: 3.3,
    adcPins: Object.fromEntries(adc.map((n, channel) => [`D${n}`, channel])),
    i2cBusPins: [`D${names.SDA}`, `D${names.SCL}`, 'SDA', 'SCL'],
    syscallCostNs: 1_000n,
    bootNs: 0n,
  }
}

/** Uno R4 (Minima and WiFi): Uno pins at 5 V, `Serial1` on pins 0 and 1, I2C on A4 and A5. */
export const UNO_R4_PROFILE: GuestBoardProfile = {
  pins: [...range(0, 13).map((n) => `D${n}`), ...range(0, 5).map((n) => `A${n}`)],
  aliases: { SDA: 'A4', SCL: 'A5', LED_BUILTIN: 'D13' },
  logicVoltage: 5,
  adcPins: Object.fromEntries(range(0, 5).map((n) => [`A${n}`, n])),
  i2cBusPins: ['A4', 'A5', 'SDA', 'SCL'],
  syscallCostNs: 1_500n,
  bootNs: 0n,
}

const ESP32: HalBoard = {
  profile: ESP32_HAL_PROFILE,
  ledPin: 'D2',
  uarts: [
    [0, 'TX0', 'RX0'],
    [2, 'TX2', 'RX2'],
  ],
}

const BOARDS: Readonly<Record<string, HalBoard>> = {
  // The ESP32-CAM's lit LED is the white flash on GPIO4.
  esp32_cam: { ...ESP32, ledPin: 'D4' },
  esp32_c3_supermini: {
    profile: espProfile([...range(0, 10), 20, 21], range(0, 5), {
      ...{ TX: 21, RX: 20, SDA: 8, SCL: 9, LED_BUILTIN: 8 },
    }),
    ledPin: 'D8',
    ledActiveLow: true,
    uarts: [[0, 'GPIO21', 'GPIO20']],
  },
  esp32_s3_devkitc: {
    profile: espProfile([...range(0, 21), ...range(35, 48)], range(1, 20), {
      ...{ TX: 43, RX: 44, SDA: 8, SCL: 9, LED_BUILTIN: 48 },
    }),
    ledPin: 'D48',
    uarts: [
      [0, 'TX', 'RX'],
      [1, 'GPIO16', 'GPIO15'],
    ],
  },
}

const BY_KIND: Readonly<Record<Exclude<GuestInit['kind'], 'pi'>, HalBoard>> = {
  'esp32-hal': ESP32,
  'esp8266-hal': {
    profile: ESP8266_HAL_PROFILE,
    ledPin: 'GPIO2',
    ledActiveLow: true,
    uarts: [[0, 'TX', 'RX']],
  },
  'uno-r4-hal': { profile: UNO_R4_PROFILE, ledPin: 'D13', uarts: [[1, 'D1', 'D0']] },
}

export type HalMcu = keyof typeof BY_KIND

export function isHalMcu(mcu: string): mcu is HalMcu {
  return mcu in BY_KIND
}

export function halBoard(mcu: HalMcu, partId: string): HalBoard {
  return BOARDS[partId] ?? BY_KIND[mcu]
}
