import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ArduinoLibrary, Platform } from '@skema/ui'
import { useCompilerStore } from '@/stores/compiler'
import { looksLikeRepository, matchesLibrary } from '@/services/libraryService'

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** The Libraries window: what is there, what the Arduino library list has, adding and removing. */
export const useLibrariesStore = defineStore('libraries', () => {
  const open = ref(false)
  /** The board whose sketch a library goes into. */
  const boardId = ref<string | null>(null)
  const query = ref('')
  const installed = ref<ArduinoLibrary[]>([])
  const online = ref<ArduinoLibrary[]>([])
  const searching = ref(false)
  const error = ref<string | null>(null)
  /** Name or address being added or removed. */
  const busy = ref<string | null>(null)
  let searchSeq = 0

  const installedByName = computed(() => new Map(installed.value.map((l) => [l.name, l])))
  /** Added ones first: those are the user's own choice. */
  const shownInstalled = computed(() =>
    installed.value
      .filter((l) => looksLikeRepository(query.value) || matchesLibrary(l, query.value))
      .sort((a, b) => Number(a.bundled) - Number(b.bundled)),
  )
  const shownOnline = computed(() => online.value.filter((l) => !installedByName.value.has(l.name)))

  async function show(platform: Platform, words = '', board?: string): Promise<void> {
    boardId.value = board ?? null
    open.value = true
    error.value = null
    query.value = words
    online.value = []
    await load(platform)
    if (words) await search(platform)
  }

  async function load(platform: Platform): Promise<void> {
    try {
      installed.value = await platform.listLibraries()
    } catch (e) {
      error.value = reasonOf(e)
    }
  }

  /** Asks the Arduino library list; an answer that comes after a newer question is dropped. */
  async function search(platform: Platform): Promise<void> {
    const seq = ++searchSeq
    const words = query.value.trim()
    error.value = null
    if (words.length < 2 || looksLikeRepository(words)) {
      online.value = []
      searching.value = false
      return
    }
    searching.value = true
    try {
      const found = await platform.searchLibraries(words)
      if (seq === searchSeq) online.value = found
    } catch (e) {
      if (seq === searchSeq) {
        online.value = []
        error.value = reasonOf(e)
      }
    } finally {
      if (seq === searchSeq) searching.value = false
    }
  }

  async function change(platform: Platform, what: string, run: () => Promise<void>) {
    if (busy.value !== null) return false
    busy.value = what
    error.value = null
    try {
      await run()
      return true
    } catch (e) {
      error.value = reasonOf(e)
      return false
    } finally {
      useCompilerStore().forgetCompiled()
      await load(platform)
      busy.value = null
    }
  }

  const install = (platform: Platform, name: string) =>
    change(platform, name, () => platform.installLibrary(name))
  const remove = (platform: Platform, name: string) =>
    change(platform, name, () => platform.removeLibrary(name))

  /** From a repository address or a ZIP file; returns the libraries that are new. */
  async function add(platform: Platform, address: string): Promise<ArduinoLibrary[]> {
    const before = new Set(installed.value.filter((l) => !l.bundled).map((l) => l.name))
    const ok = await change(platform, address, () => platform.addLibrary(address))
    if (!ok) return []
    query.value = ''
    return installed.value.filter((l) => !l.bundled && !before.has(l.name))
  }

  return {
    open,
    boardId,
    query,
    installed,
    shownInstalled,
    shownOnline,
    searching,
    error,
    busy,
    show,
    load,
    search,
    install,
    remove,
    add,
  }
})
