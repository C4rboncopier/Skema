<script setup lang="ts">
import { computed, ref } from 'vue'
import { IconDown, IconRight, IconRouter, IconBroker } from '@/icons'
import HelpLink from '@/components/common/HelpLink.vue'
import MqttPublishForm from '@/components/network/MqttPublishForm.vue'
import MqttTopicTree from '@/components/network/MqttTopicTree.vue'
import RealNetworkSection from '@/components/network/RealNetworkSection.vue'
import RouterOutageControl from '@/components/network/RouterOutageControl.vue'
import PanelHead from '@/components/shell/PanelHead.vue'
import SignalBars from '@/components/network/SignalBars.vue'
import { useNetworkView } from '@/composables/useNetworkView'
import { SKEMA_BROKER_URL, type StationDot } from '@/services/networkFormat'
import { useEditorStore } from '@/stores/editor'
import { useNetworkStore } from '@/stores/network'
import { useSimulationStore } from '@/stores/simulation'

const editorStore = useEditorStore()
const networkStore = useNetworkStore()
const simStore = useSimulationStore()
const { routers, devices } = useNetworkView()

const topics = computed(() => (simStore.isLive ? (networkStore.state?.topics ?? []) : []))
const publishOpen = ref(false)

const dotClass: Record<StationDot, string> = {
  connected: 'bg-status-run',
  connecting: 'bg-status-warn',
  offline: 'bg-skema-border-strong',
}
</script>

<template>
  <section aria-label="Network" class="flex h-full min-h-0 flex-col">
    <PanelHead title="Network" />
    <div class="min-h-0 flex-1 space-y-6 overflow-y-auto border-t border-skema-border p-4">
      <RealNetworkSection />

      <!-- Routers (A, with E's Outage control) -->
      <section class="space-y-2" aria-label="Routers">
        <h3 class="text-[13.5px] font-semibold text-skema-text">Routers</h3>
        <p v-if="routers.length === 0" class="text-xs text-skema-muted">
          No Wi-Fi router yet. Add a part, then search for router.
        </p>
        <ul v-else class="space-y-1.5">
          <li
            v-for="router in routers"
            :key="router.id"
            data-testid="router-row"
            class="space-y-1.5"
          >
            <button
              type="button"
              class="flex w-full items-center gap-2 text-left text-[13.5px]"
              @click="editorStore.selectPart(router.id)"
            >
              <IconRouter class="size-4 shrink-0 text-skema-muted" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate font-medium text-skema-text">
                {{ router.ssid || router.name }}
              </span>
              <span class="shrink-0 text-xs text-skema-muted">
                {{ router.connected }} connected
              </span>
            </button>
            <RouterOutageControl :router="router" />
          </li>
        </ul>
      </section>

      <!-- Devices -->
      <section class="space-y-2" aria-label="Devices">
        <h3 class="text-[13.5px] font-semibold text-skema-text">Devices</h3>
        <p v-if="devices.length === 0" class="text-xs text-skema-muted">
          No Wi-Fi boards yet. Add an ESP32, an ESP8266 or a Raspberry Pi.
        </p>
        <ul v-else class="space-y-0.5">
          <li v-for="device in devices" :key="device.id">
            <button
              type="button"
              data-testid="device-row"
              :class="[
                '-mx-2 flex w-[calc(100%+16px)] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13.5px] transition-colors',
                editorStore.selectedPartId === device.id
                  ? 'bg-skema-subtle text-skema-text'
                  : 'text-skema-text hover:bg-skema-subtle',
              ]"
              @click="editorStore.selectPart(device.id)"
            >
              <span
                :data-status="device.dot"
                :title="device.statusLabel"
                :aria-label="device.statusLabel"
                role="img"
                :class="['size-2 shrink-0 rounded-full', dotClass[device.dot]]"
              />
              <span class="min-w-0 flex-1 truncate">{{ device.name }}</span>
              <span class="shrink-0 text-xs text-skema-muted tabular-nums">
                {{ device.ip ?? '—' }}
              </span>
              <span
                v-if="device.wired"
                class="shrink-0 text-xs text-skema-muted tabular-nums"
                data-testid="device-mac"
                :title="'Ethernet cable to the router, MAC ' + (device.mac ?? 'not set yet')"
              >
                {{ device.mac ?? 'LAN' }}
              </span>
              <SignalBars v-else :rssi-dbm="device.rssiDbm" show-dbm />
            </button>
            <p
              v-if="device.station?.status === 'no_ap'"
              role="status"
              class="flex items-center gap-2 pr-2 pb-1 pl-6 text-xs text-status-warn"
            >
              {{ device.statusLabel }}
              <HelpLink :to="{ topic: 'network' }" about="Wi-Fi connections" class="ml-auto" />
            </p>
          </li>
        </ul>
      </section>

      <!-- Skema broker -->
      <section class="space-y-2" aria-label="Skema broker">
        <h3 class="text-[13.5px] font-semibold text-skema-text">Skema broker</h3>
        <div class="flex items-center gap-2">
          <IconBroker class="size-4 shrink-0 text-skema-muted" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-mono text-[13px] text-skema-text select-text">
              {{ SKEMA_BROKER_URL }}
            </p>
            <p class="text-xs text-skema-muted">Always on while running</p>
          </div>
          <span
            :class="[
              'size-2 shrink-0 rounded-full',
              simStore.isLive ? 'bg-status-run' : 'bg-skema-border-strong',
            ]"
            :title="simStore.isLive ? 'Running' : 'Stopped'"
          />
        </div>

        <div class="space-y-1">
          <h4 class="text-[13.5px] font-semibold text-skema-text">Topics</h4>
          <p v-if="!simStore.isLive" class="text-xs text-skema-muted">
            Run the simulation to see topics
          </p>
          <p v-else-if="topics.length === 0" class="text-xs text-skema-muted">No messages yet</p>
          <MqttTopicTree v-else :topics="topics" />
        </div>

        <div class="space-y-1.5">
          <button
            type="button"
            :aria-expanded="publishOpen"
            class="inline-flex items-center gap-1 text-xs font-medium text-skema-text hover:text-brand"
            @click="publishOpen = !publishOpen"
          >
            <IconDown v-if="publishOpen" class="size-3.5" aria-hidden="true" />
            <IconRight v-else class="size-3.5" aria-hidden="true" />
            Publish…
          </button>
          <MqttPublishForm v-if="publishOpen" />
        </div>
      </section>
    </div>
  </section>
</template>
