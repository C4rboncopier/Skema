import { createMockPlatform } from '@skema/ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useLibrariesStore } from './libraries'

describe('libraries window', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('searches, installs and removes', async () => {
    const platform = createMockPlatform()
    const store = useLibrariesStore()
    await store.show(platform, 'bme280')
    expect(store.shownInstalled).toEqual([])
    const hit = store.shownOnline[0]!
    expect(hit.name).toContain('BME280')

    expect(await store.install(platform, hit.name)).toBe(true)
    expect(store.shownInstalled.map((l) => l.name)).toContain(hit.name)
    expect(store.shownOnline.map((l) => l.name)).not.toContain(hit.name)

    expect(await store.remove(platform, hit.name)).toBe(true)
    expect(store.shownInstalled).toEqual([])
  })

  it('adds one from a repository and says which', async () => {
    const platform = createMockPlatform()
    const store = useLibrariesStore()
    await store.show(platform)
    const added = await store.add(platform, 'https://github.com/olikraus/U8g2_Arduino')
    expect(added.map((l) => l.name)).toEqual(['U8g2_Arduino'])
    expect(store.busy).toBeNull()
  })

  it('says why when it does not work, and keeps the list', async () => {
    const platform = createMockPlatform()
    platform.searchLibraries = () => Promise.reject(new Error('no connection'))
    const store = useLibrariesStore()
    await store.show(platform)
    const count = store.installed.length
    store.query = 'dht'
    await store.search(platform)
    expect(store.error).toBe('no connection')
    expect(store.shownInstalled.map((l) => l.name)).toContain('DHT sensor library')
    expect(store.installed).toHaveLength(count)
  })
})
