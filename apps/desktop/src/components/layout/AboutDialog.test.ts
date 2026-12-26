import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMockPlatform, PlatformKey } from '@skema/ui'
import { useOnboardingStore } from '@/stores/onboarding'
import AboutDialog from './AboutDialog.vue'

describe('AboutDialog', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('states the licence and warranty, shows the credits offline and links to the source', async () => {
    const platform = createMockPlatform()
    const opened: string[] = []
    platform.openExternalUrl = async (url: string) => void opened.push(url)
    const wrapper = mount(AboutDialog, {
      attachTo: document.body,
      global: { provide: { [PlatformKey as symbol]: platform } },
    })
    useOnboardingStore().aboutOpen = true
    await flushPromises()

    const text = () => document.body.textContent ?? ''
    const click = (id: string) =>
      document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.click()
    expect(text()).toContain('Copyright 2026')
    expect(text()).toContain('GPL-3.0-only')
    expect(text()).toContain('no warranty')
    expect(text()).toContain(await platform.appVersion())

    click('about-credits')
    await flushPromises()
    expect(text()).toContain('is a modified version of')
    expect(text()).toContain('Three.js, Vue, Monaco Editor')
    expect(text()).not.toMatch(/\]\(|\*\*/)

    click('about-source')
    expect(opened).toEqual(['https://github.com/C4rboncopier/skema'])
    wrapper.unmount()
  })
})
