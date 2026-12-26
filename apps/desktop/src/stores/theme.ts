import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { loadThemeSetting, saveThemeSetting, type ThemeSetting } from '@/services/theme'

/** Light or dark interface (DESIGN.md). Puts the `dark` class on the page. */
export const useThemeStore = defineStore('theme', () => {
  const setting = ref<ThemeSetting>(loadThemeSetting())

  const query = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
  const systemDark = ref(query?.matches ?? false)
  query?.addEventListener('change', (e) => (systemDark.value = e.matches))

  const dark = computed(() =>
    setting.value === 'system' ? systemDark.value : setting.value === 'dark',
  )
  watch(dark, (on) => document.documentElement.classList.toggle('dark', on), { immediate: true })

  function setSetting(next: ThemeSetting) {
    setting.value = next
    saveThemeSetting(next)
  }

  return { setting, dark, setSetting }
})
