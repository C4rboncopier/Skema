import { getEffectiveManifestCatalog } from '@/services/partsCatalog'
import type { EditorProblem } from '@/types/layout'
import type { CatalogPartItem } from '@/types/parts'
import { HELP_TOPICS, type HelpTopic } from './helpTopics'

export { HELP_TOPICS }

const BY_ID = new Map(HELP_TOPICS.map((topic) => [topic.id, topic]))

export function helpTopic(id: string): HelpTopic {
  return BY_ID.get(id) ?? HELP_TOPICS[0]!
}

/** Topics that contain every word of the query; all of them when it is empty. */
export function searchHelp(query: string): HelpTopic[] {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean)
  return HELP_TOPICS.filter((topic) => {
    const content = JSON.stringify(topic).toLowerCase()
    return wanted.every((word) => content.includes(word))
  })
}

export interface HelpTarget {
  readonly topic: string
  /** The entry of the page to go to. */
  readonly term?: string
}

/** By the second piece of a problem's id (`erc:<kind>:…`). */
const CHECK_TERMS: Readonly<Record<string, string>> = {
  short_vcc_gnd: 'Short circuit',
  voltage_conflict: 'Two voltages joined',
  driver_conflict: 'Two outputs joined',
  overvoltage: 'Voltage too high for the pin',
  will_burn: 'Too much for the part',
  above_rating: 'Above the part’s rating',
  ic_output_short: 'Chip output shorted',
  ic_floating_input: 'Chip input not connected',
  ic_no_power: 'Chip without power',
  led_no_resistor: 'LED without a resistor',
  led_overcurrent: 'Too much current for the LED',
}

/** Where help explains a row of the checks list, or null when it does not. */
export function problemHelp(
  problem: Pick<EditorProblem, 'id' | 'source' | 'severity'>,
): HelpTarget | null {
  if (problem.source === 'compiler') return { topic: 'compile' }
  const [area, kind = ''] = problem.id.split(':')
  if (area === 'wiring-occupancy') return { topic: 'checks', term: 'Two wires in one hole' }
  const term = area === 'erc' ? CHECK_TERMS[kind] : undefined
  return term ? { topic: 'checks', term } : null
}

export interface PartHelp {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly pins: readonly { id: string; label: string; use: string }[]
}

const PIN_USE: Readonly<Record<string, string>> = {
  power: 'Power',
  gnd: 'Ground',
  digital: 'On or off signal',
  analog: 'Voltage that varies',
  i2c: 'I2C bus',
  spi: 'SPI bus',
  uart: 'Serial',
  onewire: 'One-wire data',
  pwm: 'Pulses (PWM)',
  passive: 'Leg',
  terminal: 'Screw terminal',
  ethernet: 'Network cable',
  nc: 'Not connected',
}

/** The page of a part, made from its own description and pins. */
export function partHelp(part: CatalogPartItem | null | undefined): PartHelp | null {
  if (!part) return null
  return {
    id: part.id,
    title: part.displayName,
    description: getEffectiveManifestCatalog().get(part.id)?.description ?? '',
    pins: part.pins
      .filter((pin) => pin.type !== 'anchor')
      .map((pin) => ({
        id: pin.id,
        label: pin.label,
        use: [PIN_USE[pin.type] ?? pin.type, pin.voltage ? `${pin.voltage} V` : '']
          .filter(Boolean)
          .join(', '),
      })),
  }
}
