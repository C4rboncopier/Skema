<script setup lang="ts">
import { computed } from 'vue'
import { IconPlug } from '@/icons'
import type { PartInstance } from '@skema/project-format'
import { Separator } from '@/components/ui/separator'
import { useConnectStore } from '@/stores/connect'

/** Parts of the project that this one plugs into, wherever they are, one button each. */
const props = defineProps<{ part: PartInstance }>()

const MOST = 4
const connect = useConnectStore()
const offers = computed(() => connect.offersFor(props.part.id).slice(0, MOST))
</script>

<template>
  <template v-if="offers.length > 0">
    <section class="space-y-2" aria-label="Connect" data-testid="connect-section">
      <h3 class="text-[13.5px] font-semibold text-skema-text">Fits together</h3>
      <button
        v-for="offer in offers"
        :key="offer.key"
        type="button"
        :title="offer.detail"
        class="flex min-h-8 w-full items-center justify-center gap-1.5 rounded-full border border-skema-border bg-skema-panel px-3 py-1 text-xs font-medium text-skema-text transition-colors hover:bg-skema-subtle focus:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20"
        @click="connect.connect(offer)"
      >
        <IconPlug class="size-4 shrink-0 text-skema-muted" aria-hidden="true" />
        <span>{{ offer.question.replace('?', '') }}</span>
      </button>
    </section>
    <Separator class="bg-skema-border" />
  </template>
</template>
