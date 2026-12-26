import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { useThemeStore } from './theme'

describe('theme', () => {
  let systemDark: { matches: boolean; change?: (e: { matches: boolean }) => void }

  beforeEach(() => {
    localStorage.clear()
    systemDark = { matches: false }
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return systemDark.matches
      },
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => {
        systemDark.change = fn
      },
    }))
    setActivePinia(createPinia())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    document.documentElement.classList.remove('dark')
  })

  it('follows the system until the person chooses', async () => {
    const theme = useThemeStore()
    expect([theme.setting, theme.dark]).toEqual(['system', false])
    systemDark.change?.({ matches: true })
    await nextTick()
    expect(theme.dark).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    theme.setSetting('light')
    await nextTick()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('remembers the choice, and ignores a damaged one', () => {
    useThemeStore().setSetting('dark')
    setActivePinia(createPinia())
    expect(useThemeStore().dark).toBe(true)
    localStorage.setItem('skema.theme.v1', 'purple')
    setActivePinia(createPinia())
    expect(useThemeStore().setting).toBe('system')
  })
})
