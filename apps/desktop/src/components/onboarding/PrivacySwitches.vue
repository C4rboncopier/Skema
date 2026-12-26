<script setup lang="ts">
import { ref } from 'vue'
import { Switch } from '@/components/ui/switch'
import { WHAT_IS_SENT } from '@/services/telemetry/consent'
import { usePrivacyStore } from '@/stores/privacy'

/** The two opt-in switches (ADR-069): the first-run card and Settings → Privacy share this. */
const privacy = usePrivacyStore()
const showDetails = ref(false)
</script>

<template>
  <div class="space-y-3" data-testid="privacy-switches">
    <label class="flex items-start justify-between gap-3">
      <span class="min-w-0">
        <span class="block text-[13px] font-medium text-skema-text">Send crash reports</span>
        <span class="block text-xs leading-snug text-skema-muted">
          If Skema crashes, send the error so it can be fixed.
        </span>
      </span>
      <Switch
        aria-label="Send crash reports"
        data-testid="privacy-crash"
        :model-value="privacy.choice.crashReports"
        @update:model-value="privacy.update({ crashReports: $event === true })"
      />
    </label>
    <label class="flex items-start justify-between gap-3">
      <span class="min-w-0">
        <span class="block text-[13px] font-medium text-skema-text"
          >Send anonymous usage stats</span
        >
        <span class="block text-xs leading-snug text-skema-muted">
          Which features get used, so work goes where it helps.
        </span>
      </span>
      <Switch
        aria-label="Send anonymous usage stats"
        data-testid="privacy-usage"
        :model-value="privacy.choice.usageStats"
        @update:model-value="privacy.update({ usageStats: $event === true })"
      />
    </label>
    <button
      type="button"
      class="text-xs font-medium text-brand hover:underline"
      :aria-expanded="showDetails"
      data-testid="privacy-what-is-sent"
      @click="showDetails = !showDetails"
    >
      What is sent
    </button>
    <div
      v-if="showDetails"
      class="space-y-1.5 rounded-md bg-skema-subtle px-3 py-2 text-xs leading-snug text-skema-muted"
    >
      <p>{{ WHAT_IS_SENT.crashReports }}</p>
      <p>{{ WHAT_IS_SENT.usageStats }}</p>
      <p>
        Both are off until you turn them on, and you can change this any time in Settings → Privacy.
      </p>
    </div>
  </div>
</template>
