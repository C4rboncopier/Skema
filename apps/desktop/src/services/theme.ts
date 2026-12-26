/** Light or dark interface. The splash page reads the same key (`public/splash.js`). */
export type ThemeSetting = 'system' | 'light' | 'dark'

export const THEME_STORAGE_KEY = 'skema.theme.v1'

export const THEME_OPTIONS: readonly { value: ThemeSetting; label: string }[] = [
  { value: 'system', label: 'Same as system' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

export function loadThemeSetting(): ThemeSetting {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return THEME_OPTIONS.find((o) => o.value === saved)?.value ?? 'system'
  } catch {
    return 'system'
  }
}

export function saveThemeSetting(setting: ThemeSetting): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, setting)
  } catch {
    // Without storage the choice lasts until the app closes.
  }
}
