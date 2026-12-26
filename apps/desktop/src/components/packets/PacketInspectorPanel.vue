<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { IconForbidden, IconCopy, IconPause, IconPlay, IconSearch, IconClose } from '@/icons'
import {
  copyAsCurl,
  filterPackets,
  formatDelay,
  formatPacketTime,
  formatSize,
  isFailedPacket,
  PACKET_TYPES,
  packetTarget,
  payloadHex,
  payloadText,
  realErrorText,
} from '@/services/packetFormat'
import type { SimPacketRow } from '@/sim/simTypes'
import { useNetworkStore } from '@/stores/network'
import { useSimulationStore } from '@/stores/simulation'

/** Packet inspector (Network and Dashboard v1, section C). */

const ROW_HEIGHT = 28
/** Extra rows rendered above / below the visible window. */
const OVERSCAN = 12
/** Rows rendered when the viewport has no measured height yet (first paint, tests). */
const FALLBACK_VISIBLE_ROWS = 40

const networkStore = useNetworkStore()
const simStore = useSimulationStore()

const query = ref('')
const activeTypes = ref<Set<string>>(new Set())
const selectedSeq = ref<number | null>(null)
const realOnly = ref(false)
const curlCopied = ref(false)

const scrollEl = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewportHeight = ref(0)
const followTail = ref(true)

const rows = computed(() =>
  filterPackets(networkStore.packets, {
    query: query.value,
    types: activeTypes.value,
    realOnly: realOnly.value,
  }),
)

const visibleCount = computed(() =>
  viewportHeight.value > 0
    ? Math.ceil(viewportHeight.value / ROW_HEIGHT) + OVERSCAN * 2
    : FALLBACK_VISIBLE_ROWS,
)

const startIndex = computed(() =>
  Math.max(
    0,
    Math.min(
      Math.floor(scrollTop.value / ROW_HEIGHT) - OVERSCAN,
      rows.value.length - visibleCount.value,
    ),
  ),
)

const windowRows = computed(() =>
  rows.value.slice(startIndex.value, startIndex.value + visibleCount.value),
)

const padTop = computed(() => startIndex.value * ROW_HEIGHT)
const padBottom = computed(() =>
  Math.max(0, (rows.value.length - startIndex.value - windowRows.value.length) * ROW_HEIGHT),
)

const selected = computed<SimPacketRow | null>(() => {
  if (selectedSeq.value === null) return null
  return networkStore.packets.find((r) => r.seq === selectedSeq.value) ?? null
})

const selectedPayload = computed(() => selected.value?.detail?.payload ?? null)

const curl = computed(() => (selected.value ? copyAsCurl(selected.value) : null))

/** MQTT and HTTP rows get a REAL / MOCK badge (8.5). */
function isNetCall(row: SimPacketRow): boolean {
  return row.type === 'HTTP' || row.type === 'MQTT'
}

async function copyCurl() {
  if (!curl.value) return
  await navigator.clipboard?.writeText(curl.value)
  curlCopied.value = true
  setTimeout(() => (curlCopied.value = false), 1500)
}

function toggleType(type: string) {
  const next = new Set(activeTypes.value)
  if (next.has(type)) next.delete(type)
  else next.add(type)
  activeTypes.value = next
}

function onScroll() {
  const el = scrollEl.value
  if (!el) return
  scrollTop.value = el.scrollTop
  viewportHeight.value = el.clientHeight
  followTail.value = el.scrollHeight - el.scrollTop - el.clientHeight < ROW_HEIGHT * 2
}

watch(
  () => rows.value.length,
  () => {
    if (!followTail.value) return
    void nextTick(() => {
      const el = scrollEl.value
      if (!el) return
      el.scrollTop = el.scrollHeight
      scrollTop.value = el.scrollTop
      viewportHeight.value = el.clientHeight
    })
  },
)

function clearAll() {
  networkStore.clearPackets()
  selectedSeq.value = null
  followTail.value = true
}

function headerEntries(headers: Readonly<Record<string, string>> | undefined): [string, string][] {
  return headers ? Object.entries(headers) : []
}

const emptyMessage = computed(() => {
  if (networkStore.packets.length > 0) return 'No message matches'
  return simStore.isLive
    ? 'Waiting for the first message…'
    : 'Run a project with a Wi-Fi board to see what it sends and receives'
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-skema-panel select-none">
    <!-- Header: title · filter · type chips · Pause · Clear -->
    <div class="flex h-11 shrink-0 items-center justify-between gap-2 px-3">
      <div class="flex min-w-0 items-center gap-2 text-xs">
        <span class="shrink-0 text-[13.5px] font-semibold tabular-nums" data-testid="packet-count">
          {{ rows.length
          }}{{
            rows.length !== networkStore.packets.length ? ` / ${networkStore.packets.length}` : ''
          }}
        </span>
        <label class="relative flex min-w-0 items-center">
          <IconSearch class="pointer-events-none absolute left-2.5 size-4 text-skema-muted" />
          <input
            v-model="query"
            type="text"
            placeholder="Find"
            aria-label="Find a message"
            class="h-8 w-40 min-w-0 rounded-full border border-skema-border-strong bg-skema-panel pr-3 pl-8 text-[13px] text-skema-text outline-none placeholder:text-skema-muted focus:border-ring"
          />
        </label>
        <div class="flex items-center gap-1" role="group" aria-label="Packet types">
          <button
            v-for="type in PACKET_TYPES"
            :key="type"
            type="button"
            :aria-pressed="activeTypes.has(type)"
            :class="[
              'h-8 rounded-full px-2.5 text-[13px] font-medium transition-colors',
              activeTypes.has(type)
                ? 'bg-skema-subtle text-skema-text'
                : 'text-skema-muted hover:text-skema-text',
            ]"
            @click="toggleType(type)"
          >
            {{ type === 'WIFI' ? 'Wi-Fi' : type }}
          </button>
          <button
            type="button"
            :aria-pressed="realOnly"
            :class="[
              'h-8 rounded-full px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors',
              realOnly
                ? 'bg-skema-subtle text-skema-text'
                : 'text-skema-muted hover:text-skema-text',
            ]"
            @click="realOnly = !realOnly"
          >
            Real internet only
          </button>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <button
          type="button"
          :aria-pressed="networkStore.paused"
          :title="
            networkStore.paused ? 'Record messages again' : 'Stop adding messages to this list'
          "
          class="inline-flex h-8 items-center gap-1 rounded-full border border-skema-border bg-skema-panel px-3 text-[13px] text-skema-text transition-colors hover:bg-skema-subtle"
          @click="networkStore.setPaused(!networkStore.paused)"
        >
          <IconPlay v-if="networkStore.paused" class="size-3.5" />
          <IconPause v-else class="size-3.5" />
          <span>{{ networkStore.paused ? 'Resume' : 'Pause' }}</span>
        </button>
        <button
          type="button"
          title="Clear messages"
          aria-label="Clear messages"
          class="inline-flex size-6 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
          @click="clearAll"
        >
          <IconForbidden class="size-4" />
        </button>
      </div>
    </div>

    <div class="flex min-h-0 flex-1">
      <!-- Table -->
      <div class="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          class="grid h-7 shrink-0 grid-cols-[72px_minmax(70px,1fr)_minmax(120px,1.4fr)_104px_minmax(120px,2.5fr)_56px_72px] items-center gap-3 border-b border-skema-border px-3 text-xs font-medium text-skema-muted"
        >
          <span>Time</span>
          <span>From</span>
          <span>To</span>
          <span>Type</span>
          <span>Topic or address</span>
          <span class="text-right">Size</span>
          <span class="text-right">Delay (ms)</span>
        </div>
        <div
          ref="scrollEl"
          class="min-h-0 flex-1 overflow-y-auto text-[13px] tabular-nums"
          role="table"
          aria-label="Network packets"
          @scroll="onScroll"
        >
          <div
            v-if="rows.length === 0"
            class="flex h-full items-center justify-center p-4 text-center font-sans text-xs text-skema-muted"
          >
            {{ emptyMessage }}
          </div>
          <template v-else>
            <div :style="{ height: `${padTop}px` }" aria-hidden="true" />
            <div
              v-for="row in windowRows"
              :key="row.seq"
              role="row"
              :data-seq="row.seq"
              :data-failed="isFailedPacket(row) || undefined"
              :aria-selected="row.seq === selectedSeq"
              :class="[
                'grid h-7 cursor-default grid-cols-[72px_minmax(70px,1fr)_minmax(120px,1.4fr)_104px_minmax(120px,2.5fr)_56px_72px] items-center gap-3 px-3 whitespace-nowrap',
                row.seq === selectedSeq
                  ? 'bg-brand/10'
                  : isFailedPacket(row)
                    ? 'bg-status-error/8 hover:bg-status-error/12'
                    : 'hover:bg-skema-subtle/70',
                isFailedPacket(row) ? 'text-status-error' : 'text-skema-text',
              ]"
              @click="selectedSeq = row.seq"
            >
              <span class="text-skema-muted">{{ formatPacketTime(row.sentNs) }}</span>
              <span class="truncate">{{ row.from }}</span>
              <span class="truncate">{{ row.to }}</span>
              <span class="flex items-center gap-1 font-semibold">
                {{ row.type }}
                <span
                  v-if="isNetCall(row)"
                  data-testid="route-badge"
                  :class="[
                    'text-xs font-normal',
                    row.detail?.real ? 'text-status-warn' : 'text-skema-muted',
                  ]"
                  >{{ row.detail?.real ? 'real' : 'simulated' }}</span
                >
              </span>
              <span class="truncate" :title="packetTarget(row)">{{ packetTarget(row) }}</span>
              <span class="text-right">{{ formatSize(row.size) }}</span>
              <span class="text-right">{{ formatDelay(row) }}</span>
            </div>
            <div :style="{ height: `${padBottom}px` }" aria-hidden="true" />
          </template>
        </div>
      </div>

      <!-- Details pane -->
      <aside
        v-if="selected"
        aria-label="Packet details"
        class="flex w-80 shrink-0 flex-col border-l border-skema-border select-text"
      >
        <div
          class="flex h-7 shrink-0 items-center justify-between border-b border-skema-border px-3 text-xs select-none"
        >
          <span class="font-medium text-skema-text">
            {{ selected.type }}, message {{ selected.seq }}
          </span>
          <button
            type="button"
            aria-label="Close packet details"
            class="inline-flex size-5 items-center justify-center rounded-full text-skema-muted hover:bg-skema-subtle hover:text-skema-text"
            @click="selectedSeq = null"
          >
            <IconClose class="size-4" />
          </button>
        </div>
        <div class="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-xs">
          <p
            v-if="isFailedPacket(selected)"
            class="rounded bg-status-error/10 px-2 py-1 font-medium text-status-error"
          >
            {{
              selected.detail?.real && selected.detail.error
                ? `Failed: ${realErrorText(selected.detail.error, selected.detail.elapsedMs)}`
                : 'Not delivered (failed, dropped or disconnected)'
            }}
          </p>
          <dl class="grid grid-cols-[72px_1fr] gap-x-2 gap-y-1">
            <dt class="text-skema-muted">From</dt>
            <dd class="break-all">{{ selected.from }}</dd>
            <dt class="text-skema-muted">To</dt>
            <dd class="break-all">{{ selected.to }}</dd>
            <dt class="text-skema-muted">Sent</dt>
            <dd class="tabular-nums">{{ formatPacketTime(selected.sentNs) }}</dd>
            <dt class="text-skema-muted">Delay</dt>
            <dd class="tabular-nums">
              {{ isFailedPacket(selected) ? '—' : `${formatDelay(selected)} ms` }}
            </dd>
            <dt class="text-skema-muted">Size</dt>
            <dd class="tabular-nums">{{ formatSize(selected.size) }}</dd>
            <template v-if="selected.retransmits > 0">
              <dt class="text-skema-muted">Retries</dt>
              <dd class="tabular-nums">{{ selected.retransmits }}</dd>
            </template>
            <template v-if="selected.detail?.topic !== undefined">
              <dt class="text-skema-muted">Topic</dt>
              <dd class="break-all">{{ selected.detail.topic }}</dd>
            </template>
            <template v-if="selected.detail?.qos !== undefined">
              <dt class="text-skema-muted">QoS</dt>
              <dd class="tabular-nums">{{ selected.detail.qos }}</dd>
            </template>
            <template v-if="selected.detail?.retained !== undefined">
              <dt class="text-skema-muted">Retained</dt>
              <dd class="tabular-nums">{{ selected.detail.retained ? 'yes' : 'no' }}</dd>
            </template>
            <template v-if="selected.detail?.method">
              <dt class="text-skema-muted">Method</dt>
              <dd class="tabular-nums">{{ selected.detail.method }}</dd>
            </template>
            <template v-if="selected.detail?.url">
              <dt class="text-skema-muted">URL</dt>
              <dd class="break-all">{{ selected.detail.url }}</dd>
            </template>
            <template v-if="selected.detail?.status !== undefined">
              <dt class="text-skema-muted">Status</dt>
              <dd class="tabular-nums">{{ selected.detail.status }}</dd>
            </template>
            <template v-if="selected.detail?.real">
              <dt class="text-skema-muted">Route</dt>
              <dd class="text-status-warn">Real internet</dd>
              <template v-if="selected.detail.elapsedMs !== undefined">
                <dt class="text-skema-muted">Took</dt>
                <dd class="font-mono" data-testid="real-elapsed">
                  {{ Math.round(selected.detail.elapsedMs) }} ms
                </dd>
              </template>
              <template v-if="selected.detail.error">
                <dt class="text-skema-muted">Error</dt>
                <dd class="font-mono break-all" data-testid="real-error">
                  {{ realErrorText(selected.detail.error, selected.detail.elapsedMs) }}
                </dd>
              </template>
            </template>
            <template v-if="!selected.detail">
              <dt class="text-skema-muted">Summary</dt>
              <dd class="break-all">{{ selected.summary }}</dd>
            </template>
          </dl>

          <button
            v-if="curl"
            type="button"
            class="inline-flex h-8 items-center gap-1 rounded-full border border-skema-border bg-skema-panel px-3 text-[13px] text-skema-text select-none hover:bg-skema-subtle"
            @click="copyCurl"
          >
            <IconCopy class="size-3.5" />
            {{ curlCopied ? 'Copied' : 'Copy as cURL' }}
          </button>

          <section v-if="headerEntries(selected.detail?.headers).length > 0">
            <h4 class="mb-1 font-medium text-skema-muted">Headers</h4>
            <dl class="space-y-0.5 font-mono">
              <div
                v-for="[name, value] in headerEntries(selected.detail?.headers)"
                :key="name"
                class="break-all"
              >
                <dt class="inline text-skema-muted">{{ name }}:</dt>
                <dd class="inline">{{ value }}</dd>
              </div>
            </dl>
          </section>

          <template v-if="selectedPayload">
            <section>
              <h4 class="mb-1 font-medium text-skema-muted">Message (text)</h4>
              <pre
                data-testid="payload-text"
                class="rounded-md bg-skema-subtle p-2 font-mono break-all whitespace-pre-wrap"
                >{{ payloadText(selectedPayload) || '(empty)' }}</pre>
            </section>
            <section>
              <h4 class="mb-1 font-medium text-skema-muted">Message (hex)</h4>
              <pre
                data-testid="payload-hex"
                class="overflow-x-auto rounded-md bg-skema-subtle p-2 font-mono text-xs leading-4"
                >{{ payloadHex(selectedPayload) }}</pre>
            </section>
          </template>
        </div>
      </aside>
    </div>
  </div>
</template>
