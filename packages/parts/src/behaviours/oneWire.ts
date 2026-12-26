import type { DigitalEdgeEvent, PartBehaviourModule, ScheduledPinPulse } from '../sdk'
import { clamp, pinDrive, readNumber } from './electrical'

/** Dallas CRC-8 (polynomial 0x31, reflected). */
export function crc8(bytes: ArrayLike<number>): number {
  let crc = 0
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i]!
    for (let b = 0; b < 8; b++) crc = crc & 1 ? (crc >> 1) ^ 0x8c : crc >> 1
  }
  return crc
}

/** Each sensor has a number of its own; here it comes from the part's id, so it never changes. */
export function ds18b20Rom(partInstanceId: string): Uint8Array {
  let hash = 0x811c9dc5
  const rom = new Uint8Array(8)
  rom[0] = 0x28
  for (let i = 1; i <= 6; i++) {
    for (const ch of `${partInstanceId}#${i}`) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193)
    rom[i] = (hash >>> 11) & 0xff
  }
  rom[7] = crc8(rom.subarray(0, 7))
  return rom
}

const RESET_NS = 400_000n
/** A LOW shorter than this is a 1 (or a read slot), a longer one a 0. */
const ONE_NS = 25_000n
const PRESENCE_AFTER_NS = 30_000n
const PRESENCE_NS = 120_000n
/** How long the sensor holds the line for a 0 it sends. */
const ZERO_NS = 30_000n

const bitsOf = (bytes: Iterable<number>): boolean[] =>
  [...bytes].flatMap((byte) => Array.from({ length: 8 }, (_, i) => ((byte >> i) & 1) === 1))

/** The one-wire side of a DS18B20: gets the edges of the line and says when to pull it LOW. */
export class Ds18b20Bus {
  temperatureC = 22
  #lowSinceNs: bigint | null = null
  #answering = false
  #send: boolean[] = []
  #take: { bits: boolean[]; count: number; done: (bytes: number[], bits: boolean[]) => void } | null =
    null
  #convertDoneNs = 0n
  #converting = false
  /** Power-on value of the real chip: 85 °C until the first conversion. */
  #raw = 0x0550
  #pendingRaw = 0x0550
  #alarm: [number, number] = [75, 70]
  #config: number
  readonly #startConfig: number

  constructor(
    readonly rom: Uint8Array,
    resolutionBits: number,
  ) {
    this.#config = ((clamp(Math.round(resolutionBits), 9, 12) - 9) << 5) | 0x1f
    this.#startConfig = this.#config
  }

  reset(): void {
    this.#lowSinceNs = null
    this.#idle()
    this.#converting = false
    this.#raw = 0x0550
    this.#config = this.#startConfig
  }

  #idle(): void {
    this.#send = []
    this.#take = null
  }

  #expect(count: number, done: (bytes: number[], bits: boolean[]) => void): void {
    this.#take = { bits: [], count, done }
  }

  edge(low: boolean, timeNs: bigint): ScheduledPinPulse[] {
    if (low) {
      if (this.#lowSinceNs !== null) return []
      this.#lowSinceNs = timeNs
      if (this.#converting && timeNs >= this.#convertDoneNs) {
        this.#converting = false
        this.#raw = this.#pendingRaw
      }
      // A slot is the sensor's when it has something to say; while it converts it answers 0.
      this.#answering = this.#send.length > 0 || !this.#take
      const bit = !this.#answering || (this.#send.shift() ?? !this.#converting)
      if (bit) return []
      return [
        { pinId: 'DQ', atNs: timeNs, level: false },
        { pinId: 'DQ', atNs: timeNs + ZERO_NS, level: true },
      ]
    }
    if (this.#lowSinceNs === null) return []
    const lowNs = timeNs - this.#lowSinceNs
    this.#lowSinceNs = null
    if (lowNs >= RESET_NS) {
      this.#idle()
      this.#expect(8, ([command]) => this.#romCommand(command!))
      return [
        { pinId: 'DQ', atNs: timeNs, level: true },
        { pinId: 'DQ', atNs: timeNs + PRESENCE_AFTER_NS, level: false },
        { pinId: 'DQ', atNs: timeNs + PRESENCE_AFTER_NS + PRESENCE_NS, level: true },
      ]
    }
    const take = this.#take
    if (take && !this.#answering) {
      take.bits.push(lowNs < ONE_NS)
      if (take.bits.length === take.count) {
        this.#take = null
        const bytes = Array.from({ length: Math.ceil(take.count / 8) }, (_, b) =>
          take.bits
            .slice(b * 8, b * 8 + 8)
            .reduce((sum, bit, i) => sum | (Number(bit) << i), 0),
        )
        this.#nowNs = timeNs
        take.done(bytes, take.bits)
      }
    }
    return []
  }

  #nowNs = 0n

  #romCommand(command: number): void {
    const next = () => this.#expect(8, ([c]) => this.#chipCommand(c!))
    if (command === 0xcc) next()
    else if (command === 0x33) {
      this.#send = bitsOf(this.rom)
      next()
    } else if (command === 0x55) {
      this.#expect(64, (bytes) => {
        if (bytes.every((byte, i) => byte === this.rom[i])) next()
      })
    } else if (command === 0xf0) this.#search(bitsOf(this.rom), 0, next)
    else if (command === 0xec) {
      const celsius = this.#raw / 16
      const [high, low] = this.#alarm
      if (celsius >= high || celsius <= low) this.#search(bitsOf(this.rom), 0, next)
    }
  }

  /** Send the bit and its opposite; go on only while the master picks this sensor's branch. */
  #search(rom: readonly boolean[], at: number, found: () => void): void {
    if (at === rom.length) {
      found()
      return
    }
    this.#send = [rom[at]!, !rom[at]!]
    this.#expect(1, (_bytes, [bit]) => {
      if (bit === rom[at]) this.#search(rom, at + 1, found)
    })
  }

  #chipCommand(command: number): void {
    if (command === 0x44) {
      const bits = 9 + ((this.#config >> 5) & 3)
      const dropped = 12 - bits
      const raw = Math.round(clamp(this.temperatureC, -55, 125) * 16)
      this.#pendingRaw = (raw >> dropped) << dropped
      this.#converting = true
      this.#convertDoneNs = this.#nowNs + 750_000_000n / BigInt(1 << dropped)
    } else if (command === 0xbe) {
      const raw = this.#raw & 0xffff
      const bytes = [raw & 0xff, raw >> 8, ...this.#alarm, this.#config, 0xff, 0x0c, 0x10]
      this.#send = bitsOf([...bytes, crc8(bytes)])
    } else if (command === 0x4e) {
      this.#expect(24, ([high, low, config]) => {
        this.#alarm = [high!, low!]
        this.#config = (config! & 0x60) | 0x1f
      })
    }
  }
}

/**
 * DS18B20 thermometer on the one-wire bus, for the OneWire and DallasTemperature libraries. Like
 * the real one it stays silent without a pull-up on DQ (a resistor of a few kΩ to the supply).
 */
export const ds18b20Behaviour: PartBehaviourModule = {
  partIds: ['ds18b20'],
  fidelity: 'behavioural',
  create(ctx) {
    const rom = ds18b20Rom(ctx.partInstanceId)
    const bus = new Ds18b20Bus(rom, readNumber(ctx.properties, 'resolution_bits', 12))
    const address = [...rom].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ')
    let pulledUp = false
    let powered = false
    const isLow = (edge: DigitalEdgeEvent) => edge.mode === 'output_low'
    return {
      step({ pins, pinEdges, environment, dtNs }) {
        if (dtNs > 0n || !pinEdges) {
          const line = pinDrive(pins.DQ)
          // While the board holds the line LOW nothing can be said about the pull-up.
          if (pins.DQ?.level !== 'low') {
            pulledUp = line !== null && line.voltage >= 2.2 && line.resistanceOhm <= 60_000
          }
          const supply = pinDrive(pins.VDD)
          // VDD on ground is allowed: the chip then lives off the data line.
          powered = supply !== null && (supply.voltage >= 2.8 || supply.voltage < 0.5) && pulledUp
          powered &&= (pinDrive(pins.GND)?.voltage ?? 1) < 0.5
          if (!powered) bus.reset()
        }
        bus.temperatureC = environment.temperatureC
        const pulses = powered
          ? (pinEdges ?? [])
              .filter((edge) => edge.pinId === 'DQ')
              .flatMap((edge) => bus.edge(isLow(edge), edge.timeNs))
          : []
        return {
          ...(pulses.length > 0 ? { pulses } : {}),
          visual: {
            kind: 'sensor',
            readings: {
              powered,
              pulledUp,
              ...(powered
                ? { temperatureC: Math.round(environment.temperatureC * 10) / 10, address }
                : {}),
            },
          },
        }
      },
      reset() {
        pulledUp = false
        powered = false
        bus.reset()
      },
    }
  },
}
