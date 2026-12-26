import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { connectOffersFor, isNear, type ConnectOffer } from '@/services/connectOffers'
import { getEffectiveManifestCatalog } from '@/services/partsCatalog'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'

/** Asks to connect two parts that fit when one of them is put down next to the other. */
export const useConnectStore = defineStore('connect', () => {
  const projectStore = useProjectStore()
  const simStore = useSimulationStore()
  const asked = ref<{ partId: string; key: string } | null>(null)
  /** Pairs the person said "Not now" to: they are not asked about again. */
  const declined = new Set<string>()

  function offersFor(partId: string): ConnectOffer[] {
    if (simStore.isEditingLocked || projectStore.readOnly) return []
    return connectOffersFor(partId, projectStore.project, getEffectiveManifestCatalog())
  }

  /** The question on screen. It goes away when the parts are connected, moved apart or deleted. */
  const offer = computed<ConnectOffer | null>(() => {
    const now = asked.value
    if (!now) return null
    return offersFor(now.partId).find((o) => o.key === now.key && isNear(o)) ?? null
  })

  /** A part was put down: ask when something next to it fits. */
  function putDown(partId: string) {
    const near = offersFor(partId).find((o) => isNear(o) && !declined.has(o.key))
    asked.value = near ? { partId, key: near.key } : null
  }

  function connect(what: ConnectOffer) {
    projectStore.run(what.step.name, what.step.input)
    asked.value = null
  }

  function accept() {
    if (offer.value) connect(offer.value)
  }

  function decline() {
    if (offer.value) declined.add(offer.value.key)
    asked.value = null
  }

  return { offer, offersFor, putDown, connect, accept, decline }
})
