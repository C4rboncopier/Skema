<script setup lang="ts">
import { computed } from 'vue'
import type { DashboardWidget } from '@skema/project-format'
import {
  arcPath,
  formatNumber,
  GAUGE_START_DEG,
  GAUGE_SWEEP_DEG,
  gaugeRatio,
  parsePayloadNumber,
} from '@/services/dashboard'
import { useTopicValue } from './useTopicValue'

const props = defineProps<{ widget: DashboardWidget }>()
const { payload } = useTopicValue(() => props.widget.topic)

const min = computed(() => props.widget.min ?? 0)
const max = computed(() => props.widget.max ?? 100)
const value = computed(() => parsePayloadNumber(payload.value, props.widget.field))
const ratio = computed(() =>
  value.value === null ? 0 : gaugeRatio(value.value, min.value, max.value),
)

const CX = 50
const CY = 50
const R = 38
const trackPath = arcPath(CX, CY, R, GAUGE_START_DEG, GAUGE_START_DEG + GAUGE_SWEEP_DEG)
const valuePath = computed(() =>
  value.value === null
    ? ''
    : arcPath(CX, CY, R, GAUGE_START_DEG, GAUGE_START_DEG + GAUGE_SWEEP_DEG * ratio.value),
)
</script>

<template>
  <div class="flex h-full min-h-0 items-center justify-center p-1">
    <svg
      viewBox="0 0 100 88"
      class="h-full max-h-full w-full max-w-full"
      role="img"
      :aria-label="`${widget.title || 'Gauge'}: ${value === null ? 'no value' : formatNumber(value)}`"
    >
      <path
        :d="trackPath"
        fill="none"
        stroke="currentColor"
        stroke-width="8"
        stroke-linecap="round"
        class="text-skema-subtle"
      />
      <path
        v-if="valuePath"
        data-testid="gauge-arc"
        :d="valuePath"
        fill="none"
        stroke="var(--signal-network)"
        stroke-width="8"
        stroke-linecap="round"
      />
      <text
        data-testid="widget-value"
        x="50"
        y="52"
        text-anchor="middle"
        class="fill-skema-text tabular-nums text-[15px] font-semibold"
      >
        {{ value === null ? '—' : formatNumber(value) }}
      </text>
      <text v-if="widget.unit" x="50" y="64" text-anchor="middle" class="fill-skema-muted text-xs">
        {{ widget.unit }}
      </text>
      <text x="22" y="86" text-anchor="middle" class="fill-skema-muted tabular-nums text-[7px]">
        {{ formatNumber(min) }}
      </text>
      <text x="78" y="86" text-anchor="middle" class="fill-skema-muted tabular-nums text-[7px]">
        {{ formatNumber(max) }}
      </text>
    </svg>
  </div>
</template>
