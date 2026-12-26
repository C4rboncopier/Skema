import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useOnboardingStore } from '@/stores/onboarding'
import HelpLink from '@/components/common/HelpLink.vue'
import HelpDialog from './HelpDialog.vue'

describe('help', () => {
  let wrapper: VueWrapper
  beforeEach(() => {
    setActivePinia(createPinia())
    wrapper = mount(HelpDialog, { attachTo: document.body })
  })
  afterEach(() => wrapper.unmount())
  const page = () => document.querySelector('[data-testid="help"] article')!

  it('opens at the entry that explains a check', async () => {
    useOnboardingStore().openHelp({ topic: 'checks', term: 'Short circuit' })
    await flushPromises()
    expect(page().querySelector('[data-wanted="true"]')!.textContent).toContain('Remove the wire')
  })

  it('a "Learn more" about a part opens its pins', async () => {
    const link = mount(HelpLink, { props: { to: { part: 'dht22' }, about: 'DHT22' } })
    expect(link.attributes('aria-label')).toBe('Learn more about DHT22')
    await link.trigger('click')
    await flushPromises()
    expect(page().textContent).toContain('Measures temperature and humidity')
    expect(page().textContent).toContain('DATA')
  })

  it('search narrows the topics', async () => {
    useOnboardingStore().openHelp()
    await flushPromises()
    const search = document.querySelector<HTMLInputElement>('[aria-label="Search help"]')!
    search.value = 'dialout'
    search.dispatchEvent(new Event('input'))
    await flushPromises()
    const topics = [...document.querySelectorAll('[aria-label="Help topics"] li')]
    expect(topics.map((t) => t.textContent!.trim())).toEqual(['Upload to a real board'])
  })
})
