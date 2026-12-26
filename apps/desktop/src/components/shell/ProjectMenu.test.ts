import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMockPlatform, PlatformKey, type Platform } from '@skema/ui'
import { useEditorStore } from '@/stores/editor'
import { useProjectFilesStore } from '@/stores/projectFiles'
import ProjectMenu from './ProjectMenu.vue'

function mountProjectMenu(platform: Platform) {
  return mount(ProjectMenu, {
    attachTo: document.body,
    global: {
      provide: {
        [PlatformKey as symbol]: platform,
      },
    },
  })
}

describe('ProjectMenu', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    document.body.innerHTML = ''
  })

  it('shows Ctrl shortcuts on Windows and disables Show in folder when unsaved', async () => {
    const platform = createMockPlatform({ os: 'windows' })
    const wrapper = mountProjectMenu(platform)

    await wrapper.get('button[aria-label="Project menu"]').trigger('pointerdown', { button: 0 })
    await wrapper.get('button[aria-label="Project menu"]').trigger('keydown', { key: 'Enter' })
    await wrapper.vm.$nextTick()

    const menuText = document.body.textContent ?? ''
    expect(menuText).toContain('New project')
    expect(menuText).toContain('Ctrl+N')
    expect(menuText).toContain('Ctrl+O')
    expect(menuText).toContain('Open recent')
    expect(menuText).toContain('Ctrl+S')
    expect(menuText).toContain('Ctrl+Shift+S')
    expect(menuText).toContain('Show in folder')
    expect(menuText).toContain('Ctrl+Q')

    const showInFolderItem = Array.from(
      document.body.querySelectorAll('[data-slot="dropdown-menu-item"]'),
    ).find((el) => el.textContent?.includes('Show in folder'))
    expect(showInFolderItem?.getAttribute('data-disabled')).toBe('')

    wrapper.unmount()
  })

  it('uses Cmd shortcuts on macOS and enables Show in folder once saved', async () => {
    const platform = createMockPlatform({ os: 'macos' })
    const filesStore = useProjectFilesStore()
    filesStore.currentFilePath = '/Users/sam/Documents/Skema/demo.skema'

    const wrapper = mountProjectMenu(platform)
    await wrapper.get('button[aria-label="Project menu"]').trigger('keydown', { key: 'Enter' })
    await wrapper.vm.$nextTick()

    const menuText = document.body.textContent ?? ''
    expect(menuText).toContain('Cmd+N')
    expect(menuText).toContain('Cmd+O')
    expect(menuText).toContain('Cmd+S')
    expect(menuText).toContain('Cmd+Shift+S')
    expect(menuText).toContain('Cmd+Q')

    const showInFolderItem = Array.from(
      document.body.querySelectorAll('[data-slot="dropdown-menu-item"]'),
    ).find((el) => el.textContent?.includes('Show in folder'))
    expect(showInFolderItem?.getAttribute('data-disabled')).toBeNull()

    wrapper.unmount()
  })

  it('opens Settings, which has no button of its own in the top bar', async () => {
    const editor = useEditorStore()
    const wrapper = mountProjectMenu(createMockPlatform({ os: 'windows' }))
    await wrapper.get('button[aria-label="Project menu"]').trigger('keydown', { key: 'Enter' })
    await wrapper.vm.$nextTick()

    const settingsItem = Array.from(
      document.body.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-item"]'),
    ).find((el) => el.textContent?.startsWith('Settings…'))
    expect(settingsItem?.textContent).toContain('Ctrl+,')
    settingsItem!.click()
    await wrapper.vm.$nextTick()
    expect(editor.settingsOpen).toBe(true)

    wrapper.unmount()
  })
})
