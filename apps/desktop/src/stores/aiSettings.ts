import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AiModelInfo, AiTarget, Platform } from '@skema/ui'
import {
  AI_SERVICES,
  pickModel,
  serviceOf,
  usableModels,
  type ServiceId,
} from '@/services/ai/services'

const STORAGE_KEY = 'skema.ai'

interface Saved {
  service?: string
  /** The model chosen for each service. */
  models?: Record<string, string>
  /** Addresses of servers the person runs. */
  urls?: Record<string, string>
}

function readSaved(): Saved {
  try {
    const value: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '{}')
    return value && typeof value === 'object' ? (value as Saved) : {}
  } catch {
    return {}
  }
}

export type KeyCheck =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'ok'; text: string }
  | { state: 'error'; text: string }

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * Settings, AI (6.2, ADR-058): which service answers, with which model. A key is written to the OS
 * keychain by the native side and never read back here: the store only knows whether one is saved.
 */
export const useAiSettingsStore = defineStore('aiSettings', () => {
  const saved = readSaved()
  const serviceId = ref<ServiceId>(serviceOf(saved.service ?? 'anthropic').id)
  const chosenModels = ref<Record<string, string>>({ ...saved.models })
  const urls = ref<Record<string, string>>({ ...saved.urls })
  const hasKey = ref(false)
  const models = ref<AiModelInfo[]>([])
  const check = ref<KeyCheck>({ state: 'idle' })
  const loaded = ref(false)

  const service = computed(() => serviceOf(serviceId.value))
  const address = computed(() => urls.value[serviceId.value] ?? service.value.address ?? '')
  const target = computed<AiTarget>(() =>
    service.value.address === undefined
      ? { service: serviceId.value }
      : { service: serviceId.value, url: address.value },
  )
  const model = computed(() => chosenModels.value[serviceId.value] ?? service.value.model ?? '')
  const modelName = computed(
    () => models.value.find((m) => m.id === model.value)?.displayName ?? model.value,
  )
  /** The chat can start. */
  const ready = computed(
    () => model.value !== '' && (service.value.key !== 'needed' || hasKey.value),
  )

  function save() {
    try {
      const value: Saved = {
        service: serviceId.value,
        models: chosenModels.value,
        urls: urls.value,
      }
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(value))
    } catch {
      // Not persisted; fine.
    }
  }

  function setModel(id: string) {
    chosenModels.value = { ...chosenModels.value, [serviceId.value]: id }
    save()
  }

  async function refresh(platform: Platform) {
    const asked = target.value
    let found = false
    try {
      found = (await platform.aiKeyStatus(asked)).hasKey
    } catch {
      // The keychain or the address is not usable: no key.
    }
    // The person may have moved on to another service meanwhile.
    if (asked.service !== serviceId.value || asked.url !== target.value.url) return
    hasKey.value = found
    loaded.value = true
  }

  /** Asks the service for its models: this also tests the key and the address. */
  async function connect(platform: Platform) {
    const asked = target.value
    const isStale = () => asked.service !== serviceId.value || asked.url !== target.value.url
    check.value = { state: 'checking' }
    try {
      const all = await platform.aiListModels(asked)
      if (isStale()) return
      const list = usableModels(service.value, all)
      models.value = list
      setModel(pickModel(service.value, list, model.value))
      if (list.length > 0) {
        check.value = {
          state: 'ok',
          text: model.value ? 'Connected.' : 'Connected. Now choose a model.',
        }
      } else {
        check.value = {
          state: 'error',
          text:
            serviceId.value === 'ollama'
              ? 'Ollama has no model that can read your project yet. Get one with: ollama pull qwen3:8b'
              : 'No model here can read your project.',
        }
      }
    } catch (e) {
      if (!isStale()) check.value = { state: 'error', text: messageOf(e) }
    }
  }

  /** Switches the service and looks at once whether it is ready to use. */
  async function setService(platform: Platform, id: ServiceId) {
    serviceId.value = id
    save()
    models.value = []
    hasKey.value = false
    check.value = { state: 'idle' }
    await refresh(platform)
    if (serviceId.value === id && (service.value.key === 'none' || hasKey.value)) {
      await connect(platform)
    }
  }

  async function setAddress(platform: Platform, url: string) {
    const text = url.trim()
    const next = { ...urls.value, [serviceId.value]: text }
    if (!text || text === service.value.address) delete next[serviceId.value]
    urls.value = next
    save()
    models.value = []
    await refresh(platform)
    await connect(platform)
  }

  async function saveKey(platform: Platform, key: string) {
    try {
      await platform.aiSaveKey(target.value, key)
    } catch (e) {
      check.value = { state: 'error', text: messageOf(e) }
      return
    }
    hasKey.value = true
    await connect(platform)
  }

  async function removeKey(platform: Platform) {
    try {
      await platform.aiRemoveKey(target.value)
    } catch (e) {
      check.value = { state: 'error', text: messageOf(e) }
      return
    }
    hasKey.value = false
    models.value = []
    check.value = { state: 'idle' }
  }

  return {
    services: AI_SERVICES,
    serviceId,
    service,
    address,
    target,
    hasKey,
    models,
    model,
    modelName,
    ready,
    check,
    loaded,
    setService,
    setAddress,
    setModel,
    refresh,
    connect,
    saveKey,
    removeKey,
  }
})
