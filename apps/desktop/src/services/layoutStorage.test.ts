import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_LAYOUT,
  LAYOUT_BOUNDS,
  LAYOUT_STORAGE_KEY,
  clampLayout,
  loadLayoutPreferences,
  saveLayoutPreferences,
} from './layoutStorage'

describe('layoutStorage', () => {
  beforeEach(() => localStorage.clear())

  it('returns defaults when nothing or nonsense is stored', () => {
    expect(loadLayoutPreferences()).toEqual(DEFAULT_LAYOUT)
    for (const bad of ['{not-json', 'null', '7']) {
      localStorage.setItem(LAYOUT_STORAGE_KEY, bad)
      expect(loadLayoutPreferences()).toEqual(DEFAULT_LAYOUT)
    }
  })

  it('keeps sizes in range and drops unknown tabs', () => {
    const clamped = clampLayout({ sideWidth: 9999, stripHeight: -50, stripTab: 'console' as never })
    expect(clamped.sideWidth).toBe(LAYOUT_BOUNDS.sideMax)
    expect(clamped.stripHeight).toBe(LAYOUT_BOUNDS.stripMin)
    expect(clamped.stripTab).toBe('map')
    expect(clampLayout({ stripTab: 'plot' }).stripTab).toBe('plot')
    expect(clampLayout({ sideWidth: Number.NaN }).sideWidth).toBe(DEFAULT_LAYOUT.sideWidth)
  })

  it('saves and reloads', () => {
    const custom = {
      sideWidth: 420,
      sideCollapsed: true,
      stripHeight: 240,
      stripCollapsed: true,
      stripTab: 'checks' as const,
      hintsSeen: true,
      breadboardArranged: true,
      bubbles: false,
    }
    saveLayoutPreferences(custom)
    expect(loadLayoutPreferences()).toEqual(custom)
  })
})
