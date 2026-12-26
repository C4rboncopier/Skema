import type { LayoutPreferences, StripTab } from '@/types/layout'

export const LAYOUT_STORAGE_KEY = 'skema.layout.v2'

export const LAYOUT_BOUNDS = {
  sideMin: 320,
  sideMax: 620,
  stripMin: 170,
  stripMax: 460,
} as const

export const STRIP_TABS: readonly StripTab[] = ['map', 'timeline', 'messages', 'plot', 'checks']

export const DEFAULT_LAYOUT: LayoutPreferences = {
  sideWidth: 372,
  sideCollapsed: false,
  stripHeight: 236,
  stripCollapsed: false,
  stripTab: 'map',
  hintsSeen: false,
  breadboardArranged: false,
  bubbles: true,
}

function size(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.round(Math.min(max, Math.max(min, value)))
}

const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)

export function clampLayout(partial: Partial<LayoutPreferences>): LayoutPreferences {
  const d = DEFAULT_LAYOUT
  const b = LAYOUT_BOUNDS
  return {
    sideWidth: size(partial.sideWidth, d.sideWidth, b.sideMin, b.sideMax),
    sideCollapsed: flag(partial.sideCollapsed, d.sideCollapsed),
    stripHeight: size(partial.stripHeight, d.stripHeight, b.stripMin, b.stripMax),
    stripCollapsed: flag(partial.stripCollapsed, d.stripCollapsed),
    stripTab: STRIP_TABS.includes(partial.stripTab!) ? partial.stripTab! : d.stripTab,
    hintsSeen: flag(partial.hintsSeen, d.hintsSeen),
    breadboardArranged: flag(partial.breadboardArranged, d.breadboardArranged),
    bubbles: flag(partial.bubbles, d.bubbles),
  }
}

export function loadLayoutPreferences(): LayoutPreferences {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) ?? 'null')
    return clampLayout((parsed ?? {}) as Partial<LayoutPreferences>)
  } catch {
    return { ...DEFAULT_LAYOUT }
  }
}

export function saveLayoutPreferences(prefs: LayoutPreferences): void {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(clampLayout(prefs)))
  } catch {
    // Storage full or blocked: the layout is just not remembered.
  }
}
