import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SkemaLoader from './SkemaLoader.vue'

describe('SkemaLoader', () => {
  it('renders the logo shape at the asked size with an accessible name', () => {
    const w = mount(SkemaLoader, { props: { size: 16, label: 'Compiling' } })
    const svg = w.find('svg')
    expect(svg.attributes('width')).toBe('16')
    expect(svg.attributes('aria-label')).toBe('Compiling')
    expect(w.findAll('path.sl-line')).toHaveLength(2)
    expect(w.find('circle.sl-station').exists()).toBe(true)
  })
})
