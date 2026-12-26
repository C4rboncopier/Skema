import { describe, expect, it } from 'vitest'
import type { CatalogPartItem } from '@/types/parts'
import { HELP_TOPICS, helpTopic, partHelp, problemHelp, searchHelp } from './help'
import { getCatalogPart } from './partsCatalog'

const words = (id: string) => JSON.stringify(helpTopic(id))

describe('help inside the app', () => {
  it('has no link to an outside manual and no empty page', () => {
    expect(JSON.stringify(HELP_TOPICS)).not.toMatch(/https?:/)
    for (const topic of HELP_TOPICS) expect(topic.blocks.length, topic.id).toBeGreaterThan(0)
    expect(new Set(HELP_TOPICS.map((t) => t.id)).size).toBe(HELP_TOPICS.length)
  })

  it('explains each circuit check on the page the app opens for it', () => {
    const at = (id: string, source?: 'erc' | 'compiler' | 'model') =>
      problemHelp({ id, severity: 'error', source })
    expect(at('erc:short_vcc_gnd:net-1', 'erc')).toEqual({ topic: 'checks', term: 'Short circuit' })
    expect(at('wiring-occupancy:uno-1:D2')).toEqual({
      topic: 'checks',
      term: 'Two wires in one hole',
    })
    expect(at('c-1', 'compiler')).toEqual({ topic: 'compile' })
    expect(at('erc:invalid_pin:x', 'erc')).toBeNull()
    expect(at('model-1', 'model')).toBeNull()
  })

  it('every term a check points to is on the page', () => {
    for (const kind of [
      'short_vcc_gnd',
      'voltage_conflict',
      'driver_conflict',
      'overvoltage',
      'above_rating',
      'ic_output_short',
      'ic_floating_input',
      'ic_no_power',
      'led_no_resistor',
      'led_overcurrent',
    ]) {
      const help = problemHelp({ id: `erc:${kind}:x`, severity: 'warning', source: 'erc' })!
      expect(words(help.topic), kind).toContain(`"${help.term}"`)
    }
  })

  it('describes a built-in part from its own data, and people’s own parts too', () => {
    const led = getCatalogPart('led_5mm')!
    expect(partHelp(led)!.pins.map((p) => p.id)).toContain('anode')
    expect(
      partHelp({ ...led, custom: { badge: null, source: 'local' } } as CatalogPartItem),
    ).not.toBeNull()
    expect(partHelp(undefined)).toBeNull()
  })

  it('finds a page by a word inside it', () => {
    expect(searchHelp('resistor').map((t) => t.id)).toContain('checks')
    expect(searchHelp('  ')).toEqual([...HELP_TOPICS])
    expect(searchHelp('zzzz')).toEqual([])
  })
})
