<script setup lang="ts">
import { computed } from 'vue'
import type { PartInstance } from '@skema/project-format'
import SignalBars from '@/components/network/SignalBars.vue'
import { Switch } from '@/components/ui/switch'
import { stationDot, stationStatusLabel } from '@/services/networkFormat'
import { useNetworkStore } from '@/stores/network'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'

const props = defineProps<{ part: PartInstance }>()

const projectStore = useProjectStore()
const networkStore = useNetworkStore()
const simStore = useSimulationStore()

const station = computed(() =>
  simStore.isLive && networkStore.state ? (networkStore.stationsById[props.part.id] ?? null) : null,
)

const routerName = computed(() => {
  const s = station.value
  if (!s?.routerId) return s?.ssid ?? '—'
  const router = projectStore.project.parts.find((p) => p.id === s.routerId)
  return s.ssid ?? router?.name ?? '—'
})

const dot = computed(() => stationDot(station.value?.status))
const dotClass = computed(
  () =>
    ({
      connected: 'bg-status-run',
      connecting: 'bg-status-warn',
      offline: 'bg-skema-border-strong',
    })[dot.value],
)

async function onDisconnectChange(cut: boolean) {
  await simStore.setStationLinkCut(props.part.id, cut)
}
</script>

<template>
  <section class="space-y-2" aria-label="Network">
    <div class="flex items-center justify-between">
      <h3 class="text-[13.5px] font-semibold text-skema-text">Network</h3>
      <span class="flex items-center gap-1.5 text-xs text-skema-muted">
        <span :class="['size-2 rounded-full', dotClass]" aria-hidden="true" />
        {{ stationStatusLabel(station?.status) }}
      </span>
    </div>

    <dl class="space-y-1.5 text-xs">
      <div class="flex items-center justify-between gap-2">
        <dt class="text-skema-muted">Router</dt>
        <dd class="min-w-0 truncate text-skema-text">{{ station ? routerName : '—' }}</dd>
      </div>
      <div class="flex items-center justify-between gap-2">
        <dt class="text-skema-muted">IP</dt>
        <dd class="font-mono text-xs text-skema-text">{{ station?.ip ?? '—' }}</dd>
      </div>
      <div
        v-if="station?.wired || part.partId === 'shield_ethernet'"
        class="flex items-center justify-between gap-2"
      >
        <dt class="text-skema-muted">MAC</dt>
        <dd class="font-mono text-xs text-skema-text" data-testid="mac">
          {{ station?.mac ?? '—' }}
        </dd>
      </div>
      <div v-else class="flex items-center justify-between gap-2">
        <dt class="text-skema-muted">Signal</dt>
        <dd><SignalBars :rssi-dbm="station?.rssiDbm ?? null" show-dbm /></dd>
      </div>
      <div class="flex items-center justify-between gap-2">
        <dt class="text-skema-muted">Packets in / out</dt>
        <dd class="font-mono text-xs text-skema-text" data-testid="packets">
          {{ station?.packetsIn ?? 0 }} / {{ station?.packetsOut ?? 0 }}
        </dd>
      </div>
    </dl>

    <div class="flex items-center justify-between gap-2 pt-0.5">
      <span class="text-xs text-skema-text">Disconnect</span>
      <Switch
        :model-value="station?.linkCut ?? false"
        :disabled="!simStore.isLive"
        aria-label="Disconnect"
        :title="
          simStore.isLive ? 'Cut this device\'s Wi-Fi link' : 'Run the simulation to use this'
        "
        @update:model-value="onDisconnectChange(Boolean($event))"
      />
    </div>
  </section>
</template>
