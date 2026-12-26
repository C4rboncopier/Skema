import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { GLYPHS } from './glyphs'
import * as icons from './index'

const src = resolve(__dirname, '..')
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })

describe('icons', () => {
  it('every glyph draws inside its 24 × 24 grid', () => {
    for (const [name, pieces] of Object.entries(GLYPHS)) {
      for (const piece of pieces.split('|')) {
        expect(piece, name).toMatch(/^(M[\d.\sMLHVZ]+|[o.] [\d.]+ [\d.]+ [\d.]+)$/)
        for (const n of piece.match(/\d+(\.\d+)?/g)!)
          expect(Number(n), name).toBeLessThanOrEqual(24)
      }
    }
  })

  it('there is a component for every glyph, sized and hidden from screen readers', () => {
    expect(Object.values(icons).length).toBe(Object.keys(GLYPHS).length)
    const svg = mount(icons.IconWire, { props: { strokeWidth: 2 }, attrs: { class: 'size-4' } })
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.classes()).toContain('size-4')
    expect(svg.attributes('stroke-width')).toBe('2')
    expect(svg.findAll('circle')).toHaveLength(2)
    expect(svg.findAll('path')).toHaveLength(1)
  })

  it('no screen uses another icon library', () => {
    const hits = files(src).filter(
      (f) =>
        /\.(vue|ts)$/.test(f) &&
        !f.endsWith('icons.test.ts') &&
        /lucide/i.test(readFileSync(f, 'utf8')),
    )
    expect(hits).toEqual([])
  })
})
