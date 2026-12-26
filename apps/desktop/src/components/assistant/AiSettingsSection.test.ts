import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { createMockPlatform, PlatformKey } from '@skema/ui'
import AiSettingsSection from './AiSettingsSection.vue'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

it('stores a key for the address on the screen, also before Connect was pressed', async () => {
  const platform = createMockPlatform()
  const save = vi.spyOn(platform, 'aiSaveKey')
  const list = vi.spyOn(platform, 'aiListModels')
  const wrapper = mount(AiSettingsSection, {
    global: { provide: { [PlatformKey as symbol]: platform } },
  })
  await wrapper.get('[data-testid="ai-service-custom"]').trigger('click')
  await flushPromises()
  list.mockClear()
  await wrapper.get('#ai-address').setValue('https://ai.example.test/v1')
  await wrapper.get('#ai-key').setValue('sk-own')
  await wrapper.get('#ai-key').element.closest('form')!.dispatchEvent(new Event('submit'))
  await flushPromises()
  const target = { service: 'custom', url: 'https://ai.example.test/v1' }
  expect(save).toHaveBeenCalledWith(target, 'sk-own')
  for (const [asked] of list.mock.calls) expect(asked).toEqual(target)
})
