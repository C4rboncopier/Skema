<script setup lang="ts">
import { IconPlug } from '@/icons'
import { useConnectStore } from '@/stores/connect'

/** Two parts that fit were put next to each other: connect them with one click. */
const connect = useConnectStore()
const button =
  'h-8 rounded-full px-3.5 text-[13.5px] font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40'
</script>

<template>
  <div
    v-if="connect.offer"
    role="status"
    data-testid="connect-card"
    class="pointer-events-auto flex max-w-full items-center gap-3 rounded-2xl border border-skema-border bg-skema-panel py-2 pr-2 pl-3 shadow-float"
  >
    <IconPlug class="size-[17px] shrink-0 text-brand" aria-hidden="true" />
    <div class="min-w-0">
      <p class="text-[13.5px] font-semibold text-skema-text">{{ connect.offer.question }}</p>
      <p class="text-xs text-skema-muted">{{ connect.offer.detail }}</p>
    </div>
    <div class="flex shrink-0 items-center gap-1">
      <button
        type="button"
        :class="[button, 'text-skema-muted hover:bg-skema-subtle hover:text-skema-text']"
        data-testid="connect-no"
        @click="connect.decline()"
      >
        Not now
      </button>
      <button
        type="button"
        :class="[button, 'bg-brand text-on-ink hover:bg-brand/90']"
        data-testid="connect-yes"
        @click="connect.accept()"
      >
        Connect
      </button>
    </div>
  </div>
</template>
