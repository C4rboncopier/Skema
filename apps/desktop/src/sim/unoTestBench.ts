import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { partCatalog } from '@skema/parts'
import type { PartVisualState } from '@skema/parts/sdk'
import { IDENTITY_TRANSFORM, type PartInstance } from '@skema/project-format'
import { SimSessionCore } from './simSessionCore'
import type { SimSessionConfig } from './simTypes'

/* An Uno that runs a real compiled sketch with parts on wires, for the tests. */

const FIXTURES = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/emulators/src/fixtures',
)

/** `parts` as `id: partId`, `wires` as `from.pin to.pin`; `uno` is always there. */
export function run(
  sketch: string,
  parts: Record<string, string | [string, Record<string, unknown>]>,
  wires: string[],
  environment: Record<string, number> = {},
  /** Shields: the id of the board that sits on the Uno. */
  shield?: string,
) {
  const all = Object.entries({ uno: 'uno', ...parts }).map(([id, spec]): PartInstance => {
    const [partId, properties] = typeof spec === 'string' ? [spec, {}] : spec
    return {
      id,
      partId,
      name: id,
      transform: { ...IDENTITY_TRANSFORM },
      properties,
      pinLabels: {},
      ...(id === shield ? { mount: { hostId: 'uno', header: 'arduino_r3' } } : {}),
    }
  })
  const core = new SimSessionCore({
    seed: 3,
    parts: all,
    wires: wires.map((text, i) => {
      const [from, to] = text.split(' ').map((end) => {
        const at = end.indexOf('.')
        return { partInstanceId: end.slice(0, at), pinId: end.slice(at + 1) }
      })
      return { id: `w${i}`, from, to, color: '#22aa55', bends: [] }
    }),
    contacts: [],
    manifests: all.map((p) => partCatalog.get(p.partId)!),
    boards: [
      {
        id: 'uno',
        partId: 'uno',
        mcu: 'atmega328p',
        hex: readFileSync(join(FIXTURES, `${sketch}.hex`), 'utf8'),
      },
    ],
    customBehaviours: [],
    world: {
      environment: { temperatureC: 22, humidityPct: 50, lightLux: 300, people: [], ...environment },
      scene: { models: [] },
    },
    pressedButtons: [],
    potRatios: {},
    benchSupplies: {},
  } as unknown as SimSessionConfig)
  let serial = ''
  /** A snapshot only names what changed since the one before. */
  let visuals: Record<string, PartVisualState> = {}
  let leds: Record<string, number> = {}
  /** The values of the last full line after `ms` more simulated time. */
  const read = (ms: number): Record<string, number> => {
    core.stepSlices(ms)
    const snapshot = core.takeSnapshot()
    visuals = snapshot.visuals ?? visuals
    leds = snapshot.leds ?? leds
    for (const c of snapshot.uart) serial += String.fromCharCode(...c.bytes)
    const line = serial.split('\r\n').at(-2) ?? ''
    return Object.fromEntries(
      [...line.matchAll(/(\w+)=(-?\d+)/g)].map((m) => [m[1]!, Number(m[2])]),
    )
  }
  return {
    core,
    read,
    visual: (id: string) => visuals[id],
    /** Brightness of an LED, 0 to 1. */
    led: (id: string) => leds[id] ?? 0,
  }
}

export const POWER = (id: string) => [`${id}.VCC uno.5V`, `${id}.GND uno.GND_1`]
export const I2C = (id: string) => [...POWER(id), `${id}.SDA uno.A4`, `${id}.SCL uno.A5`]
